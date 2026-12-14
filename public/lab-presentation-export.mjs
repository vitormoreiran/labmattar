import {motionInkPixels,installMotionInk} from './lab-motion-ink.mjs';
import {sectionWebDocument} from './lab-section-web.mjs';
import {storyWebDocument} from './lab-story-web.mjs';
import {sceneSvg,escapeMarkup as esc} from './lab-scene.mjs';
import {paperSizePoints,vectorTransform} from './lab-geometry.mjs';
import {isMatrixTransition} from './lab-sequence.mjs';
import {libraryVideoURL,portfolioVideoURL} from './mesa-editor/acervo-reference.mjs';
const bytesCache=new Map(),frameCache=new Map();
export async function resource(path){
  if(!bytesCache.has(path))bytesCache.set(path,(async()=>{
    const response=await fetch(path,{credentials:'same-origin'});
    if(!response.ok)throw Error('Recurso indisponível: '+path);
    return new Uint8Array(await response.arrayBuffer());
  })());
  try{return await bytesCache.get(path);}catch(error){bytesCache.delete(path);throw error;}
}
function base64(bytes){
  let text='';for(let n=0;n<bytes.length;n+=32768)text+=String.fromCharCode(...bytes.subarray(n,n+32768));
  return btoa(text);
}
export async function officialFonts(){
  return {UniversMattar:await resource('/fonts/univers-lt-std-45-light.otf'),
    PerpetuaMattar:await resource('/fonts/perpetua-titling-light.ttf')};
}
const verifiedMotions=new Map();
async function motionBytes(asset){
  if(!verifiedMotions.has(asset.sha256))verifiedMotions.set(asset.sha256,(async()=>{
    const bytes=await resource(asset.video);const digest=await crypto.subtle.digest('SHA-256',bytes);
    const hash=[...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
    if(hash!==asset.sha256)throw Error('O motion não corresponde à versão registrada. Atualize o acervo.');
    return bytes;
  })());try{return await verifiedMotions.get(asset.sha256);}catch(error){verifiedMotions.delete(asset.sha256);throw error;}
}
export async function motionFrame(asset,seconds){
  const key=asset.sha256+':'+seconds;
  if(frameCache.size>=32)frameCache.delete(frameCache.keys().next().value);
  if(!frameCache.has(key))frameCache.set(key,(async()=>{
    const video=document.createElement('video');video.muted=true;video.preload='auto';video.playsInline=true;
    const ready=new Promise((resolve,reject)=>{
      video.addEventListener('loadeddata',resolve,{once:true});
      video.addEventListener('error',()=>reject(Error('Motion indisponível: '+asset.title)),{once:true});
    });
    const objectUrl=URL.createObjectURL(new Blob([await motionBytes(asset)],{type:'video/mp4'}));
    try{video.src=objectUrl;await ready;
    const time=Math.max(0,Math.min(seconds,video.duration-1/30));
    if(time>0){
      const seeked=new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('O quadro do motion não carregou.')),15000);
        video.addEventListener('seeked',()=>{clearTimeout(timer);resolve();},{once:true});
      });video.currentTime=time;await seeked;
    }
    const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0);const frame=ctx.getImageData(0,0,canvas.width,canvas.height);motionInkPixels(frame.data);ctx.putImageData(frame,0,0);
    return canvas.toDataURL('image/png');
    }finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(objectUrl);}
  })());
  try{return await frameCache.get(key);}catch(error){frameCache.delete(key);throw error;}
}
export function download(blob,name){
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const MAX_PRIVATE_VIDEO_BYTES=32*1024*1024;
async function privateVideoBytes(clip){
  if(clip.provider==='local'){
    const blob=await window.LabAcervo?.localVideoBlob?.(clip.fileId);
    if(!blob)throw Error('Vídeo local não encontrado neste navegador: '+clip.name);
    if(blob.size>MAX_PRIVATE_VIDEO_BYTES)
      throw Error('O vídeo '+clip.name+' é maior que 32 MB. Exporte uma versão otimizada para HTML offline.');
    return new Uint8Array(await blob.arrayBuffer());
  }
  const path=clip.provider==='mesa'?portfolioVideoURL(clip.fileId):
    clip.provider==='mesa-library'?libraryVideoURL(clip.fileId):clip.provider==='public'?
    '/api/acervo/public-media?project='+encodeURIComponent(clip.projectId)+'&id='+encodeURIComponent(clip.fileId):
    '/api/acervo/media?provider='+clip.provider+'&id='+encodeURIComponent(clip.fileId);
  const response=await fetch(path,{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw Error('Vídeo privado indisponível: '+clip.name+'. Reconecte o acervo.');
  const size=Number(response.headers.get('content-length')||0);
  if(size>MAX_PRIVATE_VIDEO_BYTES){
    await response.body?.cancel();
    throw Error('O vídeo '+clip.name+' é maior que 32 MB. Ele funciona no editor, mas a exportação HTML offline precisa de uma versão otimizada ou de hospedagem autorizada.');
  }
  const chunks=[];let total=0;
  const reader=response.body?.getReader();
  if(!reader)throw Error('Não foi possível ler o vídeo privado: '+clip.name);
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>MAX_PRIVATE_VIDEO_BYTES){
        await reader.cancel();
        throw Error('O vídeo '+clip.name+' excede 32 MB para HTML offline. Use uma versão otimizada.');
      }
      chunks.push(value);
    }
  }finally{try{reader.releaseLock();}catch{}}
  const result=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
  return result;
}

function maskData(xml){
  return 'data:image/svg+xml;base64,'+base64(new TextEncoder().encode(xml));
}
function clipMask(clip){
  const [vx,vy,vw,vh]=clip.viewBox;
  return maskData('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[vx,vy,vw,vh].join(' ')+'">'+
    clip.paths.map(path=>'<path fill="white" d="'+esc(path.d)+'"/>').join('')+'</svg>');
}
function markerMask(scene,groups){
  const paths=groups.map(group=>{
    const clip=group.clip,{scale,x,y}=vectorTransform(clip);
    return '<g transform="translate('+x+' '+y+') scale('+scale+')">'+
      clip.paths.map(path=>'<path fill="white" d="'+esc(path.d)+'"/>').join('')+'</g>';
  }).join('');
  return maskData('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+scene.width+' '+scene.height+'">'+paths+'</svg>');
}
function animatedBackground(scene,video){
  if(!scene.videoVisual)throw Error('Quadro de vídeo de fundo indisponível para exportação.');
  const v=scene.videoVisual,source='private:'+esc(video.id),pos=v.focusX+'% '+v.focusY+'%';
  const backdrop=v.backdrop==='blur'?' is-blurred':'',marker=v.markerFocus==='blur'?' is-blurred':'';
  const visual=v.photoVisual;
  const effectStyle=filter=>visual?'filter:'+esc(filter.replace(/blur\(([\d.]+)px\)/g,(_,n)=>'blur('+(Number(n)/scene.width*100)+'cqw)'))+';':'';
  const sheen='<div class="bg-photo-glass" style="opacity:'+Number(visual?.glassStrength||0)+'"></div>';
  const parts=[
    '<video autoplay muted loop playsinline class="bg-video-base'+backdrop+'" data-asset="'+source+'" style="'+effectStyle(visual?.filter||'none')+'object-position:'+pos+'"></video>'+ (v.backdrop==='blur'?sheen:''),
    '<div class="bg-video-contrast" style="opacity:'+(v.contrast?1:0)+'"></div>'
  ];
  const m=scene.items.find(op=>op.layer==='video-bg-m');
  if(m){
    const b=m.clip.box;
    parts.push('<div class="bg-video-m" style="left:'+(b.x/scene.width*100)+'%;top:'+(b.y/scene.height*100)+'%;width:'+(b.w/scene.width*100)+'%;height:'+(b.h/scene.height*100)+'%;-webkit-mask-image:url('+clipMask(m.clip)+');mask-image:url('+clipMask(m.clip)+')">'+
      '<video autoplay muted loop playsinline data-asset="'+source+'" style="object-position:'+pos+'"></video>'+
      (v.mContrast?'<div class="bg-video-m-contrast"></div>':'')+'</div>');
  }
  const markers=scene.items.filter(op=>op.layer==='video-bg-marker');
  if(markers.length){
    const mask=markerMask(scene,markers);
    parts.push('<div class="bg-video-markers" style="-webkit-mask-image:url('+mask+');mask-image:url('+mask+'")>'+
      '<video autoplay muted loop playsinline class="bg-video-marker'+marker+'" data-asset="'+source+'" style="'+effectStyle(visual?.markerFilter||'none')+'object-position:'+pos+'"></video>'+(v.markerFocus==='blur'?sheen:'')+'</div>');
  }
  return '<div class="animated-background" aria-hidden="true" style="--photo-contrast:'+Number(v.contrastOpacity??.2)+'">'+parts.join('')+'</div>';
}

export const animatedBackgroundCSS=".bg-photo-glass{position:absolute;inset:0;pointer-events:none;background:linear-gradient(to bottom,rgba(255,255,255,.36),rgba(255,255,255,.05) 45%,rgba(255,255,255,0) 75%,rgba(255,255,255,.16))}\n:is(.page-art,.story-art) .animated-background{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}\n:is(.page-art,.story-art) .animated-background video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;max-width:none}\n:is(.page-art,.story-art) .animated-background .is-blurred{inset:-7%;width:114%;height:114%;filter:blur(clamp(18px,4.8cqw,42px)) brightness(.72) saturate(.86);transform:scale(1.045)}\n:is(.page-art,.story-art) .bg-video-contrast,:is(.page-art,.story-art) .bg-video-m-contrast{position:absolute;inset:0;background:rgba(0,0,0,var(--photo-contrast,.2));pointer-events:none}\n:is(.page-art,.story-art) .bg-video-contrast{z-index:1}\n:is(.page-art,.story-art) .bg-video-m{position:absolute;z-index:2;overflow:hidden;-webkit-mask-position:center;mask-position:center;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;filter:drop-shadow(0 2px 10px rgba(0,0,0,.08))}\n:is(.page-art,.story-art) .bg-video-m-contrast{z-index:1}\n:is(.page-art,.story-art) .bg-video-markers{position:absolute;inset:0;z-index:3;-webkit-mask-position:center;mask-position:center;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}";

const portfolioVideoCSS=`.portfolio-video{position:absolute;z-index:2;pointer-events:auto;overflow:hidden}
.page-art[data-video-background]>.portfolio-video{z-index:4}
.portfolio-video video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:auto}
.portfolio-video[data-page-video],.portfolio-video[data-page-video] video:not([controls]){pointer-events:none}
.portfolio-video[data-page-video]:not([data-blend=normal]){z-index:auto!important}
.portfolio-video[data-page-video] video{z-index:2}
.portfolio-video[data-page-video] .portfolio-video-error{z-index:3}
.page-art[data-video-background]>.portfolio-video[data-page-video] video{z-index:4}
.page-art[data-video-background]>.portfolio-video[data-page-video] .portfolio-video-error{z-index:5}
.portfolio-video[data-page-video][data-blend=multiply] video{mix-blend-mode:multiply}
.portfolio-video[data-page-video][data-blend=screen] video{mix-blend-mode:screen}
.portfolio-video-play,.portfolio-video-error{position:absolute;left:50%;transform:translate(-50%,-50%);padding:10px 16px;border-radius:22px;background:#171714e8;color:#fff;font:inherit;font-size:14px;text-align:center}
.portfolio-video-play{top:50%;min-height:44px;border:1px solid #fff6;cursor:pointer;white-space:nowrap}
.portfolio-video-error{top:74%;width:max-content;max-width:90%}
.matrix-video .portfolio-video-play{inset:auto clamp(10px,2vw,24px) clamp(10px,2vw,24px) auto;transform:none;border-radius:3px;background:#181818d9}
.matrix-video[data-blend]{z-index:auto!important}
.matrix-video[data-blend] video{z-index:2;pointer-events:none}
.matrix-video[data-blend] :is(button,[role=status]){z-index:3}
.matrix-video[data-blend=multiply] video{mix-blend-mode:multiply}
.matrix-video[data-blend=screen] video{mix-blend-mode:screen;filter:invert(1)}
.matrix-video .portfolio-video-play:focus-visible{outline:2px solid #fff;outline-offset:3px}
@media(max-width:640px){
  .matrix-video .portfolio-video-play{display:grid;place-items:center;width:44px;padding:0}
  .matrix-video .portfolio-video-play span{display:none}
  .matrix-video .portfolio-video-play::before{content:'';width:12px;height:14px;background:currentColor;clip-path:polygon(0 0,100% 50%,0 100%)}
  .matrix-video .portfolio-video-play[data-playing]::before{clip-path:none;background:linear-gradient(to right,currentColor 33%,transparent 33% 67%,currentColor 67%)}
}
.portfolio-video [hidden]{display:none}@media print{.portfolio-video{display:none}}`;

function bindPortfolioVideos(){
  for(const wrapper of document.querySelectorAll('.portfolio-video')){
    const video=wrapper.querySelector('video'),play=wrapper.querySelector('button'),feedback=wrapper.querySelector('[role=status]');
    if(wrapper.hasAttribute('data-page-video')){
      const autoplay=wrapper.hasAttribute('data-autoplay'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
      const storyFrame=wrapper.closest('[data-native-page]');
      let visible=typeof IntersectionObserver!=='function',active=false;
      function syncPageVideo(){
        const entering=visible&&getComputedStyle(wrapper).visibility==='visible';
        if(entering===active)return;
        active=entering;
        if(!active){video.pause();return;}
        if(autoplay&&!reduced.matches){
          if(video.ended)video.currentTime=0;
          video.play().catch(()=>{if(active&&video.error)feedback.hidden=false;});
        }
      }
      if(typeof IntersectionObserver==='function'){
        const observer=new IntersectionObserver(entries=>{
          visible=entries.at(-1).intersectionRatio>=.55;
          syncPageVideo();
        },{threshold:.55});
        observer.observe(wrapper);
      }
      if(storyFrame)new MutationObserver(syncPageVideo).observe(storyFrame,{attributes:true,attributeFilter:['style','hidden']});
      reduced.addEventListener('change',()=>{
        if(!autoplay)return;
        if(reduced.matches)video.pause();
        else {active=false;syncPageVideo();}
      });
      video.addEventListener('error',()=>{feedback.hidden=false;});
      syncPageVideo();
      continue;
    }
    const transition=wrapper.classList.contains('matrix-video');
    const autoplay=wrapper.hasAttribute('data-autoplay');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let needsManual=autoplay&&reduced.matches;
    function sync(){
      play.hidden=transition?wrapper.hasAttribute('data-no-controls')&&!needsManual:!video.paused;
      if(transition){
        const label=video.ended?'Rever animação':video.paused?'Reproduzir animação':'Pausar animação';
        play.setAttribute('aria-label',label);
        play.querySelector('span').textContent=label;
        play.toggleAttribute('data-playing',!video.paused);
      }
    }
    sync();
    play.onclick=async()=>{
      feedback.hidden=true;
      if(transition&&!video.paused){video.pause();return;}
      if(video.ended)video.currentTime=0;
      try{await video.play();}catch{feedback.hidden=false;}
    };
    video.addEventListener('play',()=>{
      if(!transition&&document.activeElement===play)video.focus();
      sync();
    });
    video.addEventListener('pause',sync);
    video.addEventListener('ended',sync);
    if(transition&&typeof IntersectionObserver==='function'){
      let visible=false;
      async function start(){
        if(!visible||!autoplay||reduced.matches)return;
        if(video.ended)video.currentTime=0;
        try{await video.play();}
        catch{if(visible){needsManual=true;sync();}}
      }
      const visibility=new IntersectionObserver(entries=>{
        visible=entries.at(-1).intersectionRatio>=.55;
        if(visible)start();else video.pause();
      },{threshold:.55});
      visibility.observe(wrapper);
      reduced.addEventListener('change',()=>{
        needsManual=autoplay&&reduced.matches;
        if(reduced.matches)video.pause();else start();
        sync();
      });
    }
    video.addEventListener('error',()=>{feedback.hidden=false;});
  }
}

function webClip(scene,clip,review){
  const frame=scene.items.find(item=>item.privateClipId===clip.id);
  if(!frame)throw Error('Quadro de vídeo não encontrado: '+clip.name);
  const position=`left:${frame.x/scene.width*100}%;top:${frame.y/scene.height*100}%;width:${frame.w/scene.width*100}%;height:${frame.h/scene.height*100}%`;
  if(clip.playback){
    const {autoplay,loop,controls,blend}=clip.playback;
    const source=review&&clip.provider==='mesa'?`src="${esc(portfolioVideoURL(clip.fileId))}"`:`data-asset="private:${esc(clip.id)}"`;
    return `<div class="portfolio-video" data-page-video data-blend="${esc(blend)}"${autoplay?' data-autoplay':''} style="${position}"><video ${autoplay?' muted':''}${loop?' loop':''}${controls?' controls tabindex="0"':''} playsinline preload="metadata" aria-label="${esc(clip.name)}" ${source} poster="${esc(frame.source)}"></video><span class="portfolio-video-error" role="status" hidden>Não foi possível reproduzir o vídeo.</span></div>`;
  }
  if(!['mesa','mesa-library'].includes(clip.provider))return `<video autoplay muted loop playsinline data-asset="private:${esc(clip.id)}" style="${position}" aria-hidden="true"></video>`;
  const source=review&&clip.provider==='mesa'?`src="${esc(portfolioVideoURL(clip.fileId))}"`:`data-asset="private:${esc(clip.id)}"`;
  const transition=isMatrixTransition(clip);
  const matrix=clip.matrix;
  const settings=matrix?` data-blend="${esc(matrix.blend)}"${matrix.autoplay?' data-autoplay':''}${matrix.controls?'':' data-no-controls'}`:'';
  const playLabel=transition?'<span>Reproduzir animação</span>':'Reproduzir vídeo';
  return `<div class="portfolio-video${transition?' matrix-video':''}"${settings} style="${position}"><video ${transition?'muted':'controls tabindex="0"'}${matrix?.loop?' loop':''} playsinline preload="metadata" aria-label="${esc(clip.name)}" ${source} poster="${esc(frame.matrixPoster||frame.source)}"></video><button type="button" class="portfolio-video-play"${transition&&matrix?.controls!==false?'':' hidden'}>${playLabel}</button><span class="portfolio-video-error" role="status" hidden>Não foi possível reproduzir o vídeo.</span></div>`;
}

export async function webDocument(scenes,project,catalog,fonts,{review=false}={}){
  const videoRuntime='('+bindPortfolioVideos.toString()+')();';
  const helpers={resource,base64,motionBytes,privateVideoBytes,animatedBackground,
    animatedBackgroundCSS:animatedBackgroundCSS+portfolioVideoCSS,
    motionInkPixels,installMotionInk,webClip,videoRuntime,review};
  if(project.story)return storyWebDocument(scenes,project,catalog,fonts,helpers);
  if(project.schemaVersion===2)return sectionWebDocument(scenes,project,catalog,fonts,helpers);
  const chapterReader=project.pages.some(page=>page.chapter);
  const used=new Set(scenes.flatMap(scene=>scene.motions.map(motion=>motion.assetId))),videos={},videoTypes={};
  for(const id of used){const asset=catalog.find(asset=>asset.id===id);videos[id]=base64(await motionBytes(asset));}
  const privateClips=new Map(scenes.flatMap(scene=>[...(scene.clips||[]),
    ...(scene.backgroundVideo?[scene.backgroundVideo]:[])].map(clip=>[clip.id,clip])));
  if(privateClips.size>0){
    let count=0;
    for(const clip of privateClips.values()){
      if(review&&clip.provider==='mesa')continue;
      const bytes=await privateVideoBytes(clip);
      count+=bytes.byteLength;
      if(count>64*1024*1024)throw Error('Os vídeos privados ultrapassam 64 MB no total. Reduza os arquivos para exportar HTML offline.');
      videos['private:'+clip.id]=base64(bytes);
      videoTypes['private:'+clip.id]=clip.mimeType;
    }
  }
  const fontCss=`@font-face{font-family:UniversMattar;src:url(data:font/otf;base64,${base64(fonts.UniversMattar)});font-weight:300}@font-face{font-family:PerpetuaMattar;src:url(data:font/ttf;base64,${base64(fonts.PerpetuaMattar)});font-weight:300}`;
  const pages=scenes.map((scene,index)=>{
    const indices=scene.items.map((op,n)=>op.motionId||op.privateClipId?n:-1).filter(n=>n>=0),last=Math.max(-1,...indices);
    const base={...scene,items:last<0?scene.items:scene.items.slice(0,last+1)};
    const foreground={...scene,id:scene.id+'-foreground',items:last<0?[]:scene.items.slice(last+1)};
    const svg=(value,textEntrances=false)=>sceneSvg(value,{textEntrances}).replace('<svg ','<svg aria-hidden="true" ');
    const text=project.pages[index].composition.pages[0].text;
    const [paperWidth,paperHeight]=paperSizePoints(scene);
    const live=[...scene.motions.map(motion=>{
      const op=scene.items.find(op=>op.motionId===motion.id);
      return `<video data-motion-ink muted loop playsinline aria-label="${esc(catalog.find(a=>a.id===motion.assetId)?.title||'Motion')}" data-asset="${esc(motion.assetId)}" style="left:${op.x/scene.width*100}%;top:${op.y/scene.height*100}%;width:${op.w/scene.width*100}%;height:${op.h/scene.height*100}%" aria-hidden="true"></video>`;
    }),...(scene.clips||[]).map(clip=>webClip(scene,clip,review))].join('');
    const hasBackgroundVideo=Boolean(scene.backgroundVideo);
    const screenBase={...base,items:base.items.filter(op=>!op.motionId&&!op.matrixPoster&&!op.positionedVideo&&(!hasBackgroundVideo||!op.layer?.startsWith('video-bg-')))};
    const lazy=chapterReader&&!hasBackgroundVideo&&!live;
    const view=(hasBackgroundVideo?animatedBackground(scene,scene.backgroundVideo):'')+
      '<div class="screen-scene">'+svg(screenBase,chapterReader)+'</div>'+live+
      (foreground.items.length?'<div class="foreground">'+svg(foreground,chapterReader)+'</div>':'')+
      (lazy?'':'<div class="print-scene">'+svg(scene)+'</div>');
    const chapter=project.pages[index].chapter;
    const subtitle=text.subtitle?`<h3>${esc(text.subtitle.value)}</h3>`:'';
    const fields=text.body.visible&&text.body.fields?.length ? `<dl>${text.body.fields.map(({label,value})=>`<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>` : '';
    return `<section class="export-page" id="${scene.id}"${chapterReader?' data-page-ratio="'+(scene.width/scene.height)+'"'+(chapter?' data-reader-chapter="'+esc(chapter)+'"':''):''} style="page:print-${scene.id};--page-width:${paperWidth}pt;--page-height:${paperHeight}pt" aria-label="${esc(scene.name)}"><div class="semantic"><h2>${esc(text.title.value)}</h2>${subtitle}${fields}<p>${esc(text.body.visible?text.body.value:'')}</p></div><div class="page-art"${hasBackgroundVideo?' data-video-background="true"':''} style="max-width:min(1440px,calc(${100*scene.width/scene.height}svh - ${122*scene.width/scene.height}px))">${lazy?'<template data-page-scene>'+view+'</template>':view}</div></section>`;
  }).join('');
  const json=value=>JSON.stringify(value).replace(/</g,'\\u003c');
  const print=scenes.map(scene=>{
    const [width,height]=paperSizePoints(scene);
    return `@page print-${scene.id}{size:${width}pt ${height}pt;margin:0}`;
  }).join('');
  const html = `<!doctype html><html lang="pt-BR"${chapterReader?' data-chapter-reader':''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(project.name)}</title><style>${fontCss}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-snap-type:y proximity}body{margin:0;background:#e6e3dc;color:#181818;font-family:UniversMattar,Arial,sans-serif;font-weight:300}.presentation-nav{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px;padding:12px 20px;background:#f7f6f2;border-bottom:1px solid #c9c8c2;font-size:13px;line-height:1.35;letter-spacing:.04em}.presentation-nav button{font:inherit;color:inherit;background:none;border:0;border-bottom:1px solid;padding:4px;cursor:pointer}.presentation-nav strong{font-weight:300;margin-right:auto}.export-page{scroll-snap-align:start;scroll-margin-top:62px;min-height:calc(100svh - 62px);display:grid;place-items:center;padding:30px 20px}.page-art{width:min(100%,1440px);position:relative;box-shadow:0 12px 40px #0002}.page-art svg{display:block;width:100%;height:auto;overflow:hidden}.page-art video{position:absolute;display:block;object-fit:contain;pointer-events:none}.foreground{position:absolute;inset:0;pointer-events:none}.foreground text{pointer-events:auto;user-select:text}.semantic{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}button:focus-visible{outline:2px solid;outline-offset:4px}@media(max-width:760px){.presentation-nav{font-size:12px}.export-page{padding:20px 10px}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}${print}@media print{.presentation-nav{display:none}.export-page{display:block;width:var(--page-width);height:var(--page-height);min-height:0;padding:0;break-after:page}.export-page:last-child{break-after:auto}.page-art{width:100%;height:100%;max-width:none!important;box-shadow:none}.page-art video{display:none}body{background:none}.semantic{display:none}}
.page-art[data-video-background]{isolation:isolate;overflow:hidden;container-type:inline-size}
${animatedBackgroundCSS}
${portfolioVideoCSS}
.page-art .screen-scene{position:relative;z-index:1;pointer-events:none}
.page-art .screen-scene svg{width:100%;height:auto}
.page-art>video{z-index:1}.page-art>video[controls]{pointer-events:auto}.page-art>.foreground{z-index:2}
.page-art[data-video-background]>video{z-index:4}
.page-art[data-video-background]>.foreground{z-index:5}
.page-art .print-scene{display:none}@media print{.page-art .screen-scene,.page-art>.foreground,.page-art .motion-ink-canvas{display:none}.page-art .print-scene{display:block}}
@media print{.page-art[data-video-background] .animated-background,.page-art[data-video-background] .screen-scene,.page-art[data-video-background]>.foreground{display:none}
.page-art[data-video-background] .print-scene{display:block;position:absolute;inset:0;width:100%;height:100%}
.page-art[data-video-background] .print-scene svg{width:100%;height:100%}}
</style></head><body><nav class="presentation-nav" aria-label="Apresentação"><strong>${esc(project.name)}</strong><button id="previous">ANTERIOR</button><span id="page-count">1 / ${scenes.length}</span><button id="next">PRÓXIMA</button>${review?'':'<button id="save-project">PROJETO JSON</button><button id="print">IMPRIMIR</button>'}</nav><main>${pages}</main>${review?'':`<script type="application/json" id="project">${json(project)}</script>`}<script type="application/json" id="clips">${json(videos)}</script><script type="application/json" id="clip-mimes">${json(videoTypes)}</script><script>
(()=>{'use strict';const pages=[...document.querySelectorAll('.export-page')];let current=0;const show=index=>{current=Math.max(0,Math.min(index,pages.length-1));pages[current].scrollIntoView({block:'start'});document.getElementById('page-count').textContent=(current+1)+' / '+pages.length;};document.getElementById('next').onclick=()=>show(current+1);document.getElementById('previous').onclick=()=>show(current-1);document.addEventListener('keydown',event=>{if(event.target.closest?.('video'))return;if(['ArrowRight','PageDown'].includes(event.key)){event.preventDefault();show(current+1);}if(['ArrowLeft','PageUp'].includes(event.key)){event.preventDefault();show(current-1);}});const printButton=document.getElementById('print'),saveButton=document.getElementById('save-project');if(printButton)printButton.onclick=()=>print();if(saveButton)saveButton.onclick=()=>{const blob=new Blob([document.getElementById('project').textContent],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='labmattar-projeto.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);};const clips=JSON.parse(document.getElementById('clips').textContent);const urls={};for(const[id,value]of Object.entries(clips)){const data=Uint8Array.from(atob(value),char=>char.charCodeAt(0));urls[id]=URL.createObjectURL(new Blob([data],{type:(JSON.parse(document.getElementById('clip-mimes').textContent)[id]||'video/mp4')}));}document.querySelectorAll('video[data-asset]').forEach(video=>{video.src=urls[video.dataset.asset];if(!video.controls&&!video.closest('.matrix-video,[data-page-video]')){video.muted=true;if(!video.hasAttribute('data-motion-ink'))video.play().catch(()=>{});}});if(!document.documentElement.hasAttribute('data-chapter-reader')&&'IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){current=pages.indexOf(entry.target);document.getElementById('page-count').textContent=(current+1)+' / '+pages.length;}},{threshold:.5});pages.forEach(page=>observer.observe(page));}})();
(${installMotionInk.toString()})(document,${motionInkPixels.toString()});${videoRuntime}</script></body></html>`;
  let presentation=html;
  if(review&&/^Como Penso Como(?:$|\s*[·—])/i.test(project.name)){
    const {addCpcYoutubePages,cpcYoutubePages}=await import('./lab-cpc-youtube.mjs');
    presentation=addCpcYoutubePages(html,cpcYoutubePages(project));
  }
  if(chapterReader){
    const {chapterReaderHead}=await import('./lab-chapter-reader.mjs');
    return presentation.replace('</head>',()=>chapterReaderHead+'</head>');
  }
  if(!review)return html;
  const {guestReaderHead}=await import('./lab-guest-reader.mjs');
  return presentation.replace('</head>',()=>guestReaderHead+'</head>');
}
