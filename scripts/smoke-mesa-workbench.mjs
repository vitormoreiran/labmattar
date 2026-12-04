import {enterTestWorkspace} from './mesa-test-workspace.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

async function assertTextContrast(locator,pseudo=null){
  const {label,ratio}=await locator.evaluate((element,pseudo)=>{
    const view=element.ownerDocument.defaultView;
    const style=view.getComputedStyle(element,pseudo);
    const rgb=value=>value.match(/[\d.]+/g).map(Number);
    const luminance=([red,green,blue])=>[red,green,blue].reduce((sum,value,index)=>{
      const channel=value/255;
      return sum+[.2126,.7152,.0722][index]*(channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
    },0);
    let surface=element;
    while(surface&&rgb(view.getComputedStyle(surface).backgroundColor)[3]===0)surface=surface.parentElement;
    const foreground=luminance(rgb(style.color));
    const background=luminance(rgb(view.getComputedStyle(surface).backgroundColor));
    return {label:element.textContent.trim()||element.placeholder||element.id,ratio:(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05)};
  },pseudo);
  assert.ok(ratio>=4.5,`${label} has ${ratio.toFixed(2)}:1 contrast`);
}

async function downloadFrom(page,editor,id,extension){
  const [download]=await Promise.all([
    page.waitForEvent('download',{timeout:90000}),
    editor.locator('#'+id).click(),
  ]);
  assert.equal(await download.failure(),null);
  assert.ok(download.suggestedFilename().endsWith('.'+extension));
  const bytes=await readFile(await download.path());
  assert.ok(bytes.length>900);
  await editor.locator('#labDeliveryDialog[aria-busy="false"]').waitFor();
  return bytes;
}

export async function testMesaWorkbench(browser,base,{checkVideo=true}={}){
  const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
  async function start(viewport) {
    const context=await browser.newContext({viewport,locale:'pt-BR',reducedMotion:'reduce',acceptDownloads:true,isMobile:viewport.width<=450,hasTouch:viewport.width<=450});
    const page=await context.newPage();
    page.setDefaultTimeout(25000);
    page.on('dialog',dialog=>dialog.accept());
    await enterTestWorkspace(page,base);
    await page.goto(base+'/mesa-unificada#montar/nova/apresentacao',{waitUntil:'domcontentloaded'});
    await page.getByLabel('Nome do projeto').fill('Validação da mesa');
    await button(page,'Criar rascunho').click();
    const lab=page.frameLocator('iframe[title="Laboratório de Composição"]');
    await lab.getByRole('heading',{name:'Validação da mesa',exact:true}).waitFor();
    const editor=lab.frameLocator('#engine');
    const board=editor.locator('#labArtboard');
    await board.waitFor();
    return {context,page,lab,editor,board};
  }
  const desktop=await start({width:1440,height:920});
  try {
    const {page,lab,editor,board}=desktop;
    const outline=lab.getByRole('complementary',{name:'Páginas da criação'});
    const stage=editor.locator('.lm-lab-stage');
    const inspector=editor.locator('.lm-lab-inspector');
    const footer=lab.locator('#montar-page-tools');
    assert.equal(await page.locator('#mesa-detailbar').isVisible(),false);
    assert.equal(await editor.locator('.lm-lab-prep').isVisible(),false);
    assert.equal(await stage.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(238, 237, 232)');
    assert.ok((await stage.boundingBox()).width>600);
    assert.ok((await footer.boundingBox()).y>(await lab.locator('#engine').boundingBox()).y);
    await outline.locator('.montar-page-image img[src^="data:image/webp"]').first().waitFor({timeout:35000});
    await button(outline,'Lista').click();
    assert.equal(await outline.locator('.montar-page-image').first().isVisible(),false);
    await button(outline,'Miniaturas').click();
    assert.equal(await outline.locator('.montar-page-image').first().isVisible(),true);
    const left=outline.getByRole('separator');
    const leftBefore=(await outline.boundingBox()).width;
    await left.press('ArrowRight');
    assert.ok((await outline.boundingBox()).width>leftBefore);
    const rightWidth=(await inspector.boundingBox()).width;
    await inspector.getByRole('separator').press('ArrowLeft');
    assert.ok((await inspector.boundingBox()).width>rightWidth);
    await button(lab,'Páginas').click();
    assert.equal(await outline.isVisible(),false);
    await button(lab,'Páginas').click();
    assert.equal(await outline.isVisible(),true);
    await button(lab,'Inspetor').click();
    assert.equal(await inspector.isVisible(),false);
    await button(lab,'Inspetor').click();
    assert.equal(await inspector.isVisible(),true);
    const zoom=()=>board.getAttribute('data-preview-zoom').then(Number);
    const fit=await zoom();
    await button(lab,'Aumentar zoom').click();
    assert.ok(await zoom()>fit);
    await button(lab,'Ajustar à área').click();
    assert.ok(Math.abs(await zoom()-fit)<.02);
    const inspectorGroup=label=>editor.locator('.mesa-compor-adjust > summary').filter({hasText:label});
    const back=button(editor,'Visão da página');
    const enter=async name=>{
      if(await back.isVisible())await back.click();
      await button(editor,name).click();
    };
    await enter('Texto');
    await button(editor,'Bloco').click();
    await inspectorGroup('Animação do texto').click();
    assert.equal(await button(editor,'Animar texto').isVisible(),true);
    const inspectorWidth=(await inspector.boundingBox()).width;
    const mediaDialog=editor.locator('#labAcervoDialog');
    await page.route('**/acervo/index.json',route=>route.fulfill({json:{
      rootId:'13SMGPjdZF3jxEmM4OmWi0T1OoBPCNJqW',projects:[{id:'contraste-teste',name:'Pasta de teste'}],
    }}));
    await page.route('**/acervo/projects/contraste-teste.json',route=>route.fulfill({json:{
      projectId:'contraste-teste',entries:[{id:'foto-teste',parent:'contraste-teste',name:'01.jpg',kind:'image',mime:'image/jpeg'}],
    }}));
    await page.route('**/api/acervo/public-thumb?*',route=>route.fulfill({
      status:302,headers:{location:'/mesa-editor/modelos/leitura-1.webp'},
    }));
    await page.getByLabel('Aparência',{exact:true}).selectOption('dark');
    await editor.locator('html[data-mesa-theme="dark"]').waitFor({state:'attached'});
    await enter('Fundo');
    await button(editor,'Imagem').click();
    const photos=editor.getByRole('group',{name:'Fotos disponíveis',exact:true});
    const firstPhoto=photos.locator('button').first();
    const background=editor.locator('#labBackground');
    assert.equal(await background.inputValue(),'color');
    await firstPhoto.locator('img').evaluate(async image=>image.decode());
    assert.equal(await firstPhoto.getAttribute('aria-pressed'),'false');
    await firstPhoto.click();
    assert.equal(await background.inputValue(),'photo');
    assert.equal(await firstPhoto.getAttribute('aria-pressed'),'true');
    await button(editor,'Cor').click();
    await button(editor,'Trocar fundo por cor').click();
    await button(editor,'Imagem').click();
    assert.equal(await button(editor,'Animar texto').isVisible(),false);
    assert.ok(Math.abs((await inspector.boundingBox()).width-inspectorWidth)<2);
    await button(editor,'Escolher imagem').click();
    await mediaDialog.waitFor();
    const folder=mediaDialog.locator('.lm-acervo-folder').first();
    await assertTextContrast(folder.locator('.lm-acervo-folder-name'));
    await folder.click();
    const file=mediaDialog.locator('.lm-acervo-file').first();
    const search=mediaDialog.locator('#labAcervoSearch');
    await file.waitFor();
    await assertTextContrast(search,'::placeholder');
    await search.press('Tab');
    assert.ok(await file.evaluate(element=>element.matches(':focus-visible')));
    assert.equal(await file.evaluate(element=>getComputedStyle(element).outlineStyle),'solid');
    await assertTextContrast(file.locator('strong'));
    await file.hover();
    await assertTextContrast(file.locator('small'));
    await button(editor,'Fechar seletor de arquivos').click();
    await mediaDialog.waitFor({state:'hidden'});
    await button(editor,'Vídeo').click();
    assert.equal(await button(editor,'Escolher imagem').isVisible(),false);
    assert.ok(Math.abs((await inspector.boundingBox()).width-inspectorWidth)<2);
    await button(editor,'Escolher vídeo').click();
    await mediaDialog.waitFor();
    await button(editor,'Fechar seletor de arquivos').click();
    await mediaDialog.waitFor({state:'hidden'});
    await enter('Página');
    await editor.getByText('Proporção da página',{exact:true}).waitFor();
    await enter('Texto');
    await button(editor,'Título').click();
    assert.equal(await editor.locator('#labTitleInput').isVisible(),false);
    const title=editor.locator('#labRenderedTitle'), body=editor.locator('#labRenderedBody');
    await button(editor,'Editar título').click();
    assert.equal(await title.evaluate(el=>el===el.ownerDocument.activeElement),true);
    await title.fill('Capa preservada');
    await title.press('End');
    await title.press('Enter');
    await page.keyboard.insertText('Segunda linha');
    await button(editor,'Corpo').click();
    await button(editor,'Adicionar texto').click();
    assert.equal(await body.evaluate(el=>el===el.ownerDocument.activeElement),true);
    await body.fill('Parágrafo escrito na composição.');
    await button(editor,'Ocultar corpo do texto').click();
    assert.equal(await body.isVisible(),false);
    await button(editor,'Mostrar texto').click();
    assert.equal(await body.textContent(),'Parágrafo escrito na composição.');
    await button(editor,'Bloco').click();
    const width=editor.locator('#labTextWidth');
    const widthBefore=await width.inputValue();
    await width.press('ArrowLeft');
    assert.notEqual(await width.inputValue(),widthBefore);
    const position=editor.locator('#labTextPositionY');
    await button(editor,'Base').click();
    assert.equal(await position.inputValue(),'100');
    assert.equal(await button(editor,'Base').getAttribute('aria-pressed'),'true');
    await position.press('ArrowLeft');
    assert.equal(await button(editor,'Base').getAttribute('aria-pressed'),'false');
    await button(editor,'Centro').click();
    assert.equal(await position.inputValue(),'50');
    await button(editor,'Ajustar margem da página').click();
    const margin=editor.locator('#labMargin');
    assert.ok(await margin.evaluate(input=>input===input.ownerDocument.activeElement));
    const marginBefore=await margin.inputValue();
    await margin.press('ArrowRight');
    assert.notEqual(await margin.inputValue(),marginBefore);
    await enter('Texto');
    assert.equal(await width.isVisible(),true);
    await inspectorGroup('Cor do texto').click();
    await button(editor,'Título').click();
    assert.equal(await editor.locator('#labTextWidth').isVisible(),false);
    await inspectorGroup('Fonte por palavra').click();
    await editor.locator('#labTitleWords button').first().waitFor();
    await button(lab,'Próxima página').click();
    await lab.getByText('Página 02 / 02',{exact:true}).waitFor();
    await button(lab,'Página anterior').click();
    await lab.getByText('Página 01 / 02',{exact:true}).waitFor();
    const savedTitle='Capa preservada\nSegunda linha';
    assert.equal(await editor.locator('#labTitleInput').inputValue(),savedTitle);
    await button(editor,'Editar título').click();
    await title.fill('Mudança cancelada');
    await title.press('Escape');
    assert.equal(await editor.locator('#labTitleInput').inputValue(),savedTitle);
    await button(lab,'Próxima página').click();
    await button(outline,'Adicionar página').click();
    await lab.getByText('Página 03 / 03',{exact:true}).waitFor();
    const cards=outline.locator('button[data-page]');
    const from=await cards.last().locator('.mesa-sort-grip').boundingBox();
    const to=await cards.nth(1).boundingBox();
    await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
    await page.mouse.down();
    await page.mouse.move(to.x+38,to.y+to.height*.18,{steps:14});
    await outline.locator('[data-sort-drop]').waitFor();
    await page.mouse.up();
    await lab.getByText('Página 02 / 03',{exact:true}).waitFor();
    const names=()=>lab.locator('body').evaluate(()=>window.LabDesk.snapshot().document.pages.map(item=>item.name));
    const order=await names();
    assert.equal(order[1],'Nova página');
    await lab.getByText('Arquivo',{exact:true}).click();
    await button(lab,'Exportar').click();
    const delivery=editor.locator('#labDeliveryDialog');
    await delivery.waitFor();
    await assertTextContrast(delivery.locator('#labDeliveryPages .lab-delivery-page-number').first());
    await assertTextContrast(delivery.locator('[data-delivery-format="pdf"] .detail'));
    await assertTextContrast(delivery.locator('#labExportPdf'));
    const report=()=>delivery.evaluate(()=>window.LabPages.lastExport);
    const pdf=await downloadFrom(page,editor,'labExportPdf','pdf');
    assert.equal(pdf.toString('ascii',0,5),'%PDF-');
    assert.equal([...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length,3);
    assert.deepEqual((await report()).pages.map(item=>item.name),order);
    await editor.locator('[data-delivery-format="html"]').click();
    const html=(await downloadFrom(page,editor,'labExportHtml','html')).toString('utf8');
    assert.match(html,/<!doctype html>/i);
    const saved=html.match(/<script type="application\/json" id="project">([\s\S]*?)<\/script>/);
    assert.ok(saved);
    const exported=JSON.parse(saved[1]);
    assert.deepEqual(exported.pages.map(item=>item.name),order);
    assert.equal(exported.pages[0].composition.pages[0].text.title.value,savedTitle);
    assert.equal(exported.pages[0].composition.pages[0].text.body.value,'Parágrafo escrito na composição.');
    await editor.locator('[data-delivery-format="png"]').click();
    const png=await downloadFrom(page,editor,'labExportPng','png');
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1920,1080]);
    if(checkVideo){
      await editor.locator('[data-delivery-format="mp4"]').click();
      await editor.locator('#labVideoScope').selectOption('current');
      await editor.locator('#labVideoQuality').selectOption('hd');
      await editor.locator('#labVideoSeconds').fill('2');
      const mp4=await downloadFrom(page,editor,'labExportMp4','mp4');
      assert.equal(mp4.toString('ascii',4,8),'ftyp');
      const video=await report();
      assert.deepEqual([video.width,video.height,video.seconds,video.pages.length],[1280,720,2,1]);
    }
    await editor.locator('#labDeliveryBack').click();
    await lab.getByText('Página 02 / 03',{exact:true}).waitFor();
    assert.deepEqual(await names(),order);
    const draftURL=page.url();
    const exit=page.getByRole('dialog',{name:'Salvar alterações?',exact:true});
    await page.getByRole('link',{name:'Início',exact:true}).click();
    await button(exit,'Continuar editando').click();
    await exit.waitFor({state:'hidden'});
    assert.equal(page.url(),draftURL);
    assert.deepEqual(await names(),order);
    const creations=lab.getByRole('link',{name:'Voltar a Criações',exact:true});
    await creations.click();
    await button(exit,'Salvar e sair').click();
    await page.getByRole('heading',{name:'Montar',exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:/Página avulsa/i}).count(),0);
    await page.goto(draftURL);
    await lab.getByRole('heading',{name:'Validação da mesa',exact:true}).waitFor();
    await button(lab,'Página anterior').click();
    await lab.getByText('Página 01 / 03',{exact:true}).waitFor();
    await enter('Texto');
    await button(editor,'Título').click();
    await button(editor,'Editar título').click();
    await title.fill('Mudança descartada ao sair');
    await creations.click();
    await button(exit,'Sair sem salvar').click();
    await page.getByRole('heading',{name:'Montar',exact:true}).waitFor();
    await page.goto(draftURL);
    await page.reload({waitUntil:'domcontentloaded'});
    await lab.getByRole('heading',{name:'Validação da mesa',exact:true}).waitFor();
    await button(lab,'Página anterior').click();
    await lab.getByText('Página 01 / 03',{exact:true}).waitFor();
    assert.equal(await editor.locator('#labTitleInput').inputValue(),savedTitle);
    console.log('Saída do Montar: continuar preserva a edição, salvar mantém o rascunho e descartar reabre a última versão salva.');
    console.log('Exportação real: PDF de 3 páginas, site HTML em ordem, PNG 1920 × 1080'+(checkVideo?' e MP4 de 2 segundos.':'.'));
    console.log('Montar desktop: barra única, miniaturas reais, reordenação, painéis, zoom e edição preservada.');
  } finally {
    await desktop.context.close();
  }
  const mobile=await start({width:390,height:844});
  try {
    const {page,lab,editor}=mobile;
    const headerFits=await lab.locator('.top-actions').evaluate(actions=>{
      const width=actions.ownerDocument.documentElement.clientWidth;
      const boxes=[...actions.querySelectorAll(':scope>button,:scope>details>summary')].filter(item=>item.getClientRects().length)
        .map(item=>item.getBoundingClientRect());
      return boxes.every((box,index)=>box.left>=0 && box.right<=width &&
        boxes.slice(0,index).every(other=>box.left>=other.right || box.top>=other.bottom || box.bottom<=other.top));
    });
    assert.equal(headerFits,true);
    const outline=lab.getByRole('complementary',{name:'Páginas da criação'});
    assert.equal(await outline.isVisible(),false);
    await button(lab,'Páginas').click();
    assert.equal(await outline.isVisible(),true);
    await outline.locator('button[data-page]').last().click();
    await lab.getByText('Página 02 / 02',{exact:true}).waitFor();
    assert.equal(await outline.isVisible(),false);
    await button(lab,'Inspetor').click();
    assert.equal(await editor.locator('.lm-lab-inspector').isVisible(),false);
    await button(lab,'Aumentar zoom').click();
    await button(lab,'Ajustar à área').click();
    await button(lab,'Inspetor').click();
    await button(editor,'Texto').tap();
    await button(editor,'Editar título').waitFor();
    assert.equal(await editor.locator('#labTitleInput').isVisible(),false);
    assert.equal(await lab.locator('body').evaluate(body=>body.scrollWidth<=innerWidth),true);
    await lab.getByText('Arquivo',{exact:true}).click();
    await button(lab,'Exportar').click();
    await editor.locator('[data-delivery-format="png"]').click();
    const png=await downloadFrom(page,editor,'labExportPng','png');
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    console.log('Montar celular: páginas recolhíveis, zoom, inspetor e download de PNG.');
  } finally {
    await mobile.context.close();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  try { await testMesaWorkbench(browser,'https://labmattar-mesa-previa.vitormoreiran.workers.dev'); }
  finally { await browser.close(); }
}
