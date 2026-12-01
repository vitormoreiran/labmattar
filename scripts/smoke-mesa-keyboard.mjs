import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const preview='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
const frame=(page,title)=>page.frameLocator('iframe[title="'+title+'"]');

async function assertFocus(locator){
  await locator.locator('xpath=self::*[not(@hidden)]').waitFor();
  assert.ok(await locator.evaluate(el=>el.ownerDocument.activeElement===el),'O foco deve voltar ao controle de origem');
}

export async function testMesaKeyboard(browser,base=preview){
  assert.ok(new URL(base).origin===preview||new URL(base).hostname==='127.0.0.1');
  const context=await browser.newContext({viewport:{width:980,height:920},locale:'pt-BR',reducedMotion:'reduce'});
  const page=await context.newPage();
  page.setDefaultTimeout(25000);
  try{
    await page.goto(base+'/mesa-unificada#montar/referencia/aleteia',{waitUntil:'domcontentloaded'});
    const lab=frame(page,'Laboratório de Composição');
    const editor=lab.frameLocator('#engine');
    await lab.getByRole('heading',{name:'Aleteia',exact:true}).waitFor();
    await lab.getByText('Página 01 / 32',{exact:true}).waitFor();
    const next=button(lab,'Próxima página');
    await next.press('Enter');
    await lab.getByText('Página 02 / 32',{exact:true}).waitFor();
    await button(lab,'Página anterior').press('Space');
    await lab.getByText('Página 01 / 32',{exact:true}).waitFor();

    const pages=button(lab,'Páginas');
    const outline=lab.locator('#montar-outline');
    await pages.press('Enter');
    await outline.waitFor();
    const active=outline.locator('[data-page][aria-pressed="true"]');
    await assertFocus(active);
    const section=outline.locator('[data-outline-section]:has([data-page][data-sortable])').first();
    const cards=section.locator('[data-page][data-sortable]');
    await cards.nth(1).waitFor();
    const initial=await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.page));
    await cards.first().press('Alt+ArrowDown');
    const moved=cards.locator('xpath=self::*[@data-page="'+initial[0]+'"]');
    await assertFocus(moved);
    assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.page)),[initial[1],initial[0],...initial.slice(2)]);
    await moved.press('Alt+ArrowUp');
    await cards.first().locator('xpath=self::*[@data-page="'+initial[0]+'"]').waitFor();
    assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.page)),initial);
    await moved.press('Escape');
    await outline.waitFor({state:'hidden'});
    await assertFocus(pages);
    assert.equal(await pages.getAttribute('aria-expanded'),'false');

    const file=lab.locator('.montar-files > summary');
    await file.press('Enter');
    await button(lab,'Abrir projeto').waitFor();
    await page.keyboard.press('Tab');
    await assertFocus(button(lab,'Abrir projeto'));
    await page.keyboard.press('Escape');
    await button(lab,'Abrir projeto').waitFor({state:'hidden'});
    await assertFocus(file);

    const controls=editor.locator('.lm-composition-module-index');
    const textTab=button(controls,'Texto'), imageTab=button(controls,'Imagem'), pageTab=button(controls,'Página');
    const inspectorTrigger=button(lab,'Inspetor');
    if(await inspectorTrigger.getAttribute('aria-pressed')==='false')await inspectorTrigger.press('Enter');
    await textTab.press('ArrowRight');
    await assertFocus(imageTab);
    assert.equal(await imageTab.getAttribute('aria-pressed'),'true');
    await page.keyboard.press('End');
    await assertFocus(pageTab);
    await page.keyboard.press('Home');
    await assertFocus(textTab);
    await editor.locator('#labTitleInput').press('Escape');
    await editor.locator('.lm-lab-inspector').waitFor({state:'hidden'});
    await assertFocus(inspectorTrigger);
    await inspectorTrigger.press('Enter');
    await assertFocus(textTab);
    console.log('Montar e Compor: seleção, reordenação e foco verificados por teclado em Páginas, Arquivo e Inspetor.');

    await page.getByRole('link',{name:'Início',exact:true}).press('Enter');
    const editWork=page.getByRole('link',{name:'Editar ficha da Aleteia',exact:true});
    await editWork.press('Enter');
    const portfolio=frame(page,'Editor do Portfólio');
    await portfolio.getByRole('heading',{name:'ALETEIA',exact:true}).waitFor();
    const edit=button(portfolio,'Informações e capa');
    await edit.press('Enter');
    await portfolio.locator('#projectDialog').waitFor();
    await portfolio.locator('#projectName').press('Escape');
    await portfolio.locator('#projectDialog').waitFor({state:'hidden'});
    await assertFocus(edit);

    await page.getByRole('link',{name:'Site',exact:true}).press('Enter');
    await page.getByRole('link',{name:'Editar capítulo Como trabalhamos',exact:true}).press('Enter');
    const chapter=frame(page,'Editor de Como trabalhamos');
    await chapter.locator('#frame-status').waitFor({state:'hidden'});
    const editSection=button(chapter,'Editar seção');
    await editSection.press('Enter');
    const title=chapter.locator('#title');
    await assertFocus(title);
    await title.press('Escape');
    await chapter.locator('#editor').waitFor({state:'hidden'});
    await assertFocus(editSection);
    console.log('Portfólio e Site: fechar a ficha da Aleteia e o editor de seção devolveu o foco aos respectivos botões.');
  }finally{await context.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {firefox}=await import('playwright');
  const browser=await firefox.launch();
  try{await testMesaKeyboard(browser);}
  finally{await browser.close();}
}
