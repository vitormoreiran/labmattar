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
    const sections=await page.locator('main > section').evaluateAll(nodes=>nodes.map(n=>n.id));
    assert.deepEqual(sections,['abertura','aplicacoes','carrossel','formatos','reels','caso'],'Applications lead to one profile');
    assert.equal(await page.locator('.profile-preview').count(),1,'One continuous profile archive');
    assert.equal(await page.locator('.profile-posts > figure').count(),12);
    assert.equal(await page.locator('.profile-highlight').count(),3);
    assert.equal(await page.locator('.edition-rows > figure').count(),3);
    assert.equal(await page.locator('.rs-mask-studies > figure').count(),3);
    assert.equal(await page.locator('.rs-carousel > figure').count(),5);
    assert.equal(await page.locator('#formatos .rs-vertical-grid > figure').count(),3);
    assert.equal(await page.locator('.rs-reel-grid > figure').count(),3);
    assert.equal(await page.locator('.rs-reel-motion video source').getAttribute('src'),'/motion/videos/m-form.mp4');
    assert.equal(await page.locator('main a[href="/motion.html"]').count(),1);
    assert.equal(await page.locator('main > section:not(#caso) .rs-surface').count(),17,'Seventeen actual application surfaces');
    assert.ok(await page.locator('#aplicacoes .rs-surface,#carrossel .rs-surface').evaluateAll(els=>els.every(el=>Math.abs(el.getBoundingClientRect().width/el.getBoundingClientRect().height-.8)<.02)));
    assert.ok(await page.locator('#formatos .rs-surface,#reels .rs-surface').evaluateAll(els=>els.every(el=>Math.abs(el.getBoundingClientRect().width/el.getBoundingClientRect().height-9/16)<.02)));
    const comparisons=await page.locator('img[data-social-slot="P01"],img[data-social-slot="P02"]').evaluateAll(els=>els.map(e=>({id:e.dataset.socialSlot,src:e.getAttribute('src'),focus:e.style.objectPosition})));
    for(const id of ['P01','P02'])assert.equal(new Set(comparisons.filter(x=>x.id===id).map(x=>x.src+' '+x.focus)).size,1,'Comparative source and focus remain shared');
    const mediaSlots=await page.locator('[data-social-slot]').evaluateAll(els=>[...new Set(els.map(e=>e.dataset.socialSlot))]);
    assert.equal(mediaSlots.length,16,'All curatorial fields are present');
    assert.equal(await page.locator('.profile-posts .rs-mask-element').count(),1,'Feed reuses an actual composition study');
    assert.equal(await page.locator('main .eyebrow,.timeline,.rationale-grid,.principles').count(),0);
    assert.equal(await page.locator('body > footer.lm-manual-footer').count(),1);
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
    const posts=await page.locator('.profile-posts > figure').evaluateAll(els=>els.map(e=>e.dataset.profilePost));
    assert.equal(new Set(posts).size,12);
    assert.ok(posts.slice(0,3).every(id=>id.startsWith('a-')));
    assert.ok(posts.slice(3,6).every(id=>id.startsWith('p-')));
    assert.ok(posts.slice(6).every(id=>id.startsWith('c-')));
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
