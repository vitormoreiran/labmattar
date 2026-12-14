import {clipBox,isMatrixTransition} from './lab-sequence.mjs';
import {alignmentTargets,snapAxis,mountSnapGuides} from './lab-ruler-snap.mjs';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function installClipPlacement(board,{current,select,preview,apply}){
  const frame=document.createElement('div');
  frame.className='lab-clip-outline';frame.hidden=true;
  function handle(kind,label,symbol){
    const button=document.createElement('button');
    button.type='button';button.className='lab-clip-'+kind;button.textContent=symbol;
    button.setAttribute('aria-label',label);button.title=label;
    frame.append(button);return button;
  }
  const move=handle('move','Mover vídeo pela régua','↕');
  const resize=handle('resize','Redimensionar vídeo','⤡');
  const showSnap=mountSnapGuides(board);
  let cancelGesture;
  board.append(frame);

  function position(){
    const {clip}=current();
    const video=clip&&[...board.querySelectorAll('#labPageVideos video')].find(item=>item.dataset.clipId===clip.id);
    frame.hidden=!video||isMatrixTransition(clip)||!board.hasAttribute('data-mesa-clip-layout');
    if(frame.hidden){cancelGesture?.();return;}
    const zoom=board.getBoundingClientRect().width/board.offsetWidth||1;
    frame.style.setProperty('--clip-handle-zoom',String(1/zoom));
    for(const field of ['left','top','width','height'])frame.style[field]=video.style[field];
  }

  function setup(resizing){
    const {clip,pageId,hasText}=current();
    if(!clip||isMatrixTransition(clip)||!board.hasAttribute('data-mesa-clip-layout')||window.LabPages.isBusy())return null;
    const w=board.offsetWidth,h=board.offsetHeight,zoom=board.getBoundingClientRect().width/w||1;
    if(!w||!h)return null;
    const box=clipBox(clip,w,h),targets=alignmentTargets(board,zoom,hasText);
    const maxWidth=Math.min(w-box.x,(h-box.y)*clip.aspect);
    return {
      clip,pageId,
      adjust(dx,dy,snap){
        let x=box.x+dx,y=box.y+dy,width=clip.width;
        if(resizing){
          const change=(dx+dy/clip.aspect)/(1+1/clip.aspect**2);
          const nextWidth=clamp(box.w+change,Math.min(w*.05,maxWidth),maxWidth);
          return {...clip,x:box.x/w*100,y:box.y/h*100,width:clamp(nextWidth/w*100,5,100)};
        }
        if(snap){
          const horizontal=snapAxis(x,box.w,Math.max(0,w-box.w),targets.x,8/zoom);
          const vertical=snapAxis(y,box.h,Math.max(0,h-box.h),targets.y,8/zoom);
          x=horizontal.start;y=vertical.start;showSnap(horizontal.line,vertical.line);
        }
        return {...clip,x:clamp(x,0,Math.max(0,w-box.w))/w*100,y:clamp(y,0,Math.max(0,h-box.h))/h*100,width};
      },zoom
    };
  }

  function start(event,resizing=false,surface=event.currentTarget){
    if(event.button!==0||event.isPrimary===false||cancelGesture)return;
    const placement=setup(resizing);
    if(!placement)return;
    const {pointerId,clientX,clientY}=event;
    let next;
    surface.setPointerCapture(pointerId);
    const events=['pointerup','pointercancel','lostpointercapture'];
    const onMove=event=>{
      if(event.pointerId!==pointerId)return;
      const dx=event.clientX-clientX,dy=event.clientY-clientY;
      if(!next&&Math.hypot(dx,dy)<3)return;
      next=placement.adjust(dx/placement.zoom,dy/placement.zoom,!resizing);
      preview(next);
    };
    const finish=event=>{
      if(event&&event.pointerId!==pointerId)return;
      cancelGesture=null;
      surface.removeEventListener('pointermove',onMove);
      for(const name of events)surface.removeEventListener(name,finish);
      showSnap();
      if(event?.type==='pointerup'&&next)apply(placement.pageId,next);
      else if(next)preview();
    };
    cancelGesture=finish;
    surface.addEventListener('pointermove',onMove);
    for(const name of events)surface.addEventListener(name,finish);
  }

  move.addEventListener('pointerdown',event=>start(event));
  resize.addEventListener('pointerdown',event=>start(event,true));
  board.addEventListener('pointerdown',event=>{
    const video=event.target.closest('#labPageVideos video[data-clip-id]');
    if(!video||event.button!==0||!board.hasAttribute('data-mesa-clip-layout'))return;
    select(video.dataset.clipId);
    if(video.controls)return;
    start(event,false,video);
  });
  for(const [button,resizing] of [[move,false],[resize,true]]){
    button.addEventListener('keydown',event=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if(!delta)return;
      const placement=setup(resizing);
      if(!placement)return;
      event.preventDefault();
      const step=event.shiftKey?8:1;
      apply(placement.pageId,placement.adjust(delta[0]*step,delta[1]*step,false));
    });
  }
  new MutationObserver(position).observe(board,{attributes:true,attributeFilter:['data-mesa-clip-layout','data-preview-zoom']});
  return {position,cancel:()=>cancelGesture?.()};
}
