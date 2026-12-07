import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('../design/identity-system.json',import.meta.url),'utf8'));
const workspace=manifest.sections.find(section=>section.id==='laboratory').workspacePreview;
const base='https://labmattar-identidade-previa.vitormoreiran.workers.dev';
const browser=await chromium.launch();
const page=await browser.newPage();
let ready=false;
// The editor loads media and background assets after the DOM is ready.
// networkidle can remain pending indefinitely despite a fully usable page.
// Verify actual page anchors and the matrix readiness state instead.
try {
 for(let attempt=0;attempt<18;attempt++){
  const stamp=Date.now();
  const manual=await page.goto(base+'/manual?publication='+stamp,{waitUntil:'domcontentloaded',timeout:30000});
  const manualVersion=await page.evaluate(()=>({
    current:!!document.querySelector('#uso.lm-identity-application .lm-geometry-proof[data-mode="expanded"] svg'),
    legacy:!!document.querySelector('.motion-symbol-preview[data-motion-version="20261104-groups"]'),
    redundantSections:!!document.querySelector('#transformacao,#ferramenta,#regras')
  }));
  const correct=manual.status()===200&&manualVersion.current&&!manualVersion.legacy&&!manualVersion.redundantSections;
  const composition=await page.goto(base+'/composicao.html?publication='+stamp,{waitUntil:'domcontentloaded',timeout:30000});
  const constructionReady=composition.status()===200&&
    await page.locator('#construcao').count()===1&&
    await page.locator('#laboratorio').count()===0&&
    await page.locator('main a[href="/laboratorio.html"]').count()===1;
  const laboratory=await page.goto(base+'/laboratorio.html?publication='+stamp,{waitUntil:'domcontentloaded',timeout:30000});
  const toolLinks=await page.locator('main a.lm-lab-tool-action').evaluateAll(links=>links.map(link=>link.getAttribute('href')));
  const tools={expected:[workspace],actual:toolLinks,ready:toolLinks.length===1&&toolLinks[0]===workspace};
  const labReady=laboratory.status()===200&&tools.ready&&
    await page.locator('main a[href="/motion/matriz/index.html"], main a[href="/montar.html"]').count()===0&&
    await page.locator('#labArtboard').count()===0;
  const compositionTool=await page.goto(base+'/compor.html?publication='+stamp,{waitUntil:'domcontentloaded',timeout:30000});
  const compositionReady=compositionTool.status()===200&&
    await page.locator('#laboratorio #labArtboard').count()===1&&
    await page.locator('#labStudioToggle').count()===1;
  const editor=await page.goto(base+'/editor?publication='+stamp,{waitUntil:'domcontentloaded',timeout:30000});
  if(correct&&constructionReady&&labReady&&compositionReady&&editor.status()===200){
   await page.waitForSelector('.lm-root[aria-busy="false"]',{timeout:60000});
   ready=true;console.log('Published Laboratory points to Mesa Unificada; isolated Compor and the preserved contour editor are ready.');break;
  }
  console.log('Published assets not yet consistent:',JSON.stringify({manual:correct,manualVersion,construction:constructionReady,laboratory:labReady,composition:compositionReady,editor:editor.status(),tools}));
  await page.waitForTimeout(5000);
 }
 if(!ready)throw new Error('Published manual and editor did not become consistent');
} finally {await browser.close();}
