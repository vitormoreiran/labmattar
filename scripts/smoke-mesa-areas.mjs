import {enterTestWorkspace} from './mesa-test-workspace.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

async function testPinnedCardWhileTyping(page,card){
  const stage=card.locator('#previewStage');
  await card.getByRole('button',{name:'CARTÃO DIGITAL',exact:true}).click();
  await card.locator('#previewStage[data-composition="card"] canvas').waitFor();
  const phone=card.locator('#phone');
  await phone.focus();
  const viewport=page.locator('#mesa-workspaces > iframe[title="Cartão MATTAR"]');
  await page.evaluate(()=>{
    Object.defineProperty(visualViewport,'height',{configurable:true,value:310});
    Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:20});
    visualViewport.dispatchEvent(new Event('resize'));
  });
  try{
    await card.locator('body[data-mesa-card-keyboard]').waitFor();
    assert.equal(await viewport.evaluate(frame=>frame.getBoundingClientRect().height),310);
    assert.equal(await viewport.evaluate(frame=>frame.getBoundingClientRect().top),20);
    await phone.fill('+55 11 91234-5678');
    await card.getByRole('img',{name:/91234-5678/}).waitFor();
    await stage.evaluate(el=>new Promise((resolve,reject)=>{
      const deadline=performance.now()+2000;
      const check=()=>{
        const image=el.querySelector('canvas').getBoundingClientRect();
        const field=document.getElementById('phone').getBoundingClientRect();
        if(image.top>=0&&image.bottom<field.top&&field.bottom<=innerHeight){
          resolve();
        }else if(performance.now()>deadline){
          reject(Error('O cartão e o campo de telefone precisam estar visíveis juntos.'));
        }else{
          requestAnimationFrame(check);
        }
      };
      check();
    }));
  }finally{
    await page.evaluate(()=>{
      Reflect.deleteProperty(visualViewport,'height');
      Reflect.deleteProperty(visualViewport,'offsetTop');
      visualViewport.dispatchEvent(new Event('resize'));
    });
  }
  await card.locator('body[data-mesa-card-keyboard]').waitFor({state:'detached'});
}

export async function testMesaCard(page,base,{downloads=true}={}){
  await page.goto(base+'/mesa-unificada#montar',{waitUntil:'domcontentloaded'});
  await page.getByText('Ferramentas auxiliares',{exact:true}).click();
  const entry=page.getByRole('link',{name:/^Cartão MATTAR/});
  await entry.click();
  const card=page.frameLocator('iframe[title="Cartão MATTAR"]');
  await card.getByRole('heading',{name:'Cartão MATTAR',exact:true}).waitFor();
  const preview=card.locator('#previewStage[data-ready="true"] canvas');
  await preview.waitFor();
  await card.locator('#name').fill('Pessoa de teste');
  await card.locator('#email').fill('teste@example.test');
  await card.locator('#exampleLabel').waitFor({state:'hidden'});
  const appearance=page.getByLabel('Aparência',{exact:true});
  const original=await appearance.inputValue();
  await appearance.selectOption('dark');
  await card.locator('html[data-mesa-theme="dark"]').waitFor({state:'attached'});
  await card.locator('link[href$="/mesa-tools.css"]').evaluate(sheet=>sheet.sheet||new Promise(resolve=>sheet.addEventListener('load',resolve,{once:true})));
  assert.equal(await card.locator('body').evaluate(body=>getComputedStyle(body).backgroundColor),'rgb(25, 24, 23)');
  assert.equal(await card.locator('body').evaluate(body=>body.scrollWidth<=innerWidth+1),true);
  const formatBorders=await card.locator('.format-tabs button').evaluateAll(buttons=>buttons.map(button=>getComputedStyle(button).borderColor));
  assert.notEqual(formatBorders[0],formatBorders[1]);
  await card.locator('#openPreview').click();
  await card.getByRole('dialog',{name:'Prévia ampliada'}).waitFor();
  await card.getByRole('button',{name:'Fechar prévia'}).click();
  await card.getByText('Composição, símbolo e cores',{exact:true}).click();
  await card.locator('#symbolOptions button').first().waitFor();
  await card.getByText('Composição, símbolo e cores',{exact:true}).click();
  if(downloads){
    async function file(id){
      const [download]=await Promise.all([page.waitForEvent('download'),card.locator('#'+id).click()]);
      assert.equal(await download.failure(),null);
      return readFile(await download.path());
    }
    const png=await file('downloadPNG');
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[480,132]);
    await card.getByRole('button',{name:'CARTÃO DIGITAL',exact:true}).click();
    await card.locator('#previewStage[data-format="card"] canvas').waitFor();
    assert.match((await file('downloadHTML')).toString('utf8'),/teste@example\.test/);
    assert.match((await file('downloadContact')).toString('utf8'),/BEGIN:VCARD/);
  }
  if(await page.evaluate(()=>matchMedia('(max-width:760px)').matches))await testPinnedCardWhileTyping(page,card);
  await card.getByRole('link',{name:'Voltar a Criações',exact:true}).click();
  await page.getByRole('heading',{name:'Montar',exact:true}).waitFor();
  await entry.click();
  assert.equal(await card.locator('#name').inputValue(),'Pessoa de teste');
  await appearance.selectOption(original);
  console.log(downloads?'Cartão MATTAR: assinatura PNG, cartão HTML e contato exportados na Mesa.':'Cartão MATTAR: editor móvel, tema e retorno para Montar verificados.');
}

export async function testMesaAreas(browser,base,{checkChapter=true}={}){
  const go=(page,area)=>page.goto(base+'/mesa-unificada#'+area,{waitUntil:'domcontentloaded'});
  const frame=(page,title)=>page.frameLocator('iframe[title="'+title+'"]');
  const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
  const link=(scope,name)=>scope.getByRole('link',{name,exact:true});
  const heading=(scope,name)=>scope.getByRole('heading',{name,exact:true});
  const desktop=await browser.newContext({viewport:{width:1440,height:920},locale:'pt-BR',reducedMotion:'reduce'});
  try {
    const page=await desktop.newPage();
    page.setDefaultTimeout(35000);
    await enterTestWorkspace(page,base);
    await go(page,'inicio');
    await heading(page,'Em andamento').waitFor();
    await page.getByText('Nenhum trabalho em andamento.',{exact:false}).waitFor();
    await page.getByText('Os rascunhos salvos em Montar aparecem aqui.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:/^Ver referência/}).getAttribute('href'),'#montar/referencia/aleteia');
    await page.getByRole('link',{name:/^Apresentações do Capítulo 4/}).click();
    await heading(page,'Capítulo 4').waitFor();
    await link(page,'Nova apresentação').click();
    await heading(page,'Nova apresentação do Capítulo 4').waitFor();
    await link(page,'Início').click();
    await page.getByRole('link',{name:/^Documentos e PDF/}).click();
    const acervo=frame(page,'Acervo de modelos');
    await heading(acervo,'Acervo').waitFor();
    const appearance=page.getByLabel('Aparência',{exact:true});
    await appearance.selectOption('dark');
    await acervo.locator('html[data-mesa-theme="dark"]').waitFor({state:'attached'});
    await page.reload();
    await acervo.locator('html[data-mesa-theme="dark"]').waitFor({state:'attached'});
    assert.equal(await appearance.inputValue(),'dark');
    await appearance.selectOption('light');
    await acervo.locator('html[data-mesa-theme="light"]').waitFor({state:'attached'});
    await acervo.getByText('Escolha um modelo de página ou documento e abra uma cópia editável em Montar.',{exact:true}).waitFor();
    await button(acervo,'Proposta').click();
    assert.equal(await button(acervo,'Proposta').getAttribute('aria-pressed'),'true');
    await acervo.locator('#model-meta').getByText(/A4 vertical.*3 páginas/).waitFor();
    await button(acervo,'Próxima página').click();
    await acervo.locator('#model-page-count').getByText('2 / 3',{exact:true}).waitFor();
    await button(acervo,'Ampliar a página do modelo').click();
    const expanded=acervo.getByRole('dialog',{name:'Condições comerciais'});
    await expanded.locator('img').evaluate(image=>image.decode());
    await button(expanded,'Fechar').click();
    await button(acervo,'Criar em Montar').click();
    await acervo.getByLabel('Nome do novo projeto').fill('Proposta de validação');
    await button(acervo,'Criar rascunho').click();
    const montar=frame(page,'Laboratório de Composição');
    await heading(montar,'Proposta de validação').waitFor({timeout:65000});
    await montar.getByText('Página 01 / 03',{exact:true}).waitFor();
    await page.waitForURL(/#montar\/rascunho\/project-/);
    const draftHash=new URL(page.url()).hash;
    await link(page,'Início').click();
    await heading(page,'Proposta de validação').waitFor();
    assert.equal(await link(page,'Retomar edição').getAttribute('href'),draftHash);
    assert.equal(await page.locator('#home-drafts a[href="'+draftHash+'"]').count(),0);
    console.log('Início: atalhos por tarefa, referência da Aleteia e retomada da Proposta sem duplicação.');
    console.log('Acervo: modelo A4, ampliação, paginação e criação em Montar.');

    await link(page,'Site').click();
    await heading(page,'Site').waitFor();
    await page.getByText('Edite os capítulos na prévia ou abra o editor do site público.',{exact:true}).waitFor();
    const site=frame(page,'Editor de Como trabalhamos');
    const chapter=site.frameLocator('#chapter-frame');
    let releaseEditor;
    if(checkChapter){
      const chapterReady=new Promise(resolve=>{releaseEditor=resolve;});
      await page.route('**/mesa-editor/chapter-editor.mjs',async route=>{
        await chapterReady;
        await route.continue();
      },{times:1});
    }
    try {
      await link(page,'Editar capítulo Como trabalhamos').click();
      if(checkChapter)await chapter.locator('#proposta p[title="Editar parágrafo"]').first().waitFor({state:'attached'});
    } finally {
      releaseEditor?.();
    }
    await heading(site,'Como trabalhamos').waitFor();
    await link(site,'Voltar ao Site').waitFor();
    assert.equal(await page.locator('#mesa-detailbar').isVisible(),false);
    const stage=await site.locator('.chapter-area').boundingBox();
    const toolbar=await site.locator('.chapter-toolbar').boundingBox();
    assert.ok(toolbar.y>=stage.y+stage.height-2);
    if(checkChapter){
      await site.locator('#frame-status').waitFor({state:'hidden'});
      await button(site,'Celular').click();
      assert.equal(await site.locator('#stage').getAttribute('data-size'),'narrow');
      await site.locator('#section').selectOption('abertura');
      await button(site,'Editar seção').click();
      const paragraph=site.locator('#paragraph-0');
      await paragraph.fill('Texto revisado na prévia da Mesa.');
      await chapter.locator('#proposta p').filter({hasText:/Texto revisado na prévia da Mesa/i}).first().waitFor({state:'attached'});
      await site.locator('#close-editor').click();
    }
    await button(site,'Revisão').click();
    await page.getByText('Entre na sua conta para enviar ou decidir uma aprovação.',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await link(site,'Voltar ao Site').click();
    await link(page,'Abrir Portfólio').click();
    await heading(page,'Portfólio').waitFor();
    console.log('Site: capítulos, prévia contextual, retorno e acesso à revisão.');

    await page.getByText('Edite as fichas, capas e galerias das obras que aparecem no site.',{exact:true}).waitFor();
    const categories=page.getByLabel('Categoria',{exact:true});
    await categories.selectOption({label:'JANTARES IMERSIVOS'});
    await page.getByRole('searchbox',{name:'Buscar obra'}).fill('cada corpo');
    await page.locator('#mesa-portfolio-status').getByText('1 obra',{exact:true}).waitFor();
    const edit=link(page,'Editar CADA CORPO ABRE UM MUNDO');
    assert.match(await edit.getAttribute('href'),/#portfolio\/cada-corpo-abre-um-mundo-7fd88076$/);
    await edit.click();
    const portfolio=frame(page,'Editor do Portfólio');
    await heading(portfolio,'CADA CORPO ABRE UM MUNDO').waitFor();
    await heading(portfolio,'Galeria').waitFor();
    assert.equal(await page.locator('#mesa-detailbar').isVisible(),false);
    const addMedia=portfolio.getByText('Adicionar mídia',{exact:true});
    await addMedia.click();
    const menu=portfolio.locator('.mesa-gallery-add');
    await button(menu,'Adicionar imagens').waitFor();
    await button(menu,'Selecionar imagem').waitFor();
    await page.keyboard.press('Escape');
    await button(portfolio,'Informações e capa').click();
    const work=portfolio.locator('#projectDialog');
    await work.getByLabel('Nome',{exact:true}).waitFor();
    await button(work,'Cancelar').click();
    await link(portfolio,'Voltar ao Portfólio').click();
    await heading(page,'Portfólio').waitFor();
    assert.equal(await page.getByRole('searchbox',{name:'Buscar obra'}).inputValue(),'cada corpo');
    console.log('Portfólio: busca, categoria, ficha, galeria, mídia e retorno com filtro aplicado.');
    await testMesaCard(page,base);
  } finally {
    await desktop.close();
  }

  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'pt-BR'});
  try {
    const page=await mobile.newPage();
    await go(page,'inicio');
    await link(page,'Editar ficha da Aleteia').waitFor();
    const home=page.locator('#mesa-inicio');
    assert.equal(await home.evaluate(el=>el.ownerDocument.documentElement.scrollWidth<=el.ownerDocument.documentElement.clientWidth+1),true);
    await link(page,'Editar ficha da Aleteia').click();
    await heading(frame(page,'Editor do Portfólio'),'ALETEIA').waitFor();
    for(const [area,title] of [['acervo','Acervo'],['site','Site'],['portfolio','Portfólio']]){
      await go(page,area);
      const view=area==='acervo'?frame(page,'Acervo de modelos'):page;
      await heading(view,title).waitFor();
      if(area==='acervo'){
        await page.waitForFunction(()=>{
          const library=document.querySelector('iframe[title="Acervo de modelos"]')?.contentDocument;
          return ['modelos','mesa-controls','mesa-areas'].every(name=>library?.querySelector(`link[href$="/${name}.css"]`)?.sheet);
        });
        await view.locator('#model-image[src]').evaluate(image=>image.decode());
      }
      const target=area==='acervo'?view.locator('body'):view.locator('#mesa-'+area);
      const {content,viewport}=await target.evaluate(el=>({content:el.scrollWidth,viewport:el.ownerDocument.documentElement.clientWidth}));
      assert.ok(content<=viewport+1,`${title}: ${content}px de conteúdo em ${viewport}px de largura`);
    }
    await page.getByRole('searchbox',{name:'Buscar obra'}).fill('Aleteia');
    await link(page,'Editar ALETEIA').click();
    const editor=frame(page,'Editor do Portfólio');
    await heading(editor,'ALETEIA').waitFor();
    assert.ok(await editor.locator('body').evaluate(body=>body.scrollWidth<=innerWidth+1));
    console.log('Início, Acervo, Site e Portfólio conferidos em tela de celular emulada.');
    await testMesaCard(page,base,{downloads:false});
  } finally {
    await mobile.close();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  try { await testMesaAreas(browser,'https://labmattar-mesa-previa.vitormoreiran.workers.dev'); }
  finally { await browser.close(); }
}
