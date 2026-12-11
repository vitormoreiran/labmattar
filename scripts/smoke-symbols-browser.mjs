import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const url = process.env.MANUAL_URL || 'http://127.0.0.1:8765/manual.html';
const phase = process.env.CHECK_EDITOR ? 'published' : 'built';
await mkdir('symbols-proof', {recursive:true});
const report = {url,phase,viewports:[],states:[],errors:[],failedRequests:[],cancelledMediaRequests:[],editor:null};
const browser = await chromium.launch({headless:true});
const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
page.on('pageerror', error => report.errors.push(error.message));
page.on('requestfailed', request => {
  const failure={url:request.url(),error:request.failure()?.errorText},asset=new URL(request.url());
  // Paused media preloads, seeking and navigation can cancel a valid transfer.
  // Playback and looping are verified below; other network failures still fail.
  if(request.resourceType()==='media'&&failure.error==='net::ERR_ABORTED'&&
    asset.origin===new URL(url).origin&&/^\/motion\/videos\/[^/]+\.mp4$/.test(asset.pathname)){
    report.cancelledMediaRequests.push(failure);return;
  }
  report.failedRequests.push(failure);
});
const check = (ok,message) => assert.ok(ok,message);
// The published Worker may reset a navigation during route changes.
// Retry only transient transport errors, never HTTP errors or broken content.
async function navigateArea(page, href) {
  for (let attempt=0; attempt<3; attempt++) {
    try {
      // Later assertions already await fonts, role assignment, and page content.
      return await page.goto(href,{waitUntil:'domcontentloaded',timeout:60000});
    } catch (error) {
      const transient = /net::ERR_CONNECTION_RESET|net::ERR_CONNECTION_CLOSED|net::ERR_TIMED_OUT/.test(String(error));
      if (phase!=='published' || !transient || attempt===2) throw error;
      console.warn('Preview navigation retry',attempt+1,href,String(error).slice(0,180));
      await page.waitForTimeout((attempt+1)*750);
    }
  }
}
try {
  const response = await page.goto(url,{waitUntil:'networkidle',timeout:60000});
  assert.equal(response.status(),200,'Manual HTTP 200');
  await page.waitForSelector('#uso.lm-identity-application .lm-geometry-proof[data-mode="expanded"] svg');
  await page.evaluate(()=>document.fonts.ready);
  report.fonts = await page.evaluate(()=>[...document.fonts].map(f=>({family:f.family,status:f.status})));
  for (const family of ['UniversMattar','PerpetuaMattar']) check(report.fonts.some(f=>f.family===family&&f.status==='loaded'),`Official font loaded: ${family}`);
  assert.equal(await page.locator('#estrutura .symbol').count(),2,'Only signature and M');
  assert.equal(await page.locator('#estrutura svg').count(),2,'No duplicate signature');
  // Regression: all five area-opening H1 headings must have identical typography.
  // Each page owns distinct local CSS; a shared title rule must win across them.
  report.manualHeadings=[];
  const areas=['manual.html','motion.html','tipografia.html','cores.html','composicao.html','laboratorio.html'];
  report.manualGeometry=[];
  // The compiled artifact is exhaustively tested at five viewports.
  // Check both desktop and mobile on the published Worker without multiplying
  // cross-network navigations across unrelated manual chapters.
  const viewportCases=phase==='published'?[[1440,900],[390,844]]:[[1440,900],[1024,768],[768,1024],[390,844],[320,640]];
  for (const [viewportWidth,viewportHeight] of viewportCases) {
    const group=[];
    const geometry=[];
    for (const area of areas) {
      const areaPage=await browser.newPage({viewport:{width:viewportWidth,height:viewportHeight},reducedMotion:'reduce'});
      try {
        const response=await navigateArea(areaPage,new URL('/'+area,url).href);
        assert.equal(response.status(),200,'Area HTTP 200 '+area);
        const navLinks=await areaPage.locator('.lm-nav-list a').evaluateAll(links=>links.map(link=>({
          index:link.querySelector('.lm-nav-index').textContent.trim(),area:link.dataset.area,href:link.getAttribute('href')
        })));
        assert.deepEqual(navLinks,[
          {index:'01',area:'tipografia',href:'/tipografia.html'},
          {index:'02',area:'cores',href:'/cores.html'},
          {index:'03',area:'simbolos',href:'/manual.html'},
          {index:'04',area:'motion',href:'/motion.html'},
          {index:'05',area:'composicao',href:'/composicao.html'},
          {index:'06',area:'redes',href:'/redes.html'},
          {index:'07',area:'laboratorio',href:'/laboratorio.html'}
        ],'Manual chapters start with Typography and Laboratory follows the editorial sequence: '+area);
        assert.equal(await areaPage.locator('.lm-site-nav .lm-nav-home').getAttribute('href'),'/inicio.html',
          'Manual home link opens the Introduction');
        assert.equal(await areaPage.locator('.lm-site-nav a[href="/imagem.html"]').count(),0,
          'Imagem must not reappear as a separate chapter');
        if(area==='composicao.html'){
          assert.equal(await areaPage.locator('#laboratorio, #labArtboard, #labStudioToggle').count(),0,
            'Composição must not contain the interactive laboratory');
          assert.equal(await areaPage.locator('main a[href="/laboratorio.html"]').count(),1,
            'Composição must link to the Laboratory');
          assert.equal(await areaPage.locator('#construcao .lm-case-facts article').count(),0,
            'Construction guidance belongs in Compor, not in a fixed explanatory grid');
          assert.deepEqual(await areaPage.locator('main .lm-manual-section').evaluateAll(sections=>sections.map(section=>section.id)),
            ['estrutura','espacamento','m-composicao','construcao','enquadramento','formatos'],
            'Composition integrates six editorial sections');
          assert.equal(await areaPage.locator('main .lm-manual-cover .eyebrow, main .lm-manual-cover .intro > p.detail').count(),0,
            'Composition opening keeps only title and introduction');
          assert.equal(await areaPage.locator('#estrutura .board').count(),2,
            'Compare the completed surface with its structural guides');
          assert.equal(await areaPage.locator('#estrutura .board .guide-layer').count(),1,
            'One static proof shows the editorial grid');
          assert.ok(await areaPage.locator('#estrutura .board .guide-layer').isVisible(),
            'Static structural guides must be visible');
          assert.equal(await areaPage.locator('#guide-off,#guide-on,.lm-case-controls').count(),0,
            'Retired demonstration controls stay absent');
          assert.equal(await areaPage.locator('.expand-example').count(),9,
            'Four image studies, two documents and three proposal pages can be enlarged');
          const captions=await areaPage.locator('main figure > figcaption.editorial-caption').count();
          assert.equal(captions,46,'All captioned composition studies use the shared editorial treatment');
          assert.equal(await areaPage.locator('#proposta-de-realizacao').count(),1,'Recovered proposal example is present');
          assert.equal(await areaPage.locator('.lm-proposal-series .spec.a4').count(),3,'Proposal shows three complete A4 pages');
          assert.equal(await areaPage.locator('.lm-proposal-series .expand-example').count(),3,'Each proposal page can be enlarged');
          assert.equal(await areaPage.locator('.lm-motion-applied figure').count(),4,'Four motion applications');
          assert.equal(await areaPage.locator('[src*="BOXDOSENTIR-64.jpg"],[style*="BOXDOSENTIR-64.jpg"]').count(),0,'No superseded perfume photo');
          const comparisonSources=await areaPage.locator('img[data-comp-slot="A"],img[data-comp-slot^="A-"]').evaluateAll(imgs=>imgs.map(img=>({group:img.dataset.compGroup||'campo',source:img.getAttribute('src')})));
          assert.ok(comparisonSources.length>=15,'Comparative photographs are present');
          const comparisonGroups=Object.groupBy(comparisonSources,item=>item.group);
          assert.deepEqual(Object.keys(comparisonGroups).sort(),['campo','formatos','leitura','marcadores']);
          for(const [group,items] of Object.entries(comparisonGroups)){
            assert.equal(new Set(items.map(item=>item.source)).size,1,'Same photograph within controlled comparison: '+group);
          }
          assert.equal(new Set(comparisonSources.map(item=>item.source)).size,4,'Independent studies diversify the photographic repertoire');
          const imageSlots=await areaPage.locator('[data-comp-slot]').evaluateAll(nodes=>[...new Set(nodes.map(node=>node.dataset.compSlot))]);
          assert.equal(imageSlots.length,24,'Every editorial image slot is present');
           for(const [slot,asset] of [['B02','entalhe-superior.svg'],['B03','curva-entalhe-quadrado.svg'],['B04','entalhe-superior.svg']]){
             const target=areaPage.locator('[data-comp-slot="'+slot+'"]');
             const mask=await target.evaluate(e=>getComputedStyle(e).maskImage);
             assert.ok(mask.includes(asset),'Identity framing mask for '+slot);
           }
           const vessel=await areaPage.locator('[data-comp-slot="B05"]').evaluate(e=>getComputedStyle(e).maskImage);
           assert.ok(!vessel.includes('entalhe-superior.svg')&&!vessel.includes('curva-entalhe-quadrado.svg'),'Vessel preserves its independent mask');
           assert.equal(await areaPage.locator('#m-composicao .lm-form-sign.lm-form-wordmark').count(),2,'One consistent MATTAR signature across the two surface studies');
           assert.equal(await areaPage.locator('#formatos .lm-format-sign').count(),3,'Format comparison preserves the signature');
          if([1440,390].includes(viewportWidth)){
            const study=areaPage.locator('#relacoes-imagem .spec-example').first();
            const aspect=await study.locator('.spec').evaluate(el=>getComputedStyle(el).aspectRatio);
            const expand=study.locator('.expand-example');
            await expand.click();
            const dialog=areaPage.locator('#review5-enlarge');
            const enlarged=dialog.locator('#dialog-body > .spec');
            assert.equal(await enlarged.evaluate(el=>getComputedStyle(el).aspectRatio),aspect,
              'Enlarging an image study preserves its format');
            if(viewportWidth===390){
              const body=dialog.locator('#dialog-body');
              const fits=()=>body.evaluate(el=>el.scrollWidth<=el.clientWidth);
              assert.equal(await fits(),true,'The whole study fits before zooming');
              const zoom=dialog.locator('#dialog-zoom');
              await zoom.click();
              assert.equal(await fits(),false,'The detail view provides horizontal scrolling');
              await zoom.click();
              assert.equal(await fits(),true,'Switching back restores the full view');
            }
            await dialog.locator('#dialog-close').click();
            assert.equal(await dialog.isVisible(),false);
            assert.equal(await expand.evaluate(button=>button===document.activeElement),true);
            await areaPage.evaluate(()=>window.scrollTo(0,0));
          }
        }
        if(area==='laboratorio.html' && viewportWidth===1440){
          const oldImagePage=await browser.newPage();
          try {
            await oldImagePage.goto(new URL('/imagem.html',url).href,{waitUntil:'load',timeout:60000});
            // The Worker may canonicalize /compor.html as /compor; both
            // routes address the same separated editor. Verify its actual
            // functional canvas rather than insisting on a file extension.
            const isCompor=next=>/^[/]compor(?:[.]html)?[/]?$/.test(new URL(next).pathname);
            try{await oldImagePage.waitForURL(isCompor,{timeout:15000});}
            catch(error){throw new Error('Legacy image redirect ended at '+oldImagePage.url()+': '+error.message);}
            assert.ok(isCompor(oldImagePage.url()),
              'Legacy image URL must redirect into Compor: '+oldImagePage.url());
            assert.equal(await oldImagePage.locator('#labArtboard').count(),1,
              'Legacy image link must preserve access to the functional Compor tool');
          } finally { await oldImagePage.close(); }
        }
        if(area==='laboratorio.html'){
          assert.equal(await areaPage.locator('#labArtboard, #labStudioToggle,.lm-lab-tool,.lm-lab-presentation').count(),0,'Laboratory is a single gateway, not a parallel workspace');
          assert.equal((await areaPage.locator('main h1').innerText()).replace(/\s+/g,' ').trim(),'MESA UNIFICADA','Chapter 07 visible title');
          assert.equal((await areaPage.locator('nav.lm-site-nav a[data-area="laboratorio"] span:last-child').innerText()).trim(),'Mesa Unificada','Chapter 07 navigation label');
          assert.deepEqual(await areaPage.locator('main > section').evaluateAll(sections=>sections.map(section=>section.id)),['inicio','ferramentas']);
          assert.equal(await areaPage.locator('main a[href="https://labmattar-mesa-previa.vitormoreiran.workers.dev/mesa-unificada#portfolio"]').count(),1,'Access to the separately maintained Mesa Unificada preview');
        }
        assert.equal(await areaPage.locator('body > footer.lm-manual-footer').count(),1,'One shared chapter footer: '+area);
        await areaPage.evaluate(()=>document.fonts.ready);
        await areaPage.waitForFunction(()=>document.body.dataset.lmTypographyReady==='true',{timeout:15000});
        const cover=areaPage.locator('main > section.lm-manual-cover');
        assert.equal(await cover.count(),1,'Exactly one shared chapter cover: '+area);
        assert.equal(await cover.locator('.inner > p, .inner > :is(.bottomline,.cover-bottom,.intro-bottom,.intro) > p:nth-child(2)').count(),0,'No redundant opening metadata: '+area);
        const placement=await cover.evaluate(section=>{
          const inner=section.querySelector(':scope > .inner');
          const lower=inner?.querySelector(':scope > .bottomline,:scope > .cover-bottom,:scope > .intro-bottom,:scope > .intro');
          const kicker=inner?.querySelector(':scope > p');
          const title=inner?.querySelector(':scope > h1');
          const titleContent=title?.querySelector(':scope > .lm-cover-title-content');
          const body=lower?.querySelector(':scope > p:first-child');
          const detail=lower?.querySelector(':scope > p:nth-child(2)');
          if(!inner||!lower||!title||!titleContent||!body)return {error:'Missing canonical cover content'};
          const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
          return {kicker:kicker?rect(kicker):null,title:rect(title),titleContent:rect(titleContent),body:rect(body),detail:detail?rect(detail):null,
            cover:rect(section),frame:rect(inner),titleOverflow:title.scrollWidth-title.clientWidth,
            gridColumns:getComputedStyle(inner).gridTemplateColumns.split(' ').length};
        });
        assert.ok(!placement.error,'Cover field contract '+area+': '+placement.error);
        assert.ok(Math.abs(placement.title.left-placement.frame.left)<=2,
          'Editorial axis must start at the existing content frame, without an extra grid inset: '+area+'/'+viewportWidth);
        assert.equal(placement.gridColumns,viewportWidth<=700?1:12,'Shared cover grid columns: '+area);
        assert.ok(placement.titleOverflow<=1.5,'Title fits its assigned column without automatic shrinking: '+area);
        const coverCenter=(placement.frame.top+placement.frame.bottom)/2;
        const visualTargetCenter=(viewportHeight+54)/2;
        assert.ok(Math.abs(coverCenter-visualTargetCenter)<=26,
          'Cover composition must be vertically balanced under the navigation: '+area+'/'+viewportWidth+
          ' center='+coverCenter+' expected='+visualTargetCenter);
        const titleCenter=(placement.title.top+placement.title.bottom)/2;
        const titleContentCenter=(placement.titleContent.top+placement.titleContent.bottom)/2;
        assert.ok(Math.abs(titleCenter-titleContentCenter)<=3,
          'Short and long titles must be optically centered within the same title band: '+area+'/'+viewportWidth);
        assert.ok(placement.title.top<placement.body.top,'Cover title precedes copy: '+area);
        if(viewportWidth<=700&&placement.detail)assert.ok(placement.detail.top>=placement.body.top+placement.body.height,
          'Mobile detail follows the body: '+area);
        geometry.push({area,...placement});
        const internalSelectors={
          'manual.html':'#estrutura .lm-reading-intro h2',
          'motion.html':'#roteiros h2',
          'tipografia.html':'#hierarquia h2',
          'cores.html':'#paleta h2',
          'composicao.html':'#estrutura h2',
          'laboratorio.html':'#ferramentas h2'
        };
        const internal=areaPage.locator(internalSelectors[area]);
        assert.equal(await internal.count(),1,'One representative internal chapter heading: '+area);
        const internalX=await internal.evaluate(el=>el.getBoundingClientRect().left);
        assert.ok(Math.abs(internalX-placement.title.left)<=2,
          'Chapter section uses the exact same editorial left axis: '+area+'/'+viewportWidth+
          ' internal='+internalX+' cover='+placement.title.left);
        if(area==='composicao.html'){
          for(const selector of ['#construcao h2','#estrutura h2','#enquadramento h2','#formatos h2']){
            const x=await areaPage.locator(selector).evaluate(el=>el.getBoundingClientRect().left);
            assert.ok(Math.abs(x-placement.title.left)<=2,'Composition internal section shares ruler: '+selector+'/'+viewportWidth);
          }
        }


        const audit=await areaPage.evaluate(()=>{
          const text=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
          const seen=[],errors=[];let node;
          const specimenSizes=new Map();
          function specimenSize(specimen,role){
            if(!specimenSizes.has(specimen))specimenSizes.set(specimen,{});
            const sizes=specimenSizes.get(specimen);
            if(sizes[role]===undefined){
              const meter=document.createElement('span');
              meter.style.cssText='position:absolute;visibility:hidden;display:block';
              meter.style.width='var(--lm-type-'+role+'-size)';
              specimen.append(meter);
              sizes[role]=parseFloat(getComputedStyle(meter).width);
              meter.remove();
            }
            return sizes[role];
          }
          const title=Math.max(31,Math.min(innerWidth*.07,104)),subtitle=Math.max(24,Math.min(innerWidth*.033,49)),body=innerWidth<=760?17:19,detail=innerWidth<=760?12:13;
          const expect={title:{size:title,leading:title*.98},subtitle:{size:subtitle,leading:subtitle*1.1},body:{size:body,leading:body*(innerWidth<=760?1.5:1.45)},detail:{size:detail,leading:detail*(innerWidth<=760?1.4:1.35)}};
          const scale=(min,mult,max,width)=>Math.min(max,Math.max(min,width*mult));
          while((node=text.nextNode())){
            const value=node.nodeValue?.trim();if(!value)continue;
            const e=node.parentElement;
            if(!e||e.closest('script,style,noscript,template,svg,math,[hidden]'))continue;
            const cs=getComputedStyle(e),rect=e.getBoundingClientRect();
            if(cs.display==='none'||cs.visibility==='hidden'||rect.width===0||rect.height===0||parseFloat(cs.fontSize)===0)continue;
            const role=e.getAttribute('data-lm-text-role');
            const artboard=e.closest('.lm-case-frame');
            const width=artboard?artboard.getBoundingClientRect().width-parseFloat(getComputedStyle(artboard).borderLeftWidth)-parseFloat(getComputedStyle(artboard).borderRightWidth)-parseFloat(getComputedStyle(artboard).paddingLeft)-parseFloat(getComputedStyle(artboard).paddingRight):undefined;
            const vertical=artboard?.classList.contains('is-mobile');
            const cover=e.closest('.lm-lab-tool-preview'),coverWidth=cover?.getBoundingClientRect().width;
            const sizes=coverWidth?
              {title:coverWidth*.073,body:coverWidth*.032,detail:scale(8,.0225,11,coverWidth)}:
              width?vertical?
              {title:scale(18,.096,38,width),body:scale(9.5,.0385,15,width),detail:scale(7,.0255,10,width)}:
              {title:scale(12,.069,84,width),body:scale(8.5,.0185,19,width),detail:scale(6,.0125,13,width)}:null;
            const lab=e.closest('#labArtboard');
            const labVars=lab?getComputedStyle(lab):null;
            const labSize=labVars?parseFloat(labVars.getPropertyValue('--lm-type-'+role+'-size')):NaN;
            const poster=e.closest('#uso .sample.poster');
            const posterStyle=poster&&getComputedStyle(poster);
            const posterWidth=poster&&poster.clientWidth-parseFloat(posterStyle.paddingLeft)-parseFloat(posterStyle.paddingRight);
            const posterTitle=scale(22,.081,64,posterWidth);
            // The approved blue editorial sample uses the width of its own
            // content box for Título (7.3cqw) and Corpo (3.2cqw).
            const editorial=poster?.classList.contains('lm-editorial-study');
            const editorialSize=editorial?(role==='title'?posterWidth*.073:role==='body'?posterWidth*.032:NaN):NaN;
            const specimen=e.closest('.lm-v4-specimen');
            const studySize=specimen&&role in expect?specimenSize(specimen,role):NaN;
            const nominal=Number.isFinite(studySize)?
              {size:studySize,leading:studySize*expect[role].leading/expect[role].size}:
              Number.isFinite(editorialSize)?{size:editorialSize,leading:editorialSize*expect[role].leading/expect[role].size}:
              poster&&role==='title'?{size:posterTitle,leading:posterTitle*.98}:Number.isFinite(labSize)?
              {size:labSize,leading:labSize*(role==='title'?.98:role==='subtitle'?1.1:role==='body'?(innerWidth<=760?1.5:1.45):(innerWidth<=760?1.4:1.35))}:
              sizes?{title:{size:sizes.title,leading:sizes.title*.98},
                subtitle:{size:sizes.subtitle,leading:sizes.subtitle*1.1},
                body:{size:sizes.body,leading:sizes.body*(innerWidth<=760?1.5:1.45)},
                detail:{size:sizes.detail,leading:sizes.detail*(innerWidth<=760?1.4:1.35)}}[role]:expect[role];
            const item={role,tag:e.tagName,className:String(e.className).slice(0,90),text:value.slice(0,50),size:parseFloat(cs.fontSize),leading:parseFloat(cs.lineHeight),weight:cs.fontWeight,family:cs.fontFamily,tracking:parseFloat(cs.letterSpacing)||0};
            seen.push(item);
            if(!nominal){errors.push({...item,reason:'missing role'});continue;}
            if(Math.abs(item.size-nominal.size)>.12)errors.push({...item,reason:'non-token font size',expected:nominal.size});
            if(Math.abs(item.leading-nominal.leading)>.25)errors.push({...item,reason:'non-token line height',expected:nominal.leading});
            if(item.weight!=='300')errors.push({...item,reason:'weight must be 300'});
            if(!/^(UniversMattar|PerpetuaMattar)/.test(item.family))errors.push({...item,reason:'unapproved font family'});
            const alt=role==='title'&&item.family.startsWith('PerpetuaMattar');
            const tracking=role==='title'?(alt?0:-.025*nominal.size):role==='subtitle'?-0.025*nominal.size:role==='body'?0:.04*nominal.size;
            if(Math.abs(item.tracking-tracking)>.12)errors.push({...item,reason:'non-token letter spacing',expected:tracking});
          }
          let pseudoCount=0;
          for(const e of document.querySelectorAll('body *')){
            if(e.closest('[hidden]')||getComputedStyle(e).display==='none')continue;
            for(const pseudo of ['::before','::after']){
              const c=getComputedStyle(e,pseudo),value=c.content;
              if(!value||value==='none'||value==='normal'||value==='""'||value==="''"||c.display==='none'||c.visibility==='hidden')continue;
              pseudoCount++;
              const actual={text:String(value).slice(0,40),pseudo,element:e.tagName+'.'+String(e.className).slice(0,45),size:parseFloat(c.fontSize),leading:parseFloat(c.lineHeight),family:c.fontFamily,weight:c.fontWeight,tracking:parseFloat(c.letterSpacing)||0};
              const pseudoLab=e.closest('#labArtboard');
              const pseudoSize=pseudoLab?
                parseFloat(getComputedStyle(pseudoLab).getPropertyValue('--lm-type-detail-size')):detail;
              const pseudoLeading=pseudoSize*(innerWidth<=760?1.4:1.35);
              if(Math.abs(actual.size-pseudoSize)>.12||Math.abs(actual.leading-pseudoLeading)>.25||
                 actual.weight!=='300'||!actual.family.startsWith('UniversMattar')||
                 Math.abs(actual.tracking-.04*pseudoSize)>.12)
                errors.push({...actual,reason:'CSS-generated label is not Detalhe'});
            }
          }
          return {count:seen.length,pseudoCount,counts:Object.fromEntries(['title','subtitle','body','detail'].map(r=>[r,seen.filter(x=>x.role===r).length])),errors:errors.slice(0,40),errorCount:errors.length};
        });
        assert.ok(audit.count>=15,'Text audit must cover real content on every chapter: '+area);
        assert.equal(audit.errorCount,0,'Only four typography treatments in '+area+' / '+viewportWidth+': '+JSON.stringify(audit.errors));
        report.typeAudit??=[];
        report.typeAudit.push({area,viewportWidth,count:audit.count,counts:audit.counts});
        const headings=areaPage.locator('main h1.lm-manual-page-title, main h2.lm-manual-section-title');
        const expected={'manual.html':5,'motion.html':6,'tipografia.html':5,'cores.html':5,'composicao.html':7,'laboratorio.html':2};
        assert.equal(await headings.count(),expected[area],'All structural headings identified in '+area);
        const styles=await headings.evaluateAll(els=>els.map(el=>{
          const css=getComputedStyle(el),rect=el.getBoundingClientRect();
          return {size:parseFloat(css.fontSize),lineHeight:parseFloat(css.lineHeight),family:css.fontFamily,weight:css.fontWeight,tracking:css.letterSpacing,left:rect.left,right:rect.right,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
        }));
        for(const style of styles){
          check(style.size>0,'Valid title font size '+area);
          check(style.left>=-1 && style.right<=viewportWidth+1,'Title box inside viewport '+area+'/'+viewportWidth);
          check(style.scrollWidth<=style.clientWidth+1,'Title text fits viewport '+area+'/'+viewportWidth);
        }
        if ([1440,390].includes(viewportWidth)) await areaPage.screenshot({path:`symbols-proof/${phase}-heading-${area.replace('.html','')}-${viewportWidth}.png`});
        for(const style of styles) group.push({area,...style});
      } finally { await areaPage.close(); }
    }
    const reference=geometry[0];
    for(const field of ['title.left','body.left']) {
      const [region,coordinate]=field.split('.');
      for(const current of geometry.slice(1)) {
        const deviation=Math.abs(current[region][coordinate]-reference[region][coordinate]);
        assert.ok(deviation<=2,'Shared cover '+field+' diverges by '+deviation.toFixed(2)+' px: '+current.area+'/'+viewportWidth);
      }
    }
    report.manualGeometry.push({viewportWidth,chapters:geometry.map(x=>({
      area:x.area,kicker:x.kicker,title:x.title,body:x.body,detail:x.detail
    }))});
    for(const field of ['size','lineHeight','family','weight','tracking']) {
      const values=new Set(group.map(item=>typeof item[field]==='number'?item[field].toFixed(2):item[field]));
      assert.equal(values.size,1,'Uniform opening title '+field+' at '+viewportWidth+': '+JSON.stringify(group));
    }
    report.manualHeadings.push({viewportWidth,areas:group});
  }
  // All anchors in the authored introduction belong to chapter 00.
  for(const width of [1440,390]){
    const introPage=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    try{
      const response=await introPage.goto(new URL('/inicio.html#sistemas',url).href,{waitUntil:'networkidle',timeout:60000});
      assert.equal(response.status(),200,'Introduction HTTP 200');
      assert.equal(await introPage.locator('.lm-site-nav').count(),1,'One shared chapter menu');
      assert.equal(await introPage.locator('body > footer.lm-manual-footer').count(),1);
      assert.equal(await introPage.locator('body > footer.lm-manual-footer img[src="/identidade/mattar.svg"]').count(),1);
      assert.equal(await introPage.locator('#apresentacao [data-intro-video]').count(),1);
      assert.equal(await introPage.locator('.lm-site-nav [data-area="introducao"][aria-current="page"]').count(),1,'Entire introduction is chapter 00');
      assert.equal(await introPage.locator('.lm-site-nav [aria-current="page"]').count(),1);
      assert.deepEqual(await introPage.locator('#sistemas .entry').evaluateAll(entries=>entries.map(entry=>[
        entry.querySelector(':scope > span').textContent.trim(),entry.getAttribute('href')
      ])),[
        ['01','/tipografia.html'],['02','/cores.html'],['03','/manual.html'],['04','/motion.html'],
        ['05','/composicao.html'],['06','/redes.html'],['07','/laboratorio.html']
      ],'Introduction index follows the chapter menu');
       const titles=await introPage.locator('main h1, main h2').allTextContents();
       assert.ok(titles.every(t=>t.trim()===t.trim().toLocaleUpperCase('pt-BR')),'REVIEW1: introduction titles are uppercase');
       const titleSize=await introPage.locator('main h1').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
       assert.ok(Math.abs(titleSize-Math.min(104,Math.max(31,width*.07)))<1,'REVIEW1: introduction cover uses standard title size');
       assert.deepEqual(await introPage.locator('#arquivo .archive-card').evaluateAll(cards=>cards.map(card=>card.getAttribute('href'))),
         ['/motion.html','/manual.html#tridimensional'],'REVIEW1: archive keeps only the two editorial resources');
       assert.equal(await introPage.locator('#arquivo video source[src="/motion/videos/m-form.mp4"]').count(),1);
       assert.equal(await introPage.locator('#arquivo .placeholder').count(),0,'REVIEW1: no empty archival placeholders');
       assert.equal(await introPage.locator('body>header,#sistemas>.eyebrow,#arquivo>.eyebrow,#sistemas>.caption,#arquivo .archive-video .caption,#arquivo .archive-video a.link').count(),0,'Editorial redundancies removed');
       assert.ok(await introPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'REVIEW1: no intro horizontal overflow');
      assert.equal(await introPage.locator('main>.section>.eyebrow').filter({hasText:/^0[1-9] \/ /}).count(),0,'Introduction sections do not start new chapters');
      await introPage.goto(new URL('/inicio.html#arquivo',url).href);
      assert.equal(new URL(introPage.url()).hash,'#arquivo');
      assert.equal(await introPage.locator('.lm-site-nav [data-area="introducao"][aria-current="page"]').count(),1,'Acervo remains inside introduction');
      await introPage.evaluate(()=>scrollTo(0,0));await introPage.screenshot({path:'symbols-proof/'+phase+'-introduction-'+width+'.png'});
    }finally{await introPage.close();}
  }
  // Social chapter: the feed is a temporal archive of project seasons.
  // The dedicated social test also checks the real photographs and mobile layout.
  const socialPage=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  try {
    const socialResponse=await socialPage.goto(new URL('/redes.html',url).href,{waitUntil:'networkidle',timeout:60000});
    assert.equal(socialResponse.status(),200,'Redes Sociais HTTP 200');
    await socialPage.waitForFunction(()=>document.body.dataset.lmTypographyReady==='true',{timeout:15000});
    assert.equal(await socialPage.locator('main > section.lm-manual-cover').count(),1,'Social page has canonical cover');
    assert.equal(await socialPage.locator('.lm-site-nav a[data-area="redes"][aria-current="page"]').count(),1,'Social nav active');
    assert.equal(await socialPage.locator('main>section.chapter').count(),6,'Cover and five application-led sections');
    assert.equal(await socialPage.locator('.profile-preview').count(),1,'One profile study');
    assert.ok((await socialPage.locator('.rs-image-field').first().evaluate(e=>getComputedStyle(e).maskImage)).includes('entalhe-superior.svg'),'Social editorial framing uses the same entalhe geometry');
    assert.equal(await socialPage.locator('.profile-posts > figure').count(),12,'The final profile groups twelve illustrative publications');
    assert.equal(await socialPage.locator('.rs-reel-motion video').count(),1,'Original motion applied within a vertical study');
    assert.equal(await socialPage.locator('main a[href="/motion.html"]').count(),1,'Editorial link to the motion chapter');
    assert.equal(await socialPage.locator('#lmSeasonPlanner').count(),0,'Retired planner stays absent');
    const content=(await socialPage.locator('main').textContent()).toLocaleLowerCase('pt-BR');
    for(const project of ['Cada Corpo Abre um Mundo','Poiesis','Aleteia'])assert.ok(content.includes(project.toLocaleLowerCase('pt-BR')),'Current editorial seasons: '+project);
    assert.equal(await socialPage.locator('[data-feed-mode]').count(),0,'Obsolete aesthetic alternation is absent');
  } finally { await socialPage.close(); }
  for (const [width,height] of [[1920,1080],[1440,900],[1024,768],[768,1024],[390,844],[375,667],[320,640]]) {
    await page.setViewportSize({width,height});await page.waitForTimeout(120);
    const geometry = await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('h1,h2,.title .line,.symbol-row,.state-explorer,.lm-site-nav,header.top,.state-picker button')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left< -1;}).map(e=>e.tagName+'.'+e.className)}));
    report.viewports.push(geometry);assert.equal(geometry.document,width,`No horizontal scroll at ${width}`);assert.deepEqual(geometry.overflow,[],`No clipped element at ${width}`);
    if ([1440,390,320].includes(width)) {
      await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`symbols-proof/${phase}-cover-${width}.png`});
      await page.locator('#estrutura').screenshot({path:`symbols-proof/${phase}-signature-${width}.png`});
    }
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.locator('.state-explorer, #state-morph-svg, #transformacao, #ferramenta, #regras').count(),0,
    'Retired contour, Motion and tools sections must not reappear in Symbols');
  assert.equal(await page.locator('#tridimensional.lm-3d-section').count(),1,
    'Exactly one 3D section in the Symbols chapter');
  assert.deepEqual(await page.locator('#lm-vasos3d [data-vaso]').evaluateAll(els=>els.map(x=>x.getAttribute('data-vaso'))),
    ['1','2','3','4','5','6','7','8','9'], '3D models are indexed by approved numeric names, not array order');
  assert.equal(await page.locator('#tridimensional canvas').count(),1,
    '3D models are presented in a single navigable canvas');
  assert.equal(await page.locator('#uso.lm-identity-application .lm-application-axis').count(),6,
    'Six approved application units remain in Symbols');
  assert.equal(await page.locator('#uso .lm-protection-diagram').count(),3);
  assert.equal(await page.locator('#uso .lm-symbol-minima .lm-minimum-frame').count(),3);
  assert.equal(await page.locator('#uso .lm-symbol-crop').count(),0,'Integral M is not clipped at the edges');
  assert.equal(await page.locator('#uso .lm-symbol-edge-entalhes').count(),1,'Edge condition uses entalhe geometry');
  assert.ok((await page.locator('#uso .lm-symbol-edge-entalhes').evaluate(e=>getComputedStyle(e).maskImage)).includes('entalhe-superior.svg'));
  const vesselSpecimens=await page.locator('#uso :is(.lm-recipient-examples,.lm-colour-examples) [style*="vaso_"]').evaluateAll(els=>els.map(el=>el.getAttribute('style').match(/vaso_\d+\.svg/)?.[0]));
  assert.ok(new Set(vesselSpecimens).size>=5,'Different recipients across comparisons');
  assert.equal(await page.locator('#uso .lm-recipient-examples .lm-symbol-mask').count(),4);
  assert.equal(await page.locator('#uso .lm-geometry-proof').count(),3);
  assert.equal(await page.locator('#uso .lm-entalhe-proof').count(),3);
  assert.ok((await page.locator('#uso .lm-entalhe-proof svg').evaluateAll(items=>items.map(el=>el.getBoundingClientRect().width))).every(w=>w>0),'Entalhe derivation diagrams remain visible');
  const signatureImages=page.locator('#uso .lm-signature-artifact img');
  assert.deepEqual(await signatureImages.evaluateAll(els=>els.map(e=>e.getAttribute('src'))),['/manual-exemplos/proposta-de-realizacao.webp','/identidade/email/cartao-preview.png']);
  for(const image of await signatureImages.all()){
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(e=>e.decode());
    const state=await image.evaluate(e=>({ratio:e.getBoundingClientRect().width/e.getBoundingClientRect().height,original:e.naturalWidth/e.naturalHeight,filter:getComputedStyle(e).filter}));
    assert.ok(Math.abs(state.ratio-state.original)<.01&&state.filter==='none','Existing model preserves original proportions and color');
  }
  assert.equal(await page.locator('#uso video, .motion-symbol-preview video').count(),0,
    'Motion videos belong to the Motion chapter only');
  const expanded=page.locator('#uso .lm-geometry-proof[data-mode="expanded"]');
  const compositionGeometry=await page.evaluate(async()=>{
    const response=await fetch('/composicao.html');
    if(!response.ok)throw new Error('Composition reference unavailable');
    const doc=new DOMParser().parseFromString(await response.text(),'text/html');
    const model=doc.querySelector('.lm-form-expanded[style*="--proof-mask"]');
    const uri=model?.getAttribute('style').match(/url\('([^']+)'\)/)?.[1];
    if(!uri)throw new Error('Expanded composition reference missing');
    const svg=new DOMParser().parseFromString(decodeURIComponent(uri.slice(uri.indexOf(',')+1)),'image/svg+xml');
    return {d:svg.querySelector('path').getAttribute('d'),viewBox:svg.documentElement.getAttribute('viewBox')};
  });
  assert.equal(await expanded.locator('svg>path').getAttribute('d'),compositionGeometry.d,'Expanded M reuses exact Composition geometry');
  assert.equal(await expanded.locator('svg').getAttribute('viewBox'),compositionGeometry.viewBox,'Expanded M preserves its canonical canvas');
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    const state=await expanded.evaluate(el=>{
      const svg=el.querySelector('svg'),path=svg.querySelector('path'),v=svg.viewBox.baseVal;
      const integral=document.querySelector('#uso .lm-geometry-proof[data-mode="integral"]>svg');
      const rect=svg.getBoundingClientRect(),other=integral.getBoundingClientRect();
      return {width:rect.width,scaleError:Math.abs(rect.height-other.height),sides:[path.isPointInFill(new DOMPoint(v.width*.05,v.height*.5)),path.isPointInFill(new DOMPoint(v.width*.95,v.height*.5))],caption:el.nextElementSibling?.querySelector('.detail')?.getBoundingClientRect().height||0};
    });
    assert.ok(state.width>0&&state.scaleError<1&&state.sides.every(Boolean),'Expanded side fields and comparable scale at '+width);
    assert.ok(state.caption>0,'Geometry captions are visible at '+width);
    await expanded.screenshot({path:`symbols-proof/${phase}-expanded-m-${width}.png`});
  }
  // The 3D gallery loads only when visible. Complete the real GLB downloads
  // before navigating this page to /editor, otherwise Chromium aborts an
  // in-flight P1.glb fetch and reports a false network regression.
  // Do not suppress ERR_ABORTED: assert that the viewer actually loads all
  // nine approved numeric models and that the selection is functional.
  const vesselGallery=page.locator('#lm-vasos3d');
  await vesselGallery.scrollIntoViewIfNeeded();
  const loadedVessels=[];
  for(const number of [1,2,3,4,5,6,7,8,9]){
    if(number!==1) await vesselGallery.locator('[data-vaso="'+number+'"]').click();
    await page.waitForFunction(n=>{
      const el=document.querySelector('#lm-vasos3d');
      return el?.dataset.active===String(n)&&el.dataset.ready==='true';
    },number,{timeout:45000});
    assert.equal(await vesselGallery.locator('[data-vaso="'+number+'"]').getAttribute('aria-pressed'),'true',
      'Selected 3D vessel '+number+' must be active after its model loads');
    const modelState=await vesselGallery.evaluate(el=>({
      rendered:el.dataset.rendered,
      modelCount:el.dataset.modelCount,
      fallback:getComputedStyle(el.querySelector('.lm-3d-fallback')).display
    }));
    assert.equal(modelState.rendered,String(number),'Rendered 3D vessel must match the selected number');
    assert.equal(modelState.modelCount,'1','Exactly one 3D model may occupy the scene');
    assert.equal(modelState.fallback,'none','Temporary silhouette must not overlap a rendered 3D vessel');
    loadedVessels.push(number);
  }
  // Revisit a cached model and switch quickly: the previous model must be
  // removed and its centering must not accumulate across selections.
  for(const number of [1,9,2,1]){
    await vesselGallery.locator('[data-vaso="'+number+'"]').click();
    await page.waitForFunction(n=>{
      const el=document.querySelector('#lm-vasos3d');
      return el?.dataset.rendered===String(n)&&el?.dataset.modelCount==='1';
    },number,{timeout:15000});
  }
  assert.equal(await vesselGallery.getAttribute('data-rendered'),'1','Rapid re-selection ends at the final requested vessel');
  const canvasSize=await vesselGallery.locator('canvas').evaluate(el=>({width:el.width,height:el.height}));
  assert.ok(canvasSize.width>0&&canvasSize.height>0,'The 3D canvas must have a rendering surface');
  report.threeDimensional={loadedVessels,canvasSize};
  await vesselGallery.screenshot({path:`symbols-proof/${phase}-vessels-3d-390.png`});
  const motionPage=await browser.newPage({viewport:{width:390,height:844}});
  try{
    await motionPage.goto(new URL('/motion.html',url).href,{waitUntil:'networkidle'});
    assert.equal(await motionPage.locator('.lm-site-nav [data-area="motion"][aria-current="page"]').count(),1);
    assert.equal(await motionPage.locator('.lm-site-nav [data-area="laboratorio"][aria-current]').count(),0);
    assert.deepEqual(await motionPage.locator('[data-motion-group]').evaluateAll(sections=>sections.map(s=>({id:s.id,cards:s.querySelectorAll('.motion-card').length}))),[
      {id:'roteiros',cards:1},{id:'assinaturas',cards:4},{id:'transicoes',cards:3}
    ]);
    assert.equal(await motionPage.locator('.motion-card video').count(),8);
    assert.equal(await motionPage.locator('.motion-card a[href$=".json"]').count(),0,'No JSON download links in the manual gallery');
    assert.equal(await motionPage.locator('.motion-card h3').evaluateAll(items=>items.every(el=>getComputedStyle(el).whiteSpace==='nowrap')),true,'Motion titles stay on one line');
    assert.equal(await motionPage.locator('[data-motion-group="assinaturas"] .motion-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1,'Signature motions use one column');
    assert.equal(await motionPage.locator('[data-motion-group="transicoes"] .motion-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),1,'Transitions use one column');
    assert.equal(await motionPage.locator('.motion-status,[data-status]').count(),0);
    assert.equal(await motionPage.locator('video[data-motion-ink][muted][loop][playsinline]:not([controls])').count(),8);
    await motionPage.waitForSelector('.motion-card .motion-click-player');
    assert.equal(await motionPage.locator('.motion-click-player').count(),8);
    assert.equal(await motionPage.locator('.motion-card .motion-ink-toggle').count(),0);
    await motionPage.waitForFunction(()=>{const v=document.querySelector('.motion-card video');const c=v?.parentElement.querySelector('.motion-ink-canvas');return v?.readyState>=2&&c?.width===v.videoWidth&&c?.height===v.videoHeight;});
    const motionFrame=motionPage.locator('.motion-click-player').first();
    await motionFrame.scrollIntoViewIfNeeded();
    await motionPage.waitForFunction(()=>{const v=document.querySelector('.motion-card video');return !v.paused&&v.currentTime>0.1;});
    // Scroll to a guaranteed off-screen position, not to an assumed
    // position near the cover. Avoid smooth scrolling and focused-element
    // scroll restoration after keyboard activation.
    const leaveFrame=async()=>{
      await motionFrame.evaluate(el=>{
        if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
        const r=el.getBoundingClientRect(),root=document.scrollingElement;
        const top=r.top+window.scrollY;
        const target=top>root.scrollHeight-top-r.height?0:root.scrollHeight;
        window.scrollTo({top:target,behavior:'instant'});
      });
      await motionPage.waitForFunction(()=>{
        const r=document.querySelector('.motion-click-player').getBoundingClientRect();
        return r.bottom<=0||r.top>=innerHeight;
      });
    };
    await motionFrame.click();
    await motionPage.waitForFunction(()=>document.querySelector('.motion-card video').paused);
    await leaveFrame();
    await motionFrame.scrollIntoViewIfNeeded();
    assert.equal(await motionFrame.locator('video').evaluate(v=>v.paused),true,'Manual pause survives scrolling');
    await motionFrame.press('Enter');
    await motionPage.waitForFunction(()=>!document.querySelector('.motion-card video').paused);
    await leaveFrame();
    await motionPage.waitForFunction(()=>document.querySelector('.motion-card video').paused);
    await motionFrame.scrollIntoViewIfNeeded();
    await motionPage.waitForFunction(()=>!document.querySelector('.motion-card video').paused);
    await motionFrame.click();
    await motionPage.waitForFunction(()=>document.querySelector('.motion-card video').paused);
    assert.match(await motionPage.locator('main').innerText(),/PRINCÍPIOS DE TRANSFORMAÇÃO/,'Approved transformations are explained');
    for(const width of [1440,390]){
      await motionPage.setViewportSize({width,height:900});
      assert.equal(await motionPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'No Motion document overflow');
      await motionPage.evaluate(()=>document.fonts.ready);
      await motionPage.waitForFunction(()=>[...document.querySelectorAll('.motion-card video')].every(v=>{
        const c=v.parentElement.querySelector('.motion-ink-canvas');
        return v.readyState>=2&&c?.width===v.videoWidth&&c?.height===v.videoHeight;
      }));
      const scaled=await motionPage.locator('.motion-card video').evaluateAll(videos=>videos.map(v=>{
        const f=v.parentElement,c=f.querySelector('.motion-ink-canvas'),r=c.getBoundingClientRect(),b=f.getBoundingClientRect();
        return {id:v.closest('.motion-card').dataset.motionId,upscaled:r.width>v.videoWidth+1||r.height>v.videoHeight+1||b.width>v.videoWidth+1||b.height>v.videoHeight+1};
      }).filter(x=>x.upscaled));
      assert.deepEqual(scaled,[],'Motion never enlarges beyond its native dimensions at '+width);
      const headings=await motionPage.locator('.motion-card h3,.motion-reading h3,.lm-motion-subtitle').evaluateAll(nodes=>nodes.map(el=>{const r=document.createRange();r.selectNodeContents(el);return {text:el.textContent,lines:r.getClientRects().length,overflow:el.scrollWidth-el.clientWidth};}));
      assert.deepEqual(headings.filter(h=>h.lines!==1||h.overflow>1),[],'Subtitles fit on one line at '+width);
      await motionPage.screenshot({path:`symbols-proof/${phase}-motion-gallery-${width}.png`,fullPage:true});
    }
    report.motion={groups:[1,4,3],players:8,statusLabels:false,visibleAutoplay:true,clickPause:true,overlayButtons:false};
  }finally{await motionPage.close();}
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('header.top').count(),0,'Obsolete local navigation removed');
  assert.equal(await page.locator('.lm-site-nav a[data-area="simbolos"][aria-current="page"]').count(),1,
    'Canonical navigation identifies the Symbols chapter');
  for(const file of ['M.svg',...Array.from({length:9},(_,i)=>`vaso_${String(i+1).padStart(2,'0')}.svg`)]) {
    const r=await page.request.get(new URL('/identidade/'+file,url).href);assert.equal(r.status(),200,'Official asset '+file);
  }
  if(process.env.CHECK_EDITOR) {
    await page.setViewportSize({width:1440,height:1000});
    const response=await page.goto(new URL('/editor',url).href,{waitUntil:'networkidle',timeout:60000});assert.equal(response.status(),200,'Editor HTTP 200');
    await page.waitForSelector('.lm-root[aria-busy="false"]',{timeout:60000});
    assert.equal(await page.locator('.lm-state').count(),10,'Editor has M and all nine vessels');
    const button=page.locator('.lm-play');await button.click();await page.waitForTimeout(700);await button.click();
    const time=await page.locator('.lm-track input').inputValue();check(+time>0,'Original editor timeline advances');
    const geometry=await page.locator('.lm-art svg').innerHTML();check(geometry.includes('path'),'Original editor renders SVG');
    await page.screenshot({path:`symbols-proof/${phase}-editor.png`});
    report.editor={loaded:true,states:10,playPause:true,time};
  }
  assert.deepEqual(report.errors,[],'No browser JavaScript errors');
  assert.deepEqual(report.failedRequests,[],'No failed network requests');
  report.passed=true;
} catch(error) {
  report.passed=false;report.failure=error.stack;
  await page.screenshot({path:`symbols-proof/${phase}-failure.png`}).catch(()=>{});
  throw error;
} finally {
  await writeFile(`symbols-proof/${phase}-report.json`,JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));await browser.close();
}
