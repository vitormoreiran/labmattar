import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const url=process.env.REDES_URL||'http://127.0.0.1:8765/redes.html';
await mkdir('redes-proof',{recursive:true});
const browser=await chromium.launch({headless:true});
const report={url,viewports:[],errors:[]};
try{
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport,reducedMotion:'reduce'});
    page.on('pageerror',e=>report.errors.push(e.message));
    const response=await page.goto(url,{waitUntil:'networkidle',timeout:60000});
    assert.equal(response.status(),200);
    await page.waitForFunction(()=>document.body.dataset.lmTypographyReady==='true',{timeout:15000});
    assert.equal(await page.locator('.lm-site-nav a[data-area="redes"][aria-current="page"]').count(),1);
    assert.equal(await page.locator('main>section').count(),5,'Cover and four application-led sections');
    assert.equal(await page.locator('.profile-preview').count(),2,'Two chronological snapshots of one archive');
    assert.equal(await page.locator('[data-profile-state="anterior"] .profile-posts > figure').count(),9);
    assert.equal(await page.locator('[data-profile-state="atual"] .profile-posts > figure').count(),9);
    assert.equal(await page.locator('.profile-posts figcaption').count(),0,'No labels over photographs');
    assert.equal(await page.locator('[data-profile-state="anterior"] .profile-highlight').count(),2);
    assert.equal(await page.locator('[data-profile-state="atual"] .profile-highlight').count(),3);
    assert.equal(await page.locator('[data-profile-state="anterior"] .profile-editorial').count(),2);
    assert.equal(await page.locator('[data-profile-state="atual"] .profile-editorial').count(),3);
    assert.ok(await page.locator('.profile-reel').count()>=2,'Reel cover studies coexist with other formats');
    assert.equal(await page.locator('.edition-rows > figure').count(),3,'Three intervention decisions');
    assert.equal(await page.locator('.rs-carousel > figure').count(),3,'Three full carousel pages');
    assert.equal(await page.locator('.rs-vertical-grid > figure').count(),2,'Two vertical applications');
    assert.equal(await page.locator('.motion-examples video').count(),2,'Two official motion examples');
    assert.equal(await page.locator('main a[href="/motion.html"]').count(),1);
    const motionSources=await page.locator('.motion-examples video source').evaluateAll(items=>items.map(x=>x.getAttribute('src')));
    assert.deepEqual(motionSources,['/motion/videos/m-form.mp4','/motion/videos/perfil-corte.mp4']);
    assert.equal(await page.locator('.rs-surface').count(),8,'Eight designed surfaces');
    assert.ok(await page.locator('.rs-carousel .rs-surface').evaluateAll(els=>els.every(el=>Math.abs(el.getBoundingClientRect().width/el.getBoundingClientRect().height-.8)<.02)));
    assert.ok(await page.locator('.rs-vertical-grid .rs-surface').evaluateAll(els=>els.every(el=>Math.abs(el.getBoundingClientRect().width/el.getBoundingClientRect().height-9/16)<.02)));
    const comparison=await page.locator('[data-social-slot="P01"]').evaluateAll(els=>els.map(el=>el.getAttribute('src')));
    assert.equal(comparison.length,2);assert.equal(new Set(comparison).size,1);
    assert.equal(await page.locator('main .eyebrow,.timeline,.rationale-grid,.principles').count(),0);
    assert.equal(await page.locator('footer.rs-footer').count(),1);
    assert.equal(await page.locator('#lmSeasonPlanner').count(),0);
    const body=(await page.locator('main').textContent()).toLocaleLowerCase('pt-BR');
    assert.ok(body.includes('cada corpo abre um mundo'));
    assert.ok(body.includes('poiesis')&&body.includes('aleteia'));
    assert.ok(!body.includes('fome come'));
    // Decode offscreen thumbnails too before auditing the complete image archive.
    await page.locator('img').evaluateAll(async images=>{
      await Promise.all(images.map(async image=>{
        image.loading='eager';
        try{await image.decode();}catch{throw Error('Imagem indisponível: '+image.getAttribute('src'));}
      }));
    });
    const media=await page.locator('img').evaluateAll(list=>list.map(i=>({src:i.getAttribute('src'),loaded:i.complete&&i.naturalWidth>0})));
    assert.ok(media.every(x=>x.loaded),'All project photographs loaded');
    const snapshots=await page.locator('[data-profile-state]').evaluateAll(profiles=>profiles.map(p=>Array.from(p.querySelectorAll('[data-profile-post]'),tile=>({id:tile.dataset.profilePost,markup:tile.innerHTML}))));
    assert.ok(snapshots.every(posts=>new Set(posts.map(p=>p.id)).size===9),'Distinct posts in each snapshot');
    assert.deepEqual(snapshots[1].slice(4),snapshots[0].slice(0,5),'Four incoming posts shift the existing archive without rewriting the older pieces');
    assert.ok(snapshots[1].slice(0,4).every(p=>p.id.startsWith('a-')));
    assert.ok(snapshots[0].slice(0,4).every(p=>p.id.startsWith('p-')));
    assert.ok(snapshots[0].slice(5).every(p=>p.id.startsWith('c-')));
    assert.equal(await page.locator('.graphic-only .type-mark').first().getAttribute('data-lm-text-role'),'title');
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
    assert.equal(overflow,false,'No horizontal overflow');
    await page.screenshot({path:'redes-proof/redes-'+viewport.width+'.png',fullPage:true,animations:'disabled'});
    report.viewports.push({viewport,photos:media.length,overflow});
    await page.close();
  }
  assert.equal(report.errors.length,0,'No page errors');
}finally{
  await writeFile('redes-proof/report.json',JSON.stringify(report,null,2));
  await browser.close();
}
console.log(JSON.stringify(report,null,2));
