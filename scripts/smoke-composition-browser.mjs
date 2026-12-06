import {chromium} from "playwright";
import {readFileSync} from "node:fs";
import {selectInspectorModule} from './studio-test-controls.mjs';

const url=process.env.COMPOSITION_URL||"http://127.0.0.1:8765/compor.html";
const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
const assert=(v,m)=>{if(!v)throw Error(m)};

async function choose(group,value){
  const module={format:"superficie",background:"fundo",color:"fundo",inkColor:"texto",mContent:"m",
    marker:"m",markerFocus:"m",mPresentation:"m",photo:"fundo",type:"texto",bodyMode:"texto"}[group];
  if(module&&await page.locator("body").evaluate(el=>el.classList.contains("lm-studio-open")))
    await selectInspectorModule(page,module,{fine:true});
  if(group==="mContent"||group==="mPresentation"){
    if(group==="mPresentation"){
      if(await page.locator('#labMContent').inputValue()==='off'){
        await page.locator('#labMContent').evaluate(el=>{
          el.value=document.getElementById('labBackground').value==='photo'?'photo':'solid';
          el.dispatchEvent(new Event('change',{bubbles:true}));
        });
      }
      await page.locator('#labMScale').fill(value==='completo'?'100':'30');
    }else{
      await page.locator('#labMContent').evaluate((el,v)=>{
        el.value=v;
        el.dispatchEvent(new Event('change',{bubbles:true}));
      },value);
    }
    await page.waitForTimeout(80);return;
  }
  if(group==="marker"||group==="markerFocus"){
    const id=group==="marker"?"labMarker":"labMarkerFocus";
    await page.locator("#"+id).evaluate((input,value)=>{
      input.value=value;
      input.dispatchEvent(new Event("change",{bubbles:true}));
    },value);
    await page.waitForTimeout(80);
    return;
  }
  await page.locator('[data-lab-choice="'+group+'"][data-value="'+value+'"]').click();
  await page.waitForTimeout(80);
}

try{
  await page.goto(url,{waitUntil:"load",timeout:60000});
  await page.evaluate(()=>document.fonts.ready);
  const landing=await page.request.get(new URL("/laboratorio.html",url).href);
  const landingHtml=await landing.text();
  const identity=JSON.parse(readFileSync(new URL("../design/identity-system.json",import.meta.url),"utf8"));
  const labSection=identity.sections.find(section=>section.id==="laboratory");
  const landingPage=await browser.newPage();
  await landingPage.goto(new URL("/laboratorio.html",url).href,{waitUntil:"load",timeout:60000});
  const entryLinks=await landingPage.locator("main .lm-lab-tool-action").evaluateAll(links=>links.map(link=>link.getAttribute("href")));
  assert(landing.status()===200 &&
    entryLinks.length===1 && entryLinks[0]===labSection.workspacePreview &&
    await landingPage.locator("main a[href='/motion/matriz/index.html'], main a[href='/montar.html'], main a[href^='/assinatura-email.html'], main a[href^='/editor/']").count()===0 &&
    !landingHtml.includes('id="labArtboard"'),
    "Laboratory must expose one canonical Mesa Unificada entry without embedding Compor or competing legacy tools");
  await landingPage.close();
  const standalone=await page.request.get(new URL("/compor.html",url).href);
  assert(standalone.status()===200 &&
    (await standalone.text()).includes('id="labAcervo"'),
    "Compor must remain independent and preserve connected media library");
  const manual=await page.request.get(new URL("/composicao.html",url).href);
  assert(manual.status()===200,"Construction chapter must be available");
  const manualHtml=await manual.text();
  assert(manualHtml.includes('id="construcao"')&&manualHtml.includes('href="/laboratorio.html"'),"Composition must teach construction and link to the Laboratory");
  assert(!manualHtml.includes('id="labArtboard"'),"Laboratory controls must not be embedded in Composition");

  assert(await page.locator("[data-lab-preset]").count()===0,
    "Composition presets must not define separate composition types");
  assert(await page.locator(".lm-inspector-tabs").count()===0,
    "Contextual tabs must not divide the single composition");
  assert(await page.locator(".lm-composition-module-index").count()===1,
    "Unified composition module index is missing");
  assert(await page.locator("#labPanel-pagina").isVisible()&&
         await page.locator("#labPanel-texto").isVisible()&&
         await page.locator("#labPanel-imagem").isVisible(),
    "Surface, text, background and M functions must remain visible in one composition");

  assert(await page.locator("#labBackground").count()===1&&
         await page.locator("#labMContent").count()===1,
    "Background and M must have independent controls");

  // This color/contrast study explicitly starts without a photographic M.
  await choose("mContent","off");
  const officialTones=["neutral","white","black","beige","green","red","blue","brown"];
  const groundOptions=await page.locator("#labColor option").evaluateAll(options=>options.map(option=>option.value));
  const inkOptions=await page.locator("#labInkColor option").evaluateAll(options=>options.map(option=>option.value));
  assert(JSON.stringify(groundOptions)===JSON.stringify(officialTones),
    "Background palette must use only approved manual colors, white and black");
  assert(JSON.stringify(inkOptions)===JSON.stringify(["auto",...officialTones]),
    "Text palette must match the background palette plus automatic contrast");
  await choose("color","black");await choose("inkColor","white");
  let colors=await page.locator("#labArtboard").evaluate(board=>({
    bg:getComputedStyle(board).backgroundColor,
    ink:getComputedStyle(board.querySelector("#labRenderedTitle")).color,
    detail:getComputedStyle(board.querySelector("#labSignatureLayer")).color
  }));
  assert(colors.bg==="rgb(24, 24, 24)"&&colors.ink==="rgb(255, 255, 255)"&&
    colors.detail==="rgb(255, 255, 255)","White text must appear over black across text roles: "+JSON.stringify(colors));
  const inkDocument=await page.evaluate(()=>window.LabPages.create());
  assert(inkDocument.pages[0].composition.pages[0].text.inkColor==="white"&&
    inkDocument.pages[0].composition.pages[0].surface.color==="black",
    "Text and background colors must persist independently");
  await choose("inkColor","black");
  assert(await page.locator("#labInkContrast").getAttribute("data-contrast")==="warning",
    "Low contrast combinations must be explained, not silently recolored");
  await choose("inkColor","auto");await choose("color","neutral");
  colors=await page.locator("#labArtboard").evaluate(board=>({
    bg:getComputedStyle(board).backgroundColor,
    ink:getComputedStyle(board.querySelector("#labRenderedTitle")).color
  }));
  assert(colors.bg==="rgb(247, 246, 242)"&&colors.ink==="rgb(24, 24, 24)",
    "Automatic text contrast must preserve the official paper/ink baseline");

  await choose("background","photo");
  await choose("inkColor","red");
  assert(await page.locator("#labRenderedTitle").evaluate(el=>getComputedStyle(el).color)==="rgb(226, 46, 36)",
    "Explicit text color must remain available over photographs and videos");
  await choose("inkColor","auto");
  await choose("mContent","photo");
  await page.locator("#labMScale").fill("60");
  await choose("marker","both");
  assert(await page.locator('[data-lab-choice="mContent"][data-value="solid"]').isVisible(),
    "M de cor deve ser uma opção visível também sobre fotografia");
  assert(await page.locator("#labMContent option[value=solid]").isEnabled(),
    "O material de cor não pode depender do tipo de fundo");
  const photograph=async()=>page.locator("#labArtboard").evaluate(board=>{
    const ambient=board.querySelector("#labAmbientPhoto");
    const overlay=board.querySelector("#labMarkerPhotoLayer");
    const marker=board.querySelector("#labMarkerPhoto");
    const shape=board.querySelector(".lm-lab-m-marker-top");
    return {background:board.dataset.background,backdrop:board.dataset.backdrop,
      content:board.dataset.mContent,focus:board.dataset.markerFocus,
      marked:board.dataset.markerBlur,source:ambient.getAttribute("src"),
      overlaySource:marker.getAttribute("src"),
      ambientFilter:getComputedStyle(ambient).filter,
      overlayFilter:getComputedStyle(marker).filter,
      overlayDisplay:getComputedStyle(overlay).display,
      colorMarkerVisible:getComputedStyle(board.querySelector("#labMMarkers")).visibility,
      mask:getComputedStyle(overlay).webkitMaskImage||getComputedStyle(overlay).maskImage,
      vector:shape.querySelector("path").getAttribute("d"),
      focused:getComputedStyle(ambient).objectPosition===getComputedStyle(marker).objectPosition};
  });
  let photo=await photograph();
  assert(photo.background==="photo"&&photo.backdrop==="photo"&&photo.content==="photo"&&
         photo.marked==="true"&&photo.focus==="blur"&&
         photo.overlayDisplay!=="none"&&photo.overlayFilter.includes("blur(")&&
         !photo.ambientFilter.includes("blur(")&&photo.colorMarkerVisible==="hidden"&&
         photo.mask.includes("data:image/svg")&&photo.source===photo.overlaySource&&photo.focused,
    "O marcador deve recortar blur sobre a mesma fotografia nítida: "+JSON.stringify(photo));
  await page.locator("#labArtboard").screenshot({path:"laboratorio-marcadores-blur-foto.png"});

  await choose("markerFocus","sharp");
  photo=await photograph();
  assert(photo.backdrop==="blur"&&photo.focus==="sharp"&&photo.ambientFilter.includes("blur(")&&
         !photo.overlayFilter.includes("blur(")&&photo.source===photo.overlaySource,
    "A inversão deve manter os marcadores nítidos e o restante desfocado: "+JSON.stringify(photo));
  await page.locator("#labArtboard").screenshot({path:"laboratorio-marcadores-nitidos-foto.png"});

  for(const which of ["top","bottom","both"]){
    await choose("marker",which);
    const mask=await page.locator("#labMarkerPhotoLayer").evaluate(el=>getComputedStyle(el).webkitMaskImage);
    assert(mask.includes("data:image/svg"),"Cada marcador deve usar máscara vetorial real: "+which);
  }
  await choose("marker","none");
  photo=await photograph();
  assert(photo.marked==="false"&&photo.overlayDisplay==="none"&&photo.backdrop==="blur",
    "Desativar marcadores restaura M fotográfico nítido sobre fundo desfocado");

  await choose("background","color");
  await choose("mContent","off");
  assert(await page.locator("#labMContentField").isHidden(),
    "Sem M deve ocultar opções de material que ainda não se aplicam");
  await choose("mPresentation","elemento");
  assert(await page.locator("#labMContent option[value=solid]").isEnabled(),
    "M sólido deve permanecer disponível nas composições de cor");
  await choose("mContent","solid");
  const color=await page.locator("#labArtboard").evaluate(board=>({
    effective:board.dataset.background,content:board.dataset.mContent,
    photo:getComputedStyle(board.querySelector(".lm-lab-photo-ambient")).display,
    mVisible:getComputedStyle(board.querySelector("#labMask")).display!=="none"&&board.querySelector("#labMask").getBoundingClientRect().width>0
  }));
  assert(color.effective==="color"&&color.content==="solid"&&color.photo==="none"&&color.mVisible,
    "Composição de cor permite M sólido sem introduzir fotografia");

  // Cor do M continua independente mesmo quando a superfície troca para foto.
  await choose("background","photo");
  assert((await page.locator("#labArtboard").getAttribute("data-m-content"))==="solid",
    "M sólido deve permanecer sólido quando o fundo muda para fotografia");
  await choose("mContent","photo");
  await choose("marker","top");
  await choose("mContent","off");
  photo=await photograph();
  assert(photo.background==="photo"&&photo.marked==="true"&&photo.overlayDisplay!=="none",
    "Marcadores sem M central também precisam recortar a fotografia");
  await choose("marker","none");
  photo=await photograph();
  assert(photo.backdrop==="photo"&&photo.overlayDisplay==="none"&&
         !photo.ambientFilter.includes("blur("),
    "Sem M e sem marcadores, a fotografia deve ser nítida");

  const legacy=await browser.newPage();
  await legacy.goto(new URL("/composicao.html?studio=1#laboratorio",url).href,{waitUntil:"load",timeout:60000});
  assert(new URL(legacy.url()).pathname==="/compor.html",
    "Old composition editor links must reopen the independent Laboratory");
  assert(await legacy.locator("body").evaluate(el=>el.classList.contains("lm-studio-open")),
    "Legacy editor links must retain focused mode");
  await legacy.close();
  const constructionPage=await browser.newPage({viewport:{width:1440,height:900}});
  constructionPage.on("pageerror",e=>errors.push("Construction: "+e.message));
  await constructionPage.goto(new URL("/composicao.html",url).href,{waitUntil:"load",timeout:60000});
  await constructionPage.evaluate(()=>document.fonts.ready);
  assert(await constructionPage.locator("main .lm-case-controls,[data-case-step],[data-case-format],[data-case-view],[data-case-contrast]").count()===0,"Composition is a static manual, not an editor");
  assert(await constructionPage.locator('#caseFrame[data-m-presentation="completo"]').count()===1,"Expanded M proof required");
  assert(await constructionPage.locator(".lm-case-static[data-step=campo]").count()>0,"Original photographic field required");
  assert(await constructionPage.locator('.lm-case-static[data-step=mascara][data-m-presentation=elemento]').count()>0,"Integral M proof required");
  assert(await constructionPage.locator(".lm-motion-applied figure").count()===4,"Composition must demonstrate four motion applications");
  assert(await constructionPage.locator(".lm-proposal-series .spec.a4").count()===3,"Proposal must contain three complete A4 pages");
  assert(await constructionPage.locator('[src*="BOXDOSENTIR-64.jpg"],[style*="BOXDOSENTIR-64.jpg"]').count()===0,"Composition must not use the superseded perfume photograph");
  const contrasts=await constructionPage.locator(".lm-case-short").evaluateAll(frames=>frames.map(f=>f.style.getPropertyValue("--case-contrast-opacity")));
  assert.deepEqual(contrasts,["0","0.4","0.8"],"Static contrast comparison preserves 0%, 40%, and 80%");
  for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:640}]){
    await constructionPage.setViewportSize(viewport);
    const proofs=await constructionPage.locator(".lm-case-static,.lm-final-format").evaluateAll(frames=>frames.map(f=>{
      const r=f.getBoundingClientRect();
      return {width:r.width,height:r.height,right:r.right,left:r.left,viewport:document.documentElement.clientWidth,ratio:f.classList.contains("lm-format-vertical")?9/16:f.classList.contains("lm-format-square")?1:16/9};
    }));
    for(const p of proofs){
      assert(p.width>0&&p.height>0&&p.left>=-2&&p.right<=p.viewport+2,"Composition proof must fit the viewport: "+JSON.stringify(p));
      assert(Math.abs(p.width/p.height-p.ratio)<.04,"Composition proof must retain its format: "+JSON.stringify(p));
    }
    await constructionPage.screenshot({path:"composition-manual-"+viewport.width+".png",fullPage:true});
  }
  await constructionPage.close();
  assert(errors.length===0,"Browser errors: "+errors.join(" / "));
  console.log("LABMATTAR unified composition browser OK");
}finally{
  await browser.close();
}
