import {enterTestWorkspace} from './mesa-test-workspace.mjs';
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
    await enterTestWorkspace(page,base);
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
    await page.getByText('Ferramentas auxiliares',{exact:true}).click();
    await page.getByRole('link',{name:/Matriz Vetorial/}).click();
    await matrix.locator('.lm-root:not(.lm-startup)[aria-busy=false]').waitFor();
    // Use the official M and one vessel for a short round-trip transition.
    await matrix.locator('.lm-root').evaluate(el=>{
      const storage=el.ownerDocument.defaultView.localStorage,key='matriz-vetorial-sequencia-1-8-stop-v13';
      const project=JSON.parse(storage.getItem(key));
      Object.assign(project,{
        assets:[project.assets[0],project.assets[1],project.assets[0]],durations:[2.4,2.4],
        easings:['smooth','smooth'],customCurves:project.customCurves.slice(0,2),
        exportColor:'#f7f6f2',exportBackground:'#181818'
      });
      storage.setItem(key,JSON.stringify(project));
    });
    await page.reload({waitUntil:'domcontentloaded'});
    await matrix.locator('.lm-root:not(.lm-startup)[aria-busy=false]').waitFor();
    assert.deepEqual(await matrix.locator('.lm-state-name').allTextContents(),['M','Vaso 01','M']);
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
    await button(lab,'Inserir página de animação da Matriz').click();
    const matrixOptions=lab.getByRole('dialog',{name:'Inserir animação da Matriz',exact:true});
    await matrixOptions.getByLabel('Mesclagem').selectOption('multiply');
    await matrixOptions.getByLabel('Automática ao chegar à página').uncheck();
    await matrixOptions.getByLabel('Repetir em loop').check();
    await button(matrixOptions,'Inserir página').click();
    const clip=editor.locator('#labPageVideos video[aria-label="Animação da Matriz"]');
    await clip.waitFor();
    await editor.locator('#labArtboard[data-matrix-transition]').waitFor();
    await lab.getByText('Página 03 / 06',{exact:true}).waitFor();
    assert.equal(await editor.locator('#labRenderedTitle').textContent(),'');
    assert.equal(await clip.getAttribute('src'),'/mesa-media/'+key);
    await button(lab,'Página anterior').click();
    assert.match(await editor.locator('#labRenderedTitle').textContent(),/experiência/i);
    await clip.waitFor({state:'detached'});
    await button(lab,'Próxima página').click();
    await clip.waitFor();
    await lab.locator('.montar-files summary').click();
    await lab.locator('#montar-save-changes').click();
    await lab.locator('#saveState').filter({hasText:'Salvo no espaço compartilhado'}).waitFor();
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
        const intro=guest.locator('.export-page').nth(1);
        assert.equal(await intro.locator('video[aria-label="Animação da Matriz"]').count(),0);
        await button(guest,'Próxima página').click();
        const player=guest.locator('video[aria-label="Animação da Matriz"]');
        await player.waitFor();
        assert.match(await player.getAttribute('src'),/^blob:/);
        assert.equal(await player.getAttribute('controls'),null);
        assert.equal(await player.evaluate(video=>getComputedStyle(video).mixBlendMode),'multiply');
        assert.ok(await player.evaluate(video=>video.paused&&video.loop));
        const layout=await player.evaluate(video=>{
          const box=video.closest('.page-art').getBoundingClientRect(), media=video.getBoundingClientRect();
          return {full:Math.abs(box.width-media.width)<2&&Math.abs(box.height-media.height)<2,ratio:media.width/media.height};
        });
        assert.ok(layout.full&&Math.abs(layout.ratio-16/9)<.02,JSON.stringify(layout));
        const play=button(guest,'Reproduzir animação');
        if(mobile)await play.tap();else await play.click();
        await guest.waitForFunction(()=>document.querySelector('video[aria-label="Animação da Matriz"]')?.currentTime>.1);
        assert.ok(await player.evaluate(video=>video.videoWidth===1920&&video.videoHeight===1080&&video.duration>4.6&&video.duration<5));
        await button(guest,'Página anterior').click();
        assert.equal(await player.evaluate(video=>video.paused),true);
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
