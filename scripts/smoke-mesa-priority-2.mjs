import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const preview='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
const text=(scope,value)=>scope.getByText(value,{exact:true});
const label=(scope,value)=>scope.getByLabel(value,{exact:true});
const frame=(page,title)=>page.frameLocator('iframe[title="'+title+'"]');
const open=(page,base,path)=>page.goto(base+path,{waitUntil:'domcontentloaded'});
const sheet=(page,base,path)=>open(page,base,'/mesa-unificada#'+path);
const contentFrame=editor=>editor.frameLocator('#chapter-frame');

async function get(page,base,path){
  const response=await page.request.get(base+path);
  assert.equal(response.status(),200,path);
  return response.json();
}

async function drag(page,handle,target,{axis='y',after=false}={}){
  await handle.scrollIntoViewIfNeeded();
  const from=await handle.boundingBox(),to=await target.boundingBox();
  assert.ok(from&&to,'Localização para arrastar');
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
  await page.mouse.down();
  try{
    const edge=after ? .8 : .2;
    await page.mouse.move(to.x+to.width*(axis==='x'?edge:.5),
      to.y+to.height*(axis==='y'?edge:.5),{steps:12});
    await target.locator('xpath=self::*[@data-sort-drop]').waitFor({timeout:5000});
  }finally{await page.mouse.up();}
}

async function saved(editor){
  await button(editor,'Salvar na prévia').click();
  await text(editor,'Prévia salva').waitFor();
}

async function testPortfolio(page,base){
  await sheet(page,base,'portfolio/aleteia');
  const editor=frame(page,'Editor do Portfólio');
  await editor.getByRole('heading',{name:'ALETEIA',exact:true}).waitFor();
  const initial=(await get(page,base,'/mesa-api/portfolio/state')).state.projects.find(work=>work.id==='aleteia');
  const summary='Aleteia reúne projeção, alimento e espaço em uma composição imersiva.';
  const rows=editor.locator('#gallery .card');
  const slideIds=()=>rows.evaluateAll(cards=>cards.map(card=>card.dataset.slide));
  const old=await slideIds();
  assert.ok(old.length>=3);
  await rows.first().press('Alt+ArrowRight');
  const order=[old[1],old[0],...old.slice(2)];
  assert.deepEqual(await slideIds(),order);
  await button(editor,'Informações e capa').click();
  const form=editor.locator('#projectDialog');
  await label(form,'Resumo').fill(summary);
  await form.locator('#coverMode').selectOption('sequence');
  const choices=form.locator('#sequenceImages .coverOption'), checks=choices.locator('input');
  const files=await checks.evaluateAll(nodes=>nodes.map(node=>node.value));
  assert.ok(files.length>=2);
  await checks.nth(0).check();
  await checks.nth(1).check();
  await choices.nth(1).press('Alt+ArrowLeft');
  const coverOrder=(await checks.evaluateAll(nodes=>nodes.filter(node=>node.checked).map(node=>node.value)));
  assert.deepEqual(coverOrder.slice(0,2),[files[1],files[0]]);
  await button(form,'Aplicar alterações').press('Enter');
  await form.waitFor({state:'hidden'});
  await button(editor,'Salvar e atualizar prévia').click();
  await editor.locator('#saveState').filter({hasText:'Salvo na prévia'}).waitFor({state:'attached'});
  await page.reload({waitUntil:'domcontentloaded'});
  await rows.first().waitFor();
  assert.deepEqual(await slideIds(),order);
  const stored=(await get(page,base,'/mesa-api/portfolio/state')).state.projects.find(work=>work.id==='aleteia');
  assert.deepEqual(stored.cover_sequence,coverOrder);
  assert.equal(stored.cover_mode,'sequence');
  assert.equal(stored.category,initial.category);
  const first=stored.slides.find(slide=>slide.included&&!slide.missing&&!slide.sync_error);
  const image=stored.slides.find(slide=>slide.file===stored.cover);
  const imageURL=base+'/mesa-media/'+stored.folder+'/'+image.file;
  const galleryURL=first.type==='youtube'?'/embed/'+first.youtube_id:
    (first.type==='video'?'/mesa-video/':'/mesa-media/')+stored.folder+'/'+(first.display_file||first.file);

  await open(page,base,'/capitulo-2#aleteia');
  const work=page.locator('#aleteia');
  await text(work,summary).waitFor({state:'attached'});
  await work.locator('.chapter2-gallery-count').press('Enter');
  const lightbox=page.locator('.chapter2-lightbox[role="dialog"]');
  await lightbox.locator('img, video, iframe').first().waitFor({state:'attached'});
  const gallerySrc=await lightbox.locator('img, video, iframe').first().getAttribute('src');
  assert.ok(new URL(gallerySrc,base).pathname.endsWith(galleryURL)||gallerySrc.endsWith(galleryURL),
    'A primeira mídia na galeria do site deve respeitar a ordem salva');
  await button(lightbox,'Fechar galeria').click();
  console.log('Portfólio: resumo, sequência da capa e ordem da galeria da Aleteia persistiram; o site mostrou o resumo e a primeira mídia.');
  return imageURL;
}

async function testChapter(page,base,imageURL){
  const photo=await page.request.get(imageURL);
  assert.equal(photo.status(),200);
  const clip=await page.request.get(base+'/assets/chapter2-project-motion.mp4');
  assert.equal(clip.status(),200);
  await sheet(page,base,'site/como-trabalhamos');
  const editor=frame(page,'Editor de Como trabalhamos'), stage=contentFrame(editor);
  await editor.locator('#frame-status').waitFor({state:'hidden'});
  await label(editor,'Seção do capítulo').selectOption('abertura');
  await editor.locator('#insert-menu summary').click();
  await button(editor,'Nova seção depois desta').click();
  const section=await label(editor,'Seção do capítulo').inputValue();
  const title='Aleteia em composição',copy='Memória da Aleteia em imagem, texto e movimento.';
  await label(editor,'Título').fill(title);
  await button(editor,'＋ Texto').click();
  await label(editor,'Texto do bloco').fill(copy);
  await button(editor,'＋ Imagem').click();
  const picture=editor.locator('.block-card[open]');
  await picture.locator('input[type=file]').setInputFiles({
    name:'Aleteia-capa.jpg',mimeType:(photo.headers()['content-type']||'image/jpeg').split(';')[0],buffer:await photo.body(),
  });
  await picture.locator('.upload-name').filter({hasText:'Aleteia-capa.jpg'}).waitFor();
  await label(picture,'Texto alternativo').fill('Capa de Aleteia');
  await button(editor,'＋ Vídeo').click();
  const video=editor.locator('.block-card[open]');
  await video.locator('input[type=file]').setInputFiles({name:'Movimento-de-teste.mp4',mimeType:'video/mp4',buffer:await clip.body()});
  await video.locator('.upload-name').filter({hasText:'Movimento-de-teste.mp4'}).waitFor();
  await label(video,'Descrição do vídeo').fill('Movimento de teste');
  const blocks=editor.locator('#blocks .block-card');
  const labels=()=>blocks.locator('.block-name').allTextContents();
  assert.deepEqual(await labels(),['Texto','Imagem','Vídeo']);
  await blocks.nth(1).locator('summary').press('Alt+ArrowUp');
  await blocks.nth(2).locator('summary').press('Alt+ArrowUp');
  assert.deepEqual(await labels(),['Imagem','Vídeo','Texto']);
  await editor.locator('#section-order summary').click();
  const newRow=editor.locator('[data-section-order="'+section+'"]');
  const next=editor.locator('[data-section-order="obras-comissionadas"]');
  await drag(page,newRow.locator('.mesa-sort-grip'),next,{after:true});
  await editor.locator('#section-order summary').click();
  const sectionView=stage.locator('#'+section);
  await sectionView.locator('h2').waitFor({state:'attached'});
  assert.deepEqual(await sectionView.locator('.chapter3-block').evaluateAll(nodes=>nodes.map(el=>el.firstElementChild.tagName)),['IMG','VIDEO','P']);
  await saved(editor);
  await page.reload({waitUntil:'domcontentloaded'});
  await stage.locator('#'+section+' .chapter3-block').nth(2).waitFor({state:'attached'});
  await open(page,base,'/capitulo-3');
  const result=page.locator('#'+section);
  await result.locator('h2').waitFor({state:'attached'});
  assert.equal(await result.evaluate(el=>el.previousElementSibling.id),'obras-comissionadas');
  const children=result.locator('.chapter3-block');
  assert.deepEqual(await children.evaluateAll(nodes=>nodes.map(el=>el.firstElementChild.tagName)),['IMG','VIDEO','P']);
  assert.equal(await result.locator('p').textContent(),copy);
  await result.locator('img').evaluate(img=>img.decode());
  await page.waitForFunction(id=>{
    const player=document.getElementById(id)?.querySelector('video');
    return player?.videoWidth>0&&player.duration>0;
  },section);
  console.log('Site: seção da Aleteia com fotografia, MP4 e texto reordenados; a composição real manteve a sequência e abriu as duas mídias.');
}

async function testContacts(page,base){
  await sheet(page,base,'site/contato');
  const editor=frame(page,'Editor de Contato'), stage=contentFrame(editor);
  await editor.locator('#frame-status').waitFor({state:'hidden'});
  const add=async(name)=>{
    await editor.locator('#add-entry summary').click();
    await button(editor,name).click();
    return editor.locator('.contact-entry[open]');
  };
  const contact=await add('Novo contato');
  await label(contact,'Nome ou equipe').fill('Produção da Aleteia');
  await label(contact,'E-mail').fill('aleteia@example.test');
  const entry=await add('Nova informação');
  await label(entry,'Título da informação').fill('Informações da Aleteia');
  await label(entry,'Texto').fill('A experiência deve ser agendada.');
  await label(editor,'Idioma do texto').selectOption('en');
  await label(entry,'Título da informação').fill('Aleteia information');
  await label(entry,'Texto').fill('Book the experience in advance.');
  await text(stage,'Aleteia information').waitFor({state:'attached'});
  await label(editor,'Idioma do texto').selectOption('pt');
  await text(stage,'Informações da Aleteia').waitFor({state:'attached'});
  await entry.locator('summary').press('Alt+ArrowUp');
  await saved(editor);
  const stored=(await get(page,base,'/mesa-api/contact')).state.entries;
  assert.equal(stored[0].copy.pt.label,'Informações da Aleteia');
  assert.equal(stored[0].copy.en.label,'Aleteia information');
  await open(page,base,'/capitulo-5');
  const items=page.locator('.chapter5-entries .chapter5-entry');
  await items.nth(1).waitFor({state:'attached'});
  assert.deepEqual(await items.locator('h3').allTextContents(),['Informações da Aleteia','Produção da Aleteia']);
  assert.equal(await items.nth(1).locator('a').getAttribute('href'),'mailto:aleteia@example.test');
  console.log('Contato: novos canais e ordem na composição salva, tradução aplicada e persistida.');
}

async function testRevoke(page,guest,base){
  const review=await page.request.post(base+'/mesa-api/reviews?project=project-aleteia-prioridade-2',{
    headers:{Origin:base,'Content-Type':'text/html','X-Mesa-Title':encodeURIComponent('Aleteia · Convite de teste')},
    data:'<!doctype html><html lang="pt-BR"><head><title>Aleteia</title></head><body><main><h1>Aleteia por convite</h1></main></body></html>',
  });
  assert.equal(review.status(),201);
  const {token}=await review.json();
  try{
    await sheet(page,base,'site/apresentacao-por-convite');
    const editor=frame(page,'Editor de Apresentação por convite');
    await button(editor,'Gerenciar convites').click();
    const manager=editor.getByRole('dialog',{name:'Convites da prévia'});
    await label(manager,'Nome do convite').fill('Aleteia · Revogação de teste');
    await label(manager,'Versão de revisão').selectOption(token);
    await button(manager,'Gerar código').click();
    await text(manager,'Convite criado.').waitFor();
    const code=await manager.locator('#invite-list code').textContent();
    await open(guest,base,'/capitulo-4');
    const entry=guest.locator('.client-access-form[data-mesa-invite-ready="true"]');
    await entry.locator('#presentation-code').fill(code);
    await entry.locator('button[type=submit]').click();
    await guest.getByRole('heading',{name:'Aleteia por convite',exact:true}).waitFor({state:'attached'});
    const reader=guest.url();
    assert.match(reader,/\/convite\//);
    page.once('dialog',confirmation=>confirmation.accept());
    await button(manager,'Revogar').click();
    await text(manager,'Convite revogado.').waitFor();
    const reopened=await guest.reload({waitUntil:'domcontentloaded'});
    assert.equal(reopened.status(),404);
    await guest.getByRole('heading',{name:'Revisão indisponível',exact:true}).waitFor();
    await open(guest,base,'/capitulo-4');
    await entry.locator('#presentation-code').fill(code);
    await entry.locator('button[type=submit]').click();
    await text(entry,'Convite indisponível. Peça um novo código.').waitFor();
    console.log('Convite revogado: código recusado e apresentação anteriormente aberta bloqueada ao recarregar.');
  }finally{
    await page.request.delete(base+'/mesa-api/reviews/'+token,{headers:{Origin:base}});
  }
}

const models=[
  {name:'Proposta',slug:'proposta',field:'Destinatário',value:'Instituição Aleteia'},
  {name:'Documento editorial',slug:'documento-editorial',field:'Autoria',value:'Equipe Aleteia'},
];
const longCopy='O projeto prevê pesquisa de materiais, direção artística e desenvolvimento colaborativo. As etapas de produção e montagem consideram o espaço, a relação com o público e a documentação da experiência. O calendário será consolidado com a equipe após a aprovação do escopo e dos recursos. Conferência final Aleteia.';
export async function testPDF(page,base,output){
  await mkdir(output,{recursive:true});
  for(const model of models){
    await sheet(page,base,'acervo');
    const acervo=frame(page,'Acervo de modelos');
    await button(acervo,model.name).click();
    await button(acervo,'Criar em Montar').click();
    const title=model.name+' · Aleteia';
    await label(acervo,'Nome do novo projeto').fill(title);
    await button(acervo,'Criar rascunho').click();
    const lab=frame(page,'Laboratório de Composição'), editor=lab.frameLocator('#engine');
    await lab.getByRole('heading',{name:title,exact:true}).waitFor({timeout:65000});
    const art=editor.locator('#labArtboard');
    await art.waitFor();
    await editor.locator('.mesa-flow-context h2').waitFor();
    const back=button(editor,'Visão da página');
    if(await back.isVisible())await back.click();
    await button(editor,'Página').click();
    await button(editor,'Assinatura').click();
    const header=label(editor,'Cabeçalho');
    if(!await header.isVisible())await text(editor,'Cabeçalho e rodapé').click();
    await header.fill('LABMATTAR / ALETEIA');
    await label(editor,'Texto do rodapé').fill('Revisão editorial Aleteia');
    await back.click();
    await button(editor,'Texto').click();
    await button(editor,'Corpo').click();
    const field=label(editor,model.field);
    if(!await field.isVisible())await editor.locator('summary').filter({hasText:'Campos desta página'}).click();
    await field.fill(model.value);
    await button(editor,'Editar texto').click();
    await editor.locator('#labRenderedBody').fill(longCopy);
    await button(editor,'Corpo').focus();
    await text(art,model.value).waitFor();
    await text(art,'Revisão editorial Aleteia').waitFor();
    await text(art,longCopy).waitFor({state:'attached'});
    assert.equal(await art.locator('[data-folio] .lm-lab-signature-caption').textContent(),'01');
    await text(lab,'Arquivo').click();
    await button(lab,'Exportar').click();
    await editor.locator('#labDeliveryDialog').waitFor();
    const [download]=await Promise.all([
      page.waitForEvent('download',{timeout:90000}),editor.locator('#labExportPdf').click(),
    ]);
    assert.equal(await download.failure(),null);
    await download.saveAs(join(output,model.slug+'.pdf'));
    await editor.locator('#labDeliveryDialog[aria-busy=false]').waitFor();
    await editor.locator('#labDeliveryBack').click();
    await editor.locator('#labDeliveryDialog').waitFor({state:'hidden'});
    await text(lab,'Arquivo').click();
    await lab.locator('#montar-save-changes').click();
    await text(lab,'Salvo no espaço compartilhado').waitFor();
    console.log('PDF exportado pelo editor: '+model.name+' com o material de teste da Aleteia.');
  }
}

export async function testMesaPriority2(browser,base=preview,output='mesa-priority-2-proof',{pdfOnly=false}={}){
  const url=new URL(base);
  assert.ok(url.origin===preview||url.hostname==='127.0.0.1','Use a prévia da Mesa ou um ambiente local isolado.');
  const options={viewport:{width:1560,height:1000},locale:'pt-BR',reducedMotion:'reduce',
    acceptDownloads:true,ignoreHTTPSErrors:url.hostname==='127.0.0.1'};
  const context=await browser.newContext(options), guestContext=await browser.newContext(options);
  try{
    for(const browserContext of [context,guestContext])await browserContext.addInitScript(()=>{
      sessionStorage.setItem('mattar-navigation-guide-seen','1');
    });
    const page=await context.newPage(),guest=await guestContext.newPage();
    page.setDefaultTimeout(35000);
    guest.setDefaultTimeout(35000);
    const account=await page.request.post(base+'/mesa-api/account/create',{
      headers:{Origin:base},data:{name:'Teste editorial',spaceName:'Aleteia · Prioridade 2 '+randomUUID().slice(0,8)},
    });
    assert.equal(account.status(),201);
    if(!pdfOnly){
      const image=await testPortfolio(page,base);
      await testChapter(page,base,image);
      await testContacts(page,base);
      await testRevoke(page,guest,base);
    }
    await testPDF(page,base,output);
  }finally{await Promise.all([context.close(),guestContext.close()]);}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  try{await testMesaPriority2(browser);}
  finally{await browser.close();}
}
