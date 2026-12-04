import {enterTestWorkspace} from './mesa-test-workspace.mjs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

export async function testMesaVideo(browser,base){
  const target=new URL(base);
  assert.ok(['labmattar-mesa-previa.vitormoreiran.workers.dev','127.0.0.1'].includes(target.hostname));
  const opts={locale:'pt-BR',reducedMotion:'reduce',ignoreHTTPSErrors:target.hostname==='127.0.0.1'};
  const author=await browser.newContext({...opts,viewport:{width:1440,height:960}});
  const page=await author.newPage();
  const button=(scope,name)=>scope.getByRole('button',{name,exact:typeof name==='string'});
  const status=(scope,text)=>scope.getByText(text,{exact:typeof text==='string'});
  page.setDefaultTimeout(45000);
  let token,invite;
  try{
    await enterTestWorkspace(page,base);
    await page.goto(base+'/mesa-unificada#inicio',{waitUntil:'domcontentloaded'});
    await page.getByRole('link',{name:'Editar ficha da Aleteia',exact:true}).click();
    const portfolio=page.frameLocator('iframe[title="Editor do Portfólio"]');
    await portfolio.getByRole('heading',{name:'ALETEIA',exact:true}).waitFor();
    const use=button(portfolio,'Usar vídeo no Montar');
    await use.click();
    const creation=portfolio.getByRole('dialog',{name:'Criar a partir da obra',exact:true});
    const choice=creation.getByRole('checkbox',{name:/Vídeo MP4/});
    assert.equal(await choice.isChecked(),true);
    await choice.uncheck();
    await choice.check();
    const title='Aleteia · Teste do MP4';
    await creation.getByLabel('Nome da criação',{exact:true}).fill(title);
    await button(creation,'Criar em Montar').click();
    const lab=page.frameLocator('iframe[title="Laboratório de Composição"]');
    await lab.getByRole('heading',{name:title,exact:true}).waitFor();
    await status(lab,'Página 01 / 06').waitFor();
    await page.waitForURL(/#montar\/rascunho\/project-/);
    const draftHash=new URL(page.url()).hash;
    await page.getByRole('link',{name:'Início',exact:true}).click();
    await page.waitForURL(/#inicio$/);
    await page.reload({waitUntil:'domcontentloaded'});
    const resume=page.getByRole('link',{name:'Retomar apresentação',exact:true});
    await resume.waitFor();
    assert.equal(await resume.getAttribute('href'),draftHash);
    await resume.click();
    await lab.getByRole('heading',{name:title,exact:true}).waitFor();
    await status(lab,'Página 01 / 06').waitFor();
    console.log('Aleteia: o mesmo rascunho foi retomado pelo Início após recarregar a Mesa.');
    for(let n=0;n<5;n++)await button(lab,'Próxima página').click();
    await status(lab,'Página 06 / 06').waitFor();
    const editor=lab.frameLocator('#engine');
    const source=editor.locator('#labPageVideos video');
    await source.waitFor();
    const url=await source.getAttribute('src');
    assert.match(url,/^\/mesa-video\/aleteia\/site\/[a-f0-9]{24}\.mp4$/);
    await page.waitForFunction(()=>{
      const doc=document.querySelector('iframe[title="Laboratório de Composição"]')?.contentDocument;
      const video=doc?.querySelector('#engine')?.contentDocument?.querySelector('#labPageVideos video');
      return video?.videoWidth>0&&video.currentTime>0.05;
    });
    console.log('MP4 original selecionado na ficha e tocando no Montar.');
    await button(lab,'Revisão').click();
    const review=lab.getByRole('dialog',{name:'Links de revisão',exact:true});
    await button(review,'Conferir como convidado').click();
    const preview=lab.frameLocator('iframe[title="Prévia como convidado"]');
    await preview.locator('html.guest-reader').waitFor({state:'attached',timeout:90000});
    assert.equal(await preview.locator('.export-page').count(),6);
    assert.equal(await preview.locator('video[controls]').getAttribute('src'),url);
    await button(review,'Criar link desta versão').click();
    const link=review.getByRole('link',{name:'Abrir',exact:true});
    await link.waitFor({timeout:70000});
    token=(await link.getAttribute('href')).split('/').at(-1);
    await button(review,'Gerar convite').click();
    await status(review,'Convite criado para esta versão.').waitFor();
    invite=await review.locator('.montar-review-invite code').textContent();
    assert.match(invite,/^MESA-[A-F0-9-]{36}$/);

    for(const [device,viewport,mobile] of [['desktop',{width:1440,height:960},false],['celular',{width:390,height:844},true]]){
      const context=await browser.newContext({...opts,viewport,isMobile:mobile,hasTouch:mobile});
      try{
        const guest=await context.newPage();
        guest.setDefaultTimeout(35000);
        await guest.addInitScript(()=>{try{sessionStorage.setItem('mattar-navigation-guide-seen','1');}catch{}});
        await guest.goto(base+'/capitulo-4',{waitUntil:'domcontentloaded'});
        const form=guest.locator('.client-access-form[data-mesa-invite-ready="true"]');
        const code=form.locator('#presentation-code'),enter=form.locator('button[type=submit]');
        await form.waitFor();
        const guide=button(guest,/ENTENDI/);
        if(await guide.isVisible())await guide.click();
        await code.fill('CODIGO-INVALIDO');
        const rejected=guest.waitForResponse(response=>new URL(response.url()).pathname==='/mesa-api/invitations/open');
        await enter.click();
        const failure=await rejected;
        assert.equal(failure.status(),404);
        await form.locator('#presentation-access-feedback.is-error').waitFor();
        await code.fill(invite);
        const payload=guest.waitForResponse(response=>new URL(response.url()).pathname.startsWith('/convite/')&&response.status()===200);
        await enter.click();
        const delivered=await payload;
        assert.ok(delivered.headers()['content-security-policy'].includes(target.origin+'/mesa-video/'));
        await guest.locator('html.guest-reader').waitFor({state:'attached'});
        const uninvited=await browser.newContext(opts);
        try{assert.equal((await uninvited.request.get(delivered.url())).status(),404);}
        finally{await uninvited.close();}
        await button(guest,'Páginas').click();
        await button(guest,/06 Vídeo da obra/).click();
        await status(guest,'6 / 6').waitFor();
        const player=guest.locator('video[controls][playsinline]');
        assert.equal(await player.getAttribute('src'),url);
        assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await guest.waitForFunction(()=>document.querySelector('video[controls]')?.videoWidth>0);
        const box=await player.boundingBox();
        assert.ok(box?.width>100&&box.height>70);
        const play=button(guest,'Reproduzir vídeo');
        if(mobile)await play.tap();
        else await play.click();
        await guest.waitForFunction(()=>document.querySelector('video[controls]')?.currentTime>0.1);
        const duration=await player.evaluate(video=>video.duration);
        assert.ok(duration>50&&duration<65);
        await player.evaluate(video=>{video.currentTime=12;});
        await guest.waitForFunction(()=>{
          const video=document.querySelector('video[controls]');
          return !video.seeking&&video.readyState>=2&&video.currentTime>=12;
        });
        await button(guest,'Página anterior').click();
        await status(guest,'5 / 6').waitFor();
        assert.equal(await player.evaluate(video=>video.paused),true);
        console.log(device+': convite abriu, controles tocaram o MP4 original, busca em 12 s e pausa ao sair da página.');
      }finally{await context.close();}
    }
  }finally{
    if(token&&new URL(page.url()).origin===target.origin){
      await page.evaluate(value=>fetch('/mesa-api/reviews/'+value,{method:'DELETE'}),token).catch(()=>{});
    }
    await author.close();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  try{await testMesaVideo(browser,process.env.MESA_PREVIEW_URL||'https://labmattar-mesa-previa.vitormoreiran.workers.dev');}
  finally{await browser.close();}
}
