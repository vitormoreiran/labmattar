import {motionInkPixels as inkPixels,installMotionInk as inkInstall} from './lab-motion-ink.mjs';
import {publishedNavigationCSS,publishedNavigationAssets,mountPublishedPresentation} from './lab-presentation-chrome.mjs';
import {sceneSvg,escapeMarkup as esc} from './lab-scene.mjs';
import {textMotionProfile,installTextEntrances} from './lab-text-motion.mjs';
import {galleryMarkup,galleryWebCSS} from './lab-gallery-model.mjs';
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c');
export async function sectionWebDocument(scenes,project,catalog,fonts,{resource,base64,motionBytes,privateVideoBytes,animatedBackground,animatedBackgroundCSS="",motionInkPixels=inkPixels,installMotionInk=inkInstall,webClip,videoRuntime='',review=false}){
 const images=new Map(),videos={},videoTypes={};
 const navigationAssets={brand:'data:image/svg+xml;base64,'+base64(await resource('/presentation-assets/mattar-published.svg')),...Object.fromEntries(Object.entries(publishedNavigationAssets).map(([key,svg])=>[key,'data:image/svg+xml;base64,'+base64(new TextEncoder().encode(svg))]))};
 for(const section of project.sections){const b=section.background;if(b.mode!=='photo'||b.video||images.has(b.uri))continue;const blob=new Blob([await resource(b.uri)]),url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement('canvas'),scale=Math.min(1,Math.max(...scenes.map(s=>s.outputWidth||1920))/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);images.set(b.uri,canvas.toDataURL('image/jpeg',.93));}finally{URL.revokeObjectURL(url);}}
 for(const id of new Set(scenes.flatMap(s=>s.motions.map(m=>m.assetId)))){const asset=catalog.find(a=>a.id===id);videos[id]=base64(await motionBytes(asset));}
 const privateClips=new Map(scenes.flatMap(scene=>[...(scene.clips||[]),...(scene.backgroundVideo?[scene.backgroundVideo]:[])].map(clip=>[clip.id,clip])));
 let privateTotal=0;
 for(const clip of privateClips.values()){
  if(review&&clip.provider==='mesa')continue;
  const bytes=await privateVideoBytes(clip);privateTotal+=bytes.byteLength;
  if(privateTotal>64*1024*1024)throw Error('Os vídeos privados ultrapassam 64 MB no total.');
  videos['private:'+clip.id]=base64(bytes);videoTypes['private:'+clip.id]=clip.mimeType;
 }
 const fontCss='@font-face{font-family:UniversMattar;src:url(data:font/otf;base64,'+base64(fonts.UniversMattar)+');font-weight:300}@font-face{font-family:PerpetuaMattar;src:url(data:font/ttf;base64,'+base64(fonts.PerpetuaMattar)+');font-weight:300}';
 const groups=project.sections.map(section=>{
  const members=project.pages.map((page,index)=>({page,scene:scenes[index]})).filter(({page})=>page.sectionId===section.id);if(!members.length)return '';
  const first=members[0].scene,b=section.background,color=first.items.find(op=>op.layer==='background'&&op.kind==='rect')?.color||'#181818';
  const hasText=members.some(({scene})=>scene.sectionBackground?.hasText);
  const image=b.video?'<video autoplay muted loop playsinline data-asset="private:'+esc(b.video.id)+'" style="object-position:'+b.focusX+'% '+b.focusY+'%"></video>':b.mode==='photo'?'<img alt="" src="'+images.get(b.uri)+'" style="object-position:'+b.focusX+'% '+b.focusY+'%">':'';
  const pages=members.map(({page,scene})=>{
   const p=page.composition.pages[0],reading=scene.items.filter(op=>op.layer==='reading'),ink=reading.find(op=>op.kind==='text')?.color||(b.mode==='photo'?'white':'#181818');
   const title=p.text.title,lines=title.value.split('\n');
    let wordIndex=0;
    const headings=lines.map((line,index)=>{const base=title.treatment==='perpetua'||title.treatment==='alternada'&&index===Math.min(1,lines.length-1)?'perpetua':'univers';
      const content=(line.match(/\s+|\S+/g)||[]).map(token=>{if(/^\s+$/.test(token))return esc(token);const font=title.wordFonts?.[wordIndex++]||base;return '<span data-text-entrance style="display:inline;font-family:'+(font==='perpetua'?'PerpetuaMattar':'UniversMattar')+';letter-spacing:'+(font==='perpetua'?'0px':'-.025em')+'">'+esc(token)+'</span>';}).join('');
      return '<span class="story-title-line">'+content+'</span>';}).join('');
   const art={...scene,id:scene.id+'-art',items:scene.items.filter(op=>op.layer!=='background'&&op.layer!=='reading'&&op.layer!=='detail'&&op.layer!=='signature'&&op.layer!=='gallery'&&op.layer!=='gallery-caption'&&!op.privateClipId&&!op.layer?.startsWith('video-bg-'))};
   const live=[...scene.motions.map(motion=>{
    const op=scene.items.find(op=>op.motionId===motion.id);
    const label=catalog.find(a=>a.id===motion.assetId)?.title||'Motion';
    return '<video aria-label="'+esc(label)+'" data-motion-ink muted loop playsinline data-asset="'+esc(motion.assetId)+'" style="left:'+op.x/scene.width*100+'%;top:'+op.y/scene.height*100+'%;width:'+op.w/scene.width*100+'%;height:'+op.h/scene.height*100+'%"></video>';
   }),...(scene.clips||[]).map(clip=>webClip(scene,clip,review))].join('');
   const gallery=galleryMarkup(page.gallery,project.imageAssets||[]),hasReading=Boolean(title.value.trim()||p.text.subtitle?.value||(p.text.body.visible&&p.text.body.value.trim()));
   const subtitle=p.text.subtitle?'<h3 class="story-subtitle" data-text-entrance>'+esc(p.text.subtitle.value)+'</h3>':'';
   return '<article class="story-page'+(gallery?' has-gallery':'')+'" data-reading-position="'+esc(p.reading.positionYPercent??50)+'" id="'+esc(page.id)+'" aria-label="'+esc(page.name)+'" style="--ink:'+esc(ink)+';--margin:'+p.surface.marginPercent+'%;--reading:'+p.reading.widthPercent+'%;--title:'+Math.min(9,Math.max(4,7*title.scalePercent/100))+'vw;page:print-'+esc(page.id)+';--print-width:'+scene.width*.75+'pt;--print-height:'+scene.height*.75+'pt"><div class="story-art">'+(scene.backgroundVideo?animatedBackground(scene,scene.backgroundVideo):'')+sceneSvg(art,{motionStills:false})+live+'</div><div class="story-reading"'+(gallery&&!hasReading?' hidden':'')+'><h2>'+headings+'</h2>'+subtitle+(p.text.body.visible?'<p data-text-entrance>'+esc(p.text.body.value)+'</p>':'')+'</div>'+gallery+'<div class="print-art">'+sceneSvg(scene)+'</div></article>';
  }).join('');
  const photoStyle=first.photoVisual?'--photo-effect-filter:'+first.photoVisual.filter.replace(/blur\(([\d.]+)px\)/g,(_,n)=>'blur('+(Number(n)/first.width*100)+'vw)')+';':'';
  const glass=first.photoVisual?.glassStrength&&b.treatment==='blur'?'<div class="photo-glass" style="opacity:'+first.photoVisual.glassStrength+'"></div>':'';
  return '<section class="presentation-section section" data-nav-title="'+esc(section.name)+'" id="'+esc(section.id)+'" aria-label="'+esc(section.name)+'"><div class="section-backdrop '+(b.treatment==='blur'?'blur':'')+'" style="'+esc(photoStyle)+'background:'+esc(color)+';--photo-contrast:'+Number(b.contrastPercent??20)/100+'">'+image+glass+(b.mode==='photo'&&hasText?'<div class="veil"></div>':'')+'</div><div class="section-pages">'+pages+'</div></section>';
 }).join('');
 if(project.signature){navigationAssets.symbols={};for(const slot of Object.values(project.signature.slots)){if(!['symbol','symbol-label'].includes(slot.kind)||navigationAssets.symbols[slot.symbol])continue;navigationAssets.symbols[slot.symbol]='data:image/svg+xml;base64,'+base64(await resource('/identidade/'+slot.symbol));}}
 const navigationConfig={signature:project.signature,assets:navigationAssets,presentationLinks:project.sections.filter(s=>project.pages.some(p=>p.sectionId===s.id)).map(s=>['#'+s.id,s.name])};
 const print=scenes.map(s=>'@page print-'+s.id+'{size:'+s.width*.75+'pt '+s.height*.75+'pt;margin:0}').join('');
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(project.name)+'</title><style>'+fontCss+`
 .story-reading .story-subtitle{margin:0 0 .5em;font:300 clamp(24px,3.3vw,49px)/1.1 UniversMattar,Arial,sans-serif;letter-spacing:-.025em;text-transform:uppercase}
 *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;font-family:UniversMattar,Arial,sans-serif;font-weight:300;color:#181818;background:#f7f6f2}.lm-nav.lm-nav{color:var(--presentation-ink,#f7f6f2)}.presentation-pagination{position:fixed;left:50%;bottom:clamp(20px,3vh,32px);transform:translateX(-50%);z-index:1001;display:flex;align-items:center;gap:18px;color:var(--presentation-ink,#f7f6f2);font-size:13px}.presentation-pagination button{font:inherit;font-size:20px;border:0;background:none;color:inherit;cursor:pointer;padding:8px;min-width:36px;min-height:36px}.presentation-pagination button:disabled{opacity:.3;cursor:default}.presentation-section{position:relative;isolation:isolate;scroll-margin-top:0}.section-backdrop{position:sticky;top:0;height:100svh;margin-bottom:-100svh;overflow:hidden;z-index:-1}.section-backdrop :is(img,video){width:100%;height:100%;object-fit:cover;display:block}.section-backdrop.blur :is(img,video){position:absolute;inset:-7%;width:114%;height:114%;filter:var(--photo-effect-filter,blur(clamp(18px,4.8vw,42px)) brightness(.72) saturate(.86));transform:scale(1.045)}.photo-glass{position:absolute;inset:0;pointer-events:none;background:linear-gradient(to bottom,rgba(255,255,255,.36),rgba(255,255,255,.05) 45%,rgba(255,255,255,0) 75%,rgba(255,255,255,.16))}.veil{position:absolute;inset:0;background:rgba(0,0,0,var(--photo-contrast,.2))}.story-page{position:relative;min-height:100svh;display:flex;align-items:center;padding:clamp(130px,18vh,190px) max(var(--margin),9%) 130px;scroll-margin-top:0;color:var(--ink);overflow:clip}.story-reading{position:relative;z-index:2;width:var(--reading);max-width:1100px}.story-reading h2{font-size:clamp(38px,var(--title),128px);font-weight:300;line-height:1.03;letter-spacing:-.025em;margin:0 0 32px}.story-reading h2>.story-title-line{display:block;overflow-wrap:break-word}.story-reading p{font-size:19px;line-height:1.45;max-width:580px;white-space:pre-wrap;margin:0}.story-art{position:absolute;inset:0;pointer-events:none}.story-art>svg{width:100%;height:100%}.story-art video{position:absolute;object-fit:contain}.print-art{display:none}:focus-visible{outline:2px solid;outline-offset:4px}@media(max-width:760px){.story-page{padding:150px 9% 130px}.story-reading{width:100%}.story-reading h2{font-size:clamp(38px,9vw,70px)}.story-reading p{font-size:17px}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`+galleryWebCSS+animatedBackgroundCSS+`.story-art .bg-video-base,.story-art .bg-video-contrast{display:none}`+print+`@media print{.lm-nav,.presentation-pagination,.section-backdrop,.story-reading,.story-art,.story-gallery{display:none}.presentation-section,.section-pages{display:contents}.story-page.story-page{display:block;padding:0;min-height:0;width:var(--print-width);height:var(--print-height);break-after:page}.story-page:last-child{break-after:page}.print-art{display:block;width:100%;height:100%}.print-art svg{width:100%;height:100%}}`+publishedNavigationCSS+'</style></head><body><nav class="presentation-pagination" aria-label="Páginas da apresentação"><button id="previous" aria-label="Página anterior">←</button><span id="page-count" aria-live="polite">01 / '+String(scenes.length).padStart(2,'0')+'</span><button id="next" aria-label="Próxima página">→</button></nav><main>'+groups+'</main>'+(review?'':'<script type="application/json" id="project">'+json(project)+'</script>')+'<script type="application/json" id="clips">'+json(videos)+'</script><script type="application/json" id="video-types">'+json(videoTypes)+'</script><script>('+installTextEntrances.toString()+')('+json(textMotionProfile)+');('+mountPublishedPresentation.toString()+')('+json(navigationConfig)+');('+sectionNavigation.toString()+')();('+installMotionInk.toString()+')(document,'+motionInkPixels.toString()+');'+videoRuntime+'</script></body></html>';
}
export function sectionNavigation(){
 const pages=[...document.querySelectorAll('.story-page')];let current=0;
 // Each page owns its reading position. Move the title/body group as one
 // unit; leave its line spacing, internal gap and the fixed corners intact.
 function alignReading(){for(const page of pages){
  const copy=page.querySelector('.story-reading');if(!copy)continue;if(page.classList.contains('has-gallery')){copy.style.top='';continue;}
  const style=getComputedStyle(page),position=Number(page.dataset.readingPosition??50);
  const room=Math.max(0,page.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-copy.offsetHeight);
  copy.style.top=((position/100-.5)*room)+'px';
 }}
 const readingObserver=new ResizeObserver(alignReading);
 for(const page of pages){readingObserver.observe(page);const copy=page.querySelector('.story-reading');if(copy)readingObserver.observe(copy);}
 alignReading();document.fonts?.ready.then(alignReading);
 function update(){const active=pages[current];document.getElementById('page-count').textContent=String(current+1).padStart(2,'0')+' / '+String(pages.length).padStart(2,'0');document.getElementById('previous').disabled=current===0;document.getElementById('next').disabled=current===pages.length-1;document.documentElement.style.setProperty('--presentation-ink',getComputedStyle(active).getPropertyValue('--ink'));requestAnimationFrame(()=>window.dispatchEvent(new Event('scroll')));}
 const show=index=>pages[Math.max(0,Math.min(index,pages.length-1))].scrollIntoView({block:'start'});
 document.getElementById('next').onclick=()=>show(current+1);document.getElementById('previous').onclick=()=>show(current-1);
 let scrollFrame=0;
 function locatePage(){scrollFrame=0;const middle=innerHeight*.5;let chosen=pages.findIndex(page=>{const r=page.getBoundingClientRect();return r.top<=middle&&r.bottom>middle;});if(chosen<0)chosen=0;if(chosen!==current){current=chosen;update();}}
 const schedulePage=()=>{if(!scrollFrame)scrollFrame=requestAnimationFrame(locatePage);};
 addEventListener('scroll',schedulePage,{passive:true});addEventListener('resize',schedulePage,{passive:true});
 for(const page of pages)readingObserver.observe(page);update();schedulePage();
 const clips=JSON.parse(document.getElementById('clips').textContent),types=JSON.parse(document.getElementById('video-types')?.textContent||'{}'),urls={};for(const[id,value]of Object.entries(clips))urls[id]=/^assets\/[a-f0-9]{64}\.(mp4|webm|mov)$/.test(value)?new URL(value,location.href).href:URL.createObjectURL(new Blob([Uint8Array.from(atob(value),c=>c.charCodeAt(0))],{type:types[id]||'video/mp4'}));document.querySelectorAll('video[data-asset]').forEach(video=>{video.src=urls[video.dataset.asset];if(!video.controls&&!video.closest('.matrix-video,[data-page-video]')){video.muted=true;if(!video.hasAttribute('data-motion-ink'))video.play().catch(()=>{});}});
 document.addEventListener('keydown',event=>{if(document.documentElement.classList.contains('lm-guide-open')||event.target.closest('.lm-nav,input,textarea,select,video,[contenteditable=true]'))return;if(['ArrowRight','PageDown'].includes(event.key)){event.preventDefault();show(current+1);}if(['ArrowLeft','PageUp'].includes(event.key)){event.preventDefault();show(current-1);}});
}
