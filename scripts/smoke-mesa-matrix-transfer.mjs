import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

export async function testMesaMatrixTransfer(browser,base){
  const origin=new URL(base).origin;
  assert.ok(['labmattar-mesa-previa.vitormoreiran.workers.dev','127.0.0.1'].includes(new URL(base).hostname));
  const options={locale:'pt-BR',reducedMotion:'reduce',ignoreHTTPSErrors:new URL(base).hostname==='127.0.0.1'};
  const author=await browser.newContext({...options,viewport:{width:1440,height:960}});
  const page=await author.newPage();
  const button=(area,name)=>area.getByRole('button',{name,exact:true});
  const link=(area,name)=>area.getByRole('link',{name,exact:true});
  const lab=page.frameLocator('iframe[title="Laboratório de Composição"]');
  const matrix=page.frameLocator('iframe[title="Matriz Vetorial"]');
  const editor=lab.frameLocator('#engine');
  const projectTitle='Aleteia · Animação da Matriz';
  page.setDefaultTimeout(45000);
  let token;
  try{
    await page.goto(base+'/mesa-unificada#inicio',{waitUntil:'domcontentloaded'});
    await link(page,'Editar ficha da Aleteia').click();
    const portfolio=page.frameLocator('iframe[title="Editor do Portfólio"]');
    await button(portfolio,'Usar vídeo no Montar').click();
    const creation=portfolio.getByRole('dialog',{name:'Criar a partir da obra',exact:true});
    await creation.getByLabel('Nome da criação',{exact:true}).fill(projectTitle);
    await creation.getByRole('checkbox',{name:/Vídeo MP4/}).uncheck();
    await button(creation,'Criar em Montar').click();
    await lab.getByRole('heading',{name:projectTitle,exact:true}).waitFor();
    await page.waitForURL(/#montar\/rascunho\/project-/);
    const draftHash=new URL(page.url()).hash;
    await link(page,'Montar').click();
    await page.getByRole('link',{name:/Matriz Vetorial/}).click();
    await matrix.locator('.lm-root:not(.lm-startup)[aria-busy=false]').waitFor();
    // Keep the genuine M-to-vessel transition and shorten the sequence for the browser test.
    await matrix.locator('.lm-root').evaluate(el=>{
      const storage=el.ownerDocument.defaultView.localStorage,key='matriz-vetorial-sequencia-1-8-stop-v13';
      const project=JSON.parse(storage.getItem(key));
      Object.assign(project,{assets:project.assets.slice(0,2),durations:[1.2],easings:project.easings.slice(0,1),customCurves:project.customCurves.slice(0,1)});
      storage.setItem(key,JSON.stringify(project));
    });
    await page.reload({waitUntil:'domcontentloaded'});
    await matrix.locator('.lm-root:not(.lm-startup)[aria-busy=false]').waitFor();
    assert.deepEqual(await matrix.locator('.lm-state-name').allTextContents(),['M','Vaso 01']);
    await button(matrix,'Exportar ↗').click();
    const uploading=page.waitForResponse(res=>new URL(res.url()).pathname==='/mesa-api/acervo/upload'&&res.request().method()==='POST',{timeout:120000});
    await button(matrix,'Usar animação no Montar').click();
    const uploaded=await uploading;
    assert.ok(uploaded.ok(),await uploaded.text());
    const {key}=await uploaded.json();
    assert.match(key,/^acervo\/[a-f0-9]{64}\.mp4$/);
    await page.waitForURL(url=>url.hash==='#montar');
    await page.getByText(/Animação da Matriz pronta/).waitFor();
    await page.locator('#mesa-montar a[href="'+draftHash+'"]').click();
    await lab.getByRole('heading',{name:projectTitle,exact:true}).waitFor();
    await button(lab,'Próxima página').click();
    await lab.locator('.montar-more summary').click();
    await button(lab,'Inserir animação da Matriz').click();
    const clip=editor.locator('#labPageVideos video[aria-label="Animação da Matriz"]');
    await clip.waitFor();
    assert.equal(await clip.getAttribute('src'),'/mesa-media/'+key);
    await lab.locator('.montar-files summary').click();
    await lab.locator('#montar-save-changes').click();
    await lab.locator('#saveState').filter({hasText:'Rascunho salvo neste navegador'}).waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await clip.waitFor({timeout:60000});
    assert.equal(await clip.getAttribute('src'),'/mesa-media/'+key);
    await button(lab,'Revisão').click();
    const review=lab.getByRole('dialog',{name:'Links de revisão',exact:true});
    await button(review,'Conferir como convidado').click();
    const preview=lab.frameLocator('iframe[title="Prévia como convidado"]');
    await preview.locator('video[aria-label="Animação da Matriz"]').waitFor({state:'attached',timeout:90000});
    await button(review,'Criar link desta versão').click();
    const open=link(review,'Abrir');
    await open.waitFor({timeout:120000});
    token=(await open.getAttribute('href')).split('/').at(-1);
    await button(review,'Gerar convite').click();
    await review.getByText('Convite criado para esta versão.',{exact:true}).waitFor();
    const invite=await review.locator('.montar-review-invite code').textContent();
    assert.match(invite,/^MESA-[A-F0-9-]{36}$/);

    for(const [device,viewport,mobile] of [['desktop',{width:1440,height:960},false],['celular',{width:390,height:844},true]]){
      const context=await browser.newContext({...options,viewport,isMobile:mobile,hasTouch:mobile});
      try{
        const guest=await context.newPage();
        await guest.addInitScript(()=>sessionStorage.setItem('mattar-navigation-guide-seen','1'));
        await guest.goto(base+'/capitulo-4',{waitUntil:'domcontentloaded'});
        const form=guest.locator('.client-access-form[data-mesa-invite-ready="true"]');
        await form.locator('#presentation-code').fill(invite);
        await form.locator('button[type=submit]').click();
        await guest.locator('html.guest-reader').waitFor({state:'attached'});
        await button(guest,'Próxima página').click();
        const player=guest.getByLabel('Animação da Matriz',{exact:true});
        await player.waitFor();
        assert.match(await player.getAttribute('src'),/^blob:/);
        const play=button(guest,'Reproduzir vídeo');
        if(mobile)await play.tap();else await play.click();
        await guest.waitForFunction(()=>document.querySelector('video[aria-label="Animação da Matriz"]')?.currentTime>.1);
        assert.ok(await player.evaluate(video=>video.duration>1&&video.duration<2));
        console.log('Aleteia · '+device+' · animação da Matriz reproduzida pelo convite.');
      }finally{await context.close();}
    }
  }finally{
    if(token&&new URL(page.url()).origin===origin){
      await page.evaluate(value=>fetch('/mesa-api/reviews/'+value,{method:'DELETE'}),token).catch(()=>{});
    }
    await author.close();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  try{await testMesaMatrixTransfer(browser,process.env.MESA_PREVIEW_URL||'https://labmattar-mesa-previa.vitormoreiran.workers.dev');}
  finally{await browser.close();}
}
