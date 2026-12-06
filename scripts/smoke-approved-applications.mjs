import {chromium} from 'playwright';import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';
const origin=process.env.IDENTITY_URL||'http://127.0.0.1:8765';const browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await mkdir('approved-proof',{recursive:true});
try{
 await page.goto(origin+'/compor.html?studio=1',{waitUntil:'networkidle'});await page.waitForFunction(()=>Boolean(window.LabPages&&window.LabRenderer));
 const proof=[];for(const format of ['horizontal','vertical','quadrado','editorial']){
  await page.evaluate(format=>{const b=window.LabProductionBridge,s=b.snapshot().state,signature={preset:'none',scale:100,slots:Object.fromEntries(['tl','tr','bl','br'].map(c=>[c,{kind:'none',text:'',symbol:'M.svg'}]))};window.LabPages.setSignature(signature);b.restore({...s,format,title:'UMA VIDA\nEM COMUM',titleFonts:[null,'perpetua'],type:'univers',textWidth:100,titleScale:70,bodyMode:'oculto',mContent:'solid',mPresentation:'elemento',background:'color',mScale:45,mPositionY:80,mCaption:'LEGENDA DO ELEMENTO',signature});},format);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const result=await page.evaluate(async()=>{const scene=await window.LabRenderer.capture({edge:1920,ask:false}),b=document.querySelector('#labArtboard').getBoundingClientRect(),m=document.querySelector('#labMask').getBoundingClientRect(),c=document.querySelector('#labMCaptionPreview').getBoundingClientRect();return {state:window.LabProductionBridge.snapshot().state,tracking:[...document.querySelectorAll('#labRenderedTitle .lm-lab-title-word')].map(n=>{const c=getComputedStyle(n);return {font:n.dataset.font,spacing:parseFloat(c.letterSpacing)||0,size:parseFloat(c.fontSize)};}),words:scene.items.filter(x=>x.kind==='text').map(x=>({text:x.text,family:x.family,layer:x.layer})),geometry:{left:c.left-m.left,below:c.top-m.bottom,inside:c.bottom<=b.bottom+1,center:Math.abs(m.left+m.width/2-b.left-b.width/2)}};});
  assert.equal(result.state.mPositionY,80);for(const w of result.tracking)assert.ok(Math.abs(w.spacing-(w.font==='perpetua'?0:-.025*w.size))<.1);assert.ok(result.words.some(w=>w.text==='VIDA'&&w.family==='PerpetuaMattar'));assert.ok(result.words.some(w=>w.text==='UMA'&&w.family==='UniversMattar'));assert.ok(result.words.some(w=>w.layer==='element-caption'));assert.ok(Math.abs(result.geometry.left)<2&&result.geometry.below>0&&result.geometry.inside&&result.geometry.center<2);proof.push({format,...result.geometry});
 }
 await page.locator('button[data-workspace-view="pages"]').click();await page.locator('#labPageAdd').click();await page.waitForFunction(()=>window.LabPages.create().pages.length===2);assert.deepEqual(await page.evaluate(()=>window.LabProductionBridge.snapshot().state.titleFonts),[]);
 await page.evaluate(()=>{const s=window.LabSignatureBridge.get();s.preset='symbol';s.slots.tr={kind:'symbol',text:'',symbol:'vaso_09.svg'};window.LabSignatureBridge.update(s);});
 const project=await page.evaluate(()=>window.LabPages.create());assert.ok(project.signature);assert.ok(project.pages.every(p=>JSON.stringify(p.composition.pages[0].text.detail.signature)===JSON.stringify(project.signature)));await page.evaluate(doc=>window.LabPages.load(doc),project);assert.deepEqual(await page.evaluate(()=>window.LabPages.create()),project);
 await page.screenshot({path:'approved-proof/laboratorio.png'});
 // Current gallery: reduced motion disables automatic playback; the frame
 // itself is the accessible play/pause control, with no overlay buttons.
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto(origin+'/motion.html',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>document.querySelectorAll('.motion-ink-canvas').length===8&&document.querySelectorAll('.motion-click-player').length===8);
 assert.equal(await page.locator('.motion-card .motion-ink-toggle').count(),0);
 assert.ok(await page.locator('.motion-card video').evaluateAll(videos=>videos.length===8&&videos.every(v=>v.paused&&!v.autoplay&&v.muted&&v.loop)));
 const frame=page.locator('.motion-click-player').first();
 await frame.scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>{const v=document.querySelector('.motion-card video'),c=v?.parentElement.querySelector('.motion-ink-canvas');return v?.readyState>=2&&c?.width===v.videoWidth&&c?.height===v.videoHeight;});
 assert.equal(await frame.locator('video').evaluate(v=>v.paused),true);
 await frame.click();
 await page.waitForFunction(()=>{const v=document.querySelector('.motion-card video');return !v.paused&&v.currentTime>.2;});
 await frame.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.motion-card video').paused);
 await page.evaluate(()=>window.scrollTo(0,0));
 await frame.scrollIntoViewIfNeeded();
 assert.equal(await frame.locator('video').evaluate(v=>v.paused),true,'Manual pause survives scrolling');
 const alpha=await page.locator('.motion-ink-canvas').first().evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3]);assert.equal(alpha,0);await page.screenshot({path:'approved-proof/motion.png'});assert.deepEqual(errors,[]);await writeFile('approved-proof/report.json',JSON.stringify({passed:true,formats:proof,signatureScope:'document',motionCornerAlpha:alpha,errors},null,2));console.log('Aplicações validadas: quatro formatos, fontes, legenda, assinatura global, novo projeto e motion sem papel.');
}finally{await browser.close();}
