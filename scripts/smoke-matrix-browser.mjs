import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
await mkdir('symbols-proof',{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
const mesa=Boolean(process.env.MESA_URL);
const matrix=mesa?page.frameLocator('iframe[title="Matriz Vetorial"]'):page;
const states=matrix.getByRole('navigation',{name:'Estados vetoriais'});
const trial=states.getByRole('button',{name:/\bEnsaio\b/});
// Importing or restoring an SVG recomputes the full vector sequence.
const vectorUpdateTimeout=90000;
const report={url:process.env.MESA_URL||process.env.EDITOR_URL||'http://127.0.0.1:8765/editor/',errors:[],failedRequests:[]};
page.on('pageerror',e=>report.errors.push(e.message));
page.on('requestfailed',r=>{
 const error=r.failure()?.errorText;
 if(!mesa||error!=='net::ERR_ABORTED')report.failedRequests.push({url:r.url(),error});
});
async function download(button){
 const [file]=await Promise.all([page.waitForEvent('download',{timeout:75000}),button.click()]);
 assert.equal(await file.failure(),null);
 return readFile(await file.path(),'utf8');
}
let releaseVector;
try {
 if(mesa){
   const blocked=new Promise(resolve=>{releaseVector=resolve;});
   await page.route('**/identidade/vaso_09.svg',async route=>{
     await blocked;
     await route.fulfill({status:503});
   },{times:1});
 }
 const response=await page.goto(report.url,{waitUntil:'domcontentloaded'});
 assert.equal(response.status(),200);
 if(mesa){
   await page.getByRole('link',{name:/Matriz Vetorial/}).click();
   await page.waitForURL(url=>url.hash==='#montar/matriz');
   await matrix.getByText('Carregando os vetores da Matriz…',{exact:true}).waitFor();
   assert.equal(await matrix.locator('.lm-state').count(),0);
   releaseVector();
   await matrix.getByRole('alert').getByText('Não foi possível carregar a Matriz Vetorial.',{exact:true}).waitFor();
   assert.equal(await matrix.locator('.lm-state').count(),0);
   await matrix.getByRole('button',{name:'Tentar novamente',exact:true}).click();
 }
 await matrix.locator('.lm-root:not(.lm-startup)[aria-busy="false"]').waitFor({timeout:60000});
 if(mesa){
   await matrix.locator('.lm-site-nav').waitFor({state:'hidden'});
   await page.waitForFunction(()=>{
     const root=document.querySelector('iframe[title="Matriz Vetorial"]')?.contentDocument?.documentElement;
     return root?.ownerDocument.defaultView?.getComputedStyle(root).overflowY==='auto';
   },null,{timeout:15000});
   assert.equal(await page.getByRole('navigation',{name:'Área de trabalho'}).getByRole('link',{name:'Montar'}).getAttribute('aria-current'),'page');
 }
 assert.equal(await matrix.locator('.lm-state').count(),10);
 const before=await matrix.locator('.lm-art svg').innerHTML();
 await matrix.locator('.lm-play').click();
 await page.waitForTimeout(900);
 await matrix.locator('.lm-play').click();
 const time=await matrix.locator('.lm-track input').inputValue();
 assert.ok(Number(time)>0,'Native timeline must advance');
 const after=await matrix.locator('.lm-art svg').innerHTML();
 assert.notEqual(after,before,'Native vector geometry must animate');
 await page.screenshot({path:'symbols-proof/editor-built-desktop.png'});
 if(mesa){
   await matrix.getByRole('button',{name:'Montar',exact:true}).click();
   const assembly=matrix.getByRole('region',{name:'Montagem de estados'});
   await matrix.locator('.lm-root input[type="file"]').setInputFiles({
     name:'Ensaio.svg',
     mimeType:'image/svg+xml',
     buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 80 L50 10 L90 80 Z"/></svg>')
   });
   await trial.waitFor({timeout:vectorUpdateTimeout});
   assert.equal(await states.getByRole('button').count(),11);
   await assembly.getByRole('button',{name:'Salvar',exact:true}).click();
   const project=JSON.parse(await download(assembly.getByRole('button',{name:'Baixar projeto v72'})));
   assert.equal(project.assets.length,11);
   assert.equal(project.assets.at(-1).name,'Ensaio');
   await matrix.getByRole('button',{name:'Exportar ↗',exact:true}).click();
   await matrix.getByRole('button',{name:'Baixar frame vetorial'}).waitFor();
   await page.getByRole('navigation',{name:'Área de trabalho'}).getByRole('link',{name:'Montar'}).click();
   await page.getByRole('link',{name:/Matriz Vetorial/}).waitFor();
 }
 await page.setViewportSize({width:390,height:844});
 if(mesa){
   await page.goto(report.url.replace(/#.*$/,'#montar/matriz'),{waitUntil:'domcontentloaded'});
   await page.reload({waitUntil:'domcontentloaded'});
   await trial.waitFor({timeout:vectorUpdateTimeout});
   assert.equal(await states.getByRole('button').count(),11);
   await matrix.getByRole('button',{name:'Correspondência',exact:true}).click();
   await matrix.getByRole('region',{name:'Correspondência'}).waitFor();
   assert.ok(await matrix.locator('html').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await matrix.getByRole('button',{name:'Observar',exact:true}).click();
   assert.ok(await matrix.locator('.lm-transport').evaluate(el=>{
     const play=el.querySelector('.lm-play').getBoundingClientRect();
     const track=el.querySelector('.lm-track').getBoundingClientRect();
     return play.right<track.left;
   }));
 }else await page.waitForTimeout(150);
 await page.screenshot({path:'symbols-proof/editor-built-mobile.png'});
 assert.deepEqual(report.errors,[]);
 assert.deepEqual(report.failedRequests,[]);
 report.passed=true;report.states=10;report.time=time;report.geometryAnimated=true;
} catch(error) {
 report.passed=false;report.failure=error.stack;
 await page.screenshot({path:'symbols-proof/editor-built-failure.png'}).catch(()=>{});
 throw error;
} finally {
 releaseVector?.();
 await writeFile('symbols-proof/editor-built-report.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));await browser.close();
}
