import { relativeIndex, sortable, sortGrip } from './mesa-unificada/mesa-sort.mjs';
import {galleryCells,placedImage,placeImageOnPage,imageFrameDefaults,imageNotchPath,imageBlendModes,imageCornerRadius} from './lab-gallery-model.mjs';
const element=(tag,attrs={},text)=>{const node=document.createElement(tag);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,value);if(text!==undefined)node.textContent=text;return node;};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export function installGalleryEditor({board,container,getState,onChange,onError,editFrames=false}){
 if(!board||!container)return null;
 if(!document.querySelector('link[data-gallery-styles]'))document.head.append(element('link',{rel:'stylesheet',href:'/composicao-gallery.css?v=mesclagem', 'data-gallery-styles':''}));
 const layer=element('div',{id:'labGalleryLayer',class:'lab-gallery-layer','aria-label':'Imagens da página'});board.append(layer);
 const tools=element('details',{class:'lab-gallery-tools'}),summary=element('summary',{},'IMAGENS DA PÁGINA');
 const add=element('button',{type:'button',id:'labGalleryAdd'},editFrames?'+ Adicionar imagens':'+ ADICIONAR IMAGENS');
 const file=element('input',{type:'file',accept:'image/png,image/jpeg,image/webp',multiple:'',hidden:'',id:'labGalleryFiles'});
 const hint=element('p',{class:'lm-ctrl-helper'},'As imagens ficam inteiras. Organize a sequência e as legendas abaixo.');
 hint.hidden=editFrames;
 const columns=element('select',{id:'labGalleryColumns','aria-label':'Colunas da galeria'});
 for(let n=1;n<=5;n++)columns.add(new Option(n+' coluna'+(n>1?'s':''),String(n)));
 const label=element('label',{for:'labGalleryColumns'},'COLUNAS'),list=element('div',{class:'lab-gallery-list',id:'labGalleryList'}),status=element('output',{id:'labGalleryStatus',role:'status'});
 tools.append(summary,add,file,hint,label,columns,list,status);(container.querySelector('.lm-lab-fields')||container).append(tools);
 let key='',loading=false,lastAssets=null,selectedId=null,dragFrame=null;const cache=new Map();
 const lookup=()=>new Map(getState().assets.map(asset=>[asset.id,asset]));
 const bitmap=asset=>{if(!cache.has(asset.uri))cache.set(asset.uri,(async()=>{const img=new Image();img.src=asset.uri;await img.decode();return img;})());return cache.get(asset.uri);};
 const update=async(gallery,assets=[],create=false)=>{const state=getState();try{await onChange({pageId:state.pageId,gallery,assets,create});}catch(error){onError(error.message);}render();};
 const frameEditor=element('section',{class:'lab-gallery-framing',hidden:'','aria-label':'Editar imagem selecionada'});
 const toolbar=element('div',{id:'labGalleryActions',class:'lab-gallery-toolbar'});
 const formats=element('div',{class:'lab-gallery-formats',role:'group','aria-label':'Proporção do quadro'});
 const notch=element('input',{type:'checkbox'});
 const rounded=element('input',{type:'checkbox'});
 const blend=element('select',{id:'labGalleryBlend'});
 const cropControls=element('div',{class:'lab-gallery-crop-controls',id:'labGalleryCrop'});
 const snapGuides=element('div',{class:'lab-gallery-snap-guides','aria-hidden':'true',hidden:''});
 const guideX=element('span',{class:'lab-gallery-snap-x',hidden:''});
 const guideY=element('span',{class:'lab-gallery-snap-y',hidden:''});
 const canvasTools=element('div',{class:'lab-gallery-canvas-tools',role:'group','aria-label':'Recorte da imagem na página',hidden:''});
 let editMode='position';
 function changeFrame(changes,id=selectedId){
  const next=structuredClone(getState().gallery),item=next?.items.find(item=>item.id===selectedId);
  if(id!==selectedId)return;
  if(!item)return;
  item.frame={...imageFrameDefaults,...item.frame,...changes};
  update(next);
 }
 function control(text,label,action){
  const button=element('button',{type:'button','aria-label':label},text);
  button.onclick=action;
  return button;
 }
 function setMode(mode){
  const restoreFocus=mode==='position'&&cropControls.contains(document.activeElement);
  editMode=mode;
  layer.dataset.editMode=mode;
  cropControls.hidden=mode!=='crop';
  cropButton.textContent=mode==='crop'?'Concluir':'Recortar';
  cropButton.setAttribute('aria-label',mode==='crop'?'Concluir recorte':'Recortar na página');
  cropButton.setAttribute('aria-expanded',String(mode==='crop'));
  canvasCrop.textContent=mode==='crop'?'Concluir':'Recortar';
  canvasCrop.setAttribute('aria-pressed',String(mode==='crop'));
  canvasZoomOut.hidden=canvasZoomIn.hidden=mode!=='crop';
  if(selectedId)position();
  if(restoreFocus)cropButton.focus({preventScroll:true});
 }
 const cropButton=control('Recortar','Recortar na página',()=>setMode(editMode==='crop'?'position':'crop'));
 const zoomOut=control('−','Afastar fotografia no recorte',()=>zoomCrop(-10));
 const zoomIn=control('+','Aproximar fotografia no recorte',()=>zoomCrop(10));
 const canvasCrop=control('Recortar','Alternar recorte na página',()=>setMode(editMode==='crop'?'position':'crop'));
 const canvasZoomOut=control('−','Afastar foto',()=>zoomCrop(-10));
 const canvasZoomIn=control('+','Aproximar foto',()=>zoomCrop(10));
 const zoomValue=element('output',{'aria-label':'Aproximação da fotografia'});
 const reset=control('Voltar à grade','Voltar à posição da grade',()=>changeFrame({x:0,y:0}));
 const center=control('Centralizar foto','Centralizar recorte',()=>changeFrame({focusX:50,focusY:50}));
 if(editFrames){
  cropButton.className='lab-gallery-crop-toggle';
  cropButton.setAttribute('aria-controls',cropControls.id);
  toolbar.append(element('span',{},'Formato'),cropButton);
  for(const [value,label,name] of [['original','Original','Proporção original'],['horizontal','16:9','Horizontal / 16:9'],['quadrado','1:1','Quadrado / 1:1'],['vertical','9:16','Vertical / 9:16']]){
   const button=control(label,name,()=>{
    setFormat(value);
    setMode('crop');
   });
   button.dataset.format=value;
   button.title=name;
   button.prepend(element('span',{class:'lab-gallery-format-icon','aria-hidden':'true'}));
   formats.append(button);
  }
  const notchLabel=element('label',{class:'lab-gallery-notch-toggle'});
  notchLabel.append(notch,document.createTextNode('Entalhes do M'));
  notch.onchange=()=>changeFrame({notches:notch.checked});
  const roundedLabel=element('label',{class:'lab-gallery-notch-toggle'});
  roundedLabel.append(rounded,document.createTextNode('Cantos arredondados'));
  rounded.onchange=()=>changeFrame({rounded:rounded.checked});
  reset.className='lab-gallery-reset';
  center.className='lab-gallery-reset';
  const zoomStepper=element('div',{class:'lab-gallery-stepper',role:'group','aria-label':'Aproximação dentro do quadro'});
  zoomStepper.append(zoomOut,zoomValue,zoomIn);
  const cropZoom=element('div',{class:'lab-gallery-setting'});
  cropZoom.append(element('span',{},'Zoom'),zoomStepper);
  cropControls.append(cropZoom,center);
  const blendNames={normal:'Normal',multiply:'Multiplicar (Multiply)',screen:'Tela (Screen)'};
  for(const mode of ['normal',...imageBlendModes])blend.add(new Option(blendNames[mode],mode));
  blend.onchange=()=>{
   const next=structuredClone(getState().gallery),item=next?.items.find(item=>item.id===selectedId);
   if(!item)return;
   if(blend.value==='normal')delete item.blend;
   else item.blend=blend.value;
   update(next);
  };
  const blendControl=element('label',{class:'lab-gallery-blend',for:blend.id});
  blendControl.append(element('span',{},'Mesclagem'),blend);
  const frameOptions=element('div',{class:'lab-gallery-frame-options'});
  frameOptions.append(notchLabel,roundedLabel,reset);
  frameEditor.append(toolbar,formats,frameOptions,blendControl,cropControls);
  tools.append(frameEditor);
  for(const button of [canvasCrop,canvasZoomOut,canvasZoomIn])button.dataset.galleryControl='';
  canvasTools.append(canvasCrop,canvasZoomOut,canvasZoomIn);
  snapGuides.append(guideX,guideY);
  board.append(snapGuides,canvasTools);
  setMode('position');
  board.addEventListener('click',event=>{
   if(editMode==='crop'&&!event.target.closest('[data-gallery-occurrence],.lab-gallery-canvas-tools'))setMode('position');
  });
  document.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&editMode==='crop'&&board.hasAttribute('data-mesa-image-layout')&&
    (board.contains(event.target)||frameEditor.contains(event.target))){
    event.preventDefault();
    setMode('position');
   }
  },true);
 }
 function select(id){
  if(!editFrames)return;
  const items=getState().gallery?.items??[];
  const item=items.find(item=>item.id===id);
  const nextId=item?.id??null;
  if(selectedId!==nextId&&editMode==='crop')setMode('position');
  selectedId=nextId;
  frameEditor.hidden=!item;
  for(const row of list.children)row.toggleAttribute('data-mesa-image-selected',row.dataset.galleryItem===selectedId);
  for(const figure of layer.children)figure.toggleAttribute('data-mesa-image-selected',figure.dataset.galleryOccurrence===selectedId);
  if(!item)return;
  blend.value=item.blend||'normal';
  syncFrameControls(activeFrame(item));
 }
 function activeFrame(item){
  return {...imageFrameDefaults,...item.frame,...(dragFrame?.id===item.id?dragFrame.frame:{})};
 }
 function syncFrameControls(frame){
  for(const button of formats.children)button.setAttribute('aria-pressed',String(button.dataset.format===frame.format));
  notch.checked=frame.notches;
  rounded.checked=Boolean(frame.rounded);
  reset.hidden=!frame.x&&!frame.y;
  center.hidden=Math.abs(frame.focusX-50)<.01&&Math.abs(frame.focusY-50)<.01;
  const zoom=frame.zoom??100;
  zoomValue.textContent=zoom+'%';
  zoomOut.disabled=canvasZoomOut.disabled=zoom<=100;
  zoomIn.disabled=canvasZoomIn.disabled=zoom>=200;
 }
 function sourceBox(asset,frame,w,h){
  const factor=Math.max(w/asset.width,h/asset.height)*(frame.zoom??100)/100;
  const width=asset.width*factor,height=asset.height*factor;
  return {x:(w-width)*frame.focusX/100,y:(h-height)*frame.focusY/100,w:width,h:height};
 }
 function fitImage(viewport,img,asset,frame,w,h){
  viewport.style.clipPath=frame?.notches?'path(evenodd, "'+imageNotchPath(w,h)+'")':'';
  viewport.style.borderRadius=frame?.rounded?imageCornerRadius(w,h)+'px':'';
  viewport.toggleAttribute('data-crop',Boolean(frame));
  if(!frame){img.removeAttribute('style');return;}
  const source=sourceBox(asset,frame,w,h);
  Object.assign(img.style,{left:source.x+'px',top:source.y+'px',width:source.w+'px',height:source.h+'px'});
 }
 function zoomCrop(delta){
  const item=getState().gallery?.items.find(item=>item.id===selectedId);
  if(item)changeFrame({zoom:clamp((item.frame?.zoom??100)+delta,100,200)});
 }
 const sort=sortable(list,{
  selector:'[data-gallery-item]',key:row=>row.dataset.galleryItem,disabled:()=>loading,
  move(from,to,after){
   const next=structuredClone(getState().gallery);
   const index=next.items.findIndex(item=>item.id===from),target=next.items.findIndex(item=>item.id===to);
   return moveImage(next,index,relativeIndex(index,target,after));
  },
 });
 function moveImage(gallery,index,target){
  gallery.items.splice(target,0,gallery.items.splice(index,1)[0]);
  return update(gallery);
 }
 function hasReading(state){
  return Boolean(state?.title?.trim()||state?.subtitle?.trim()||
    (state?.bodyMode==='visivel'&&(state.body?.trim()||state.bodyFields?.length)));
 }
 function cells(width=board.offsetWidth,height=board.offsetHeight){
  const {gallery}=getState(),reading=board.querySelector('#labCopy'),state=getState().state;
  const rect=board.getBoundingClientRect(),copy=reading?.getBoundingClientRect(),zoom=rect.width/board.offsetWidth||1;
  const text=hasReading(state)&&copy?{x:(copy.x-rect.x)/zoom,y:(copy.y-rect.y)/zoom,w:copy.width/zoom,h:copy.height/zoom}:null;
  const gap=height*.025;let top=Math.max(height*.2,width*(state?.margin??8)/100),bottom=height-top;
  for(const slot of board.querySelectorAll('#labSignatureLayer [data-corner]')){
   const box=slot.getBoundingClientRect();if(!box.width||!box.height)continue;
   if(['tl','tr'].includes(slot.dataset.corner))top=Math.max(top,(box.bottom-rect.top)/zoom+gap);
   if(['bl','br'].includes(slot.dataset.corner))bottom=Math.min(bottom,(box.top-rect.top)/zoom-gap);
  }
  const caption=layer.querySelector('figcaption');
  const captionLineHeight=caption?parseFloat(getComputedStyle(caption).lineHeight)||undefined:undefined;
  return galleryCells(gallery,width,height,{margin:state?.margin??8,text,top,bottom,captionLineHeight});
 }
 function pagePlacement(){
  const cell=positionedCells.get(selectedId);
  if(!cell)return null;
  const asset=lookup().get(cell.item.assetId);
  const frame=activeFrame(cell.item),box=placedImage(cell,asset,cell.item.frame);
  const unit=placedImage(cell,asset,{...frame,placement:'page',scale:100});
  const scale=100*box.h/unit.h;
  const availableWidth=cell.page.w-cell.captionRight,availableHeight=cell.page.h-cell.captionBottom;
  return {cell,asset,frame,box,scale,max:Math.min(200,100*availableWidth/unit.w,100*availableHeight/unit.h)};
 }
 function resizeSelected(delta){
  const layout=pagePlacement();
  if(!layout)return;
  const {cell,asset,frame,box,max}=layout;
  const scale=clamp(layout.scale+delta,25,max);
  const next=placedImage(cell,asset,{...frame,placement:'page',scale});
  changeFrame(placeImageOnPage(cell,asset,frame,{x:box.x+(box.w-next.w)/2,y:box.y+(box.h-next.h)/2,scale}));
 }
 function setFormat(format){
  const layout=pagePlacement();
  if(!layout||layout.frame.format===format)return;
  const {cell,asset,frame,box}=layout;
  if(frame.placement!=='page'){changeFrame({format});return;}
  const next={...frame,format};
  const fitted=placedImage(cell,asset,next);
  changeFrame(placeImageOnPage(cell,asset,next,{x:box.x+(box.w-fitted.w)/2,y:box.y+(box.h-fitted.h)/2,scale:next.scale}));
 }
 function gesture(event,surface,calculate){
  if(event.button!==0||event.isPrimary===false||window.LabPages?.isBusy?.())return;
  const id=selectedId,pageId=getState().pageId;
  const startX=event.clientX,startY=event.clientY;
  const pointer=event.pointerId;
  surface.setPointerCapture(pointer);
  const mode=editMode;
  function move(event){
   if(event.pointerId!==pointer||id!==selectedId||pageId!==getState().pageId||mode!==editMode||
      !board.hasAttribute('data-mesa-image-layout'))return;
   const dx=event.clientX-startX,dy=event.clientY-startY;
   if(!dragFrame&&Math.hypot(dx,dy)<3)return;
   dragFrame={id,pageId,frame:calculate(dx,dy)};
   position();
  }
  function end(event){
   if(event.pointerId!==pointer)return;
   surface.removeEventListener('pointermove',move);
   surface.removeEventListener('pointerup',end);
   surface.removeEventListener('pointercancel',end);
   surface.removeEventListener('lostpointercapture',end);
   const preview=dragFrame;
   dragFrame=null;
   showSnap();
   if(event.type==='pointerup'&&preview&&pageId===getState().pageId&&mode===editMode&&board.hasAttribute('data-mesa-image-layout')){
    changeFrame(preview.frame,id);
   }else if(preview)position();
  }
  surface.addEventListener('pointermove',move);
  surface.addEventListener('pointerup',end);
  surface.addEventListener('pointercancel',end);
  surface.addEventListener('lostpointercapture',end);
 }
 function alignmentTargets(zoom){
  const bounds=board.getBoundingClientRect();
  const reading=board.querySelector('#labReading').getBoundingClientRect();
  const copy=board.querySelector('#labCopy').getBoundingClientRect();
  const text=hasReading(getState().state);
  const xEdges=text?[reading.left,reading.right,copy.left,copy.right]:[reading.left,reading.right];
  return {
   x:{edges:xEdges.map(x=>(x-bounds.left)/zoom),center:board.offsetWidth/2},
   y:{edges:[reading.top,reading.bottom].map(y=>(y-bounds.top)/zoom),center:board.offsetHeight/2}
  };
 }
 function snapAxis(start,size,maximum,{edges,center},tolerance){
  let best={start,line:null},distance=tolerance;
  for(const anchor of [...edges.flatMap(line=>[{line,offset:0},{line,offset:size}]),{line:center,offset:size/2}]){
   const target=anchor.line-anchor.offset,delta=Math.abs(target-start);
   if(target<0||target>maximum||delta>distance)continue;
   best={start:target,line:anchor.line};
   distance=delta;
  }
  return best;
 }
 function showSnap(x=null,y=null){
  guideX.hidden=x===null;
  guideY.hidden=y===null;
  if(x!==null)guideX.style.left=x+'px';
  if(y!==null)guideY.style.top=y+'px';
  snapGuides.hidden=x===null&&y===null;
 }
 function startImageDrag(event,figure){
  if(!board.hasAttribute('data-mesa-image-layout')||event.button!==0||event.target.closest('figcaption'))return;
  select(figure.dataset.galleryOccurrence);
  const layout=pagePlacement();
  if(!layout)return;
  const {cell,asset,frame,box,max}=layout;
  const zoom=board.getBoundingClientRect().width/board.offsetWidth||1;
  if(editMode==='crop'){
   const calculate=cropAdjustment(asset,frame,box);
   gesture(event,figure,(dx,dy)=>calculate(dx/zoom,dy/zoom));
   return;
  }
  const corner=event.target.closest('.lab-gallery-resize')?.dataset.corner;
  const targets=corner?null:alignmentTargets(zoom);
  const sx=corner?.endsWith('l')?-1:1,sy=corner?.startsWith('t')?-1:1;
  gesture(event,figure,(dx,dy)=>{
   if(!corner){
    const x=snapAxis(box.x+dx/zoom,box.w,cell.page.w-box.w-cell.captionRight,targets.x,8/zoom);
    const y=snapAxis(box.y+dy/zoom,box.h,cell.page.h-box.h-cell.captionBottom,targets.y,8/zoom);
    showSnap(x.line,y.line);
    return placeImageOnPage(cell,asset,frame,{x:x.start,y:y.start,scale:layout.scale});
   }
   const fraction=((sx*dx*box.w+sy*dy*box.h)/zoom)/(box.w**2+box.h**2);
   const scale=clamp(layout.scale*(1+fraction),25,max);
   const resized=placedImage(cell,asset,{...frame,placement:'page',scale});
   const x=sx<0?box.x+box.w-resized.w:box.x,y=sy<0?box.y+box.h-resized.h:box.y;
   return placeImageOnPage(cell,asset,frame,{x,y,scale});
  });
 }
 function arrowDelta(event){
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(!delta)return null;
  event.preventDefault();
  const step=event.shiftKey?8:1;
  return delta.map(value=>value*step);
 }
 function cropAdjustment(asset,frame,{w,h}){
  const source=sourceBox(asset,frame,w,h);
  return (dx,dy)=>{
   const horizontal=Math.abs(dx)>=Math.abs(dy);
   const needsRoom=(horizontal?source.w-w:source.h-h)<=.5&&(frame.zoom??100)===100;
   const next=needsRoom?{...frame,zoom:110}:frame;
   const draw=needsRoom?sourceBox(asset,next,w,h):source;
   const spanX=draw.w-w,spanY=draw.h-h;
   return {...next,
    focusX:spanX>.5?clamp(next.focusX-dx*100/spanX,0,100):next.focusX,
    focusY:spanY>.5?clamp(next.focusY-dy*100/spanY,0,100):next.focusY,
   };
  };
 }
 const positionedCells=new Map();
 let positionedPageId;
 function renderedRegion(pageId){
  if(positionedPageId!==pageId)return undefined;
  return normalizedRegion(positionedCells.values().next().value);
 }
 function normalizedRegion(cell){
  if(!cell)return undefined;
  const {region,page}=cell;
  return {x:region.x/page.w,y:region.y/page.h,w:region.w/page.w,h:region.h/page.h};
 }
 function position(){
  if(board.hasAttribute('data-mesa-dragging-copy'))return;
  const state=getState();layer.hidden=!state.gallery;
  layer.dataset.captionPlacement=state.gallery?.captionPlacement||'side';
  board.dataset.galleryOnly=String(Boolean(state.gallery)&&!hasReading(state.state));
  positionedCells.clear();
  positionedPageId=state.pageId;
  canvasTools.hidden=true;
  if(!state.gallery){
   if(!loading){status.textContent='';status.dataset.state='idle';}
   return;
  }
  try{
   const assets=lookup();
   const zoom=board.getBoundingClientRect().width/board.offsetWidth||1;
   let captionOverflow=false;
   layer.style.setProperty('--lab-gallery-handle-size',25/zoom+'px');
   for(const cell of cells()){
    positionedCells.set(cell.item.id,cell);
    const figure=[...layer.children].find(node=>node.dataset.galleryOccurrence===cell.item.id);if(!figure)continue;
    const asset=assets.get(cell.item.assetId);
    const frame=dragFrame?.id===cell.item.id&&dragFrame.pageId===state.pageId?dragFrame.frame:cell.item.frame;
    const box=frame||cell.captionRight||cell.captionBottom?placedImage(cell,asset,frame):cell;
    Object.assign(figure.style,{left:box.x+'px',top:box.y+'px',width:(box.w+cell.captionRight)+'px',height:(box.h+cell.captionBottom)+'px'});
    const photo=figure.querySelector('.lab-gallery-photo');
    Object.assign(photo.style,{width:box.w+'px',height:box.h+'px'});
    fitImage(photo,photo.querySelector('img'),asset,frame,box.w,box.h);
    const overlay=figure.querySelector('.lab-gallery-overlay');
    if(overlay){
     const outline=frame?box:placedImage(cell,asset);
     Object.assign(overlay.style,{left:(outline.x-box.x)+'px',top:(outline.y-box.y)+'px',width:outline.w+'px',height:outline.h+'px'});
    }
    if(editFrames&&cell.item.id===selectedId){
     syncFrameControls(activeFrame(cell.item));
     if(!dragFrame&&board.hasAttribute('data-mesa-image-layout')){
      canvasTools.hidden=false;
      const toolbarW=canvasTools.offsetWidth/zoom,toolbarH=canvasTools.offsetHeight/zoom;
      const left=clamp(box.x,0,Math.max(0,board.offsetWidth-toolbarW));
      const top=box.y-toolbarH-4/zoom;
      Object.assign(canvasTools.style,{left:left+'px',top:(top>=0?top:box.y+4/zoom)+'px',transform:'scale('+1/zoom+')'});
     }
    }
    const caption=figure.querySelector('figcaption');
    if(caption){
     Object.assign(caption.style,cell.captionH?
      {left:'0px',top:(box.h+cell.captionGap)+'px',width:box.w+'px',maxHeight:''}:
      {left:(box.w+cell.captionGap)+'px',top:'0px',width:cell.captionW+'px',maxHeight:box.h+'px'});
     captionOverflow ||= caption.scrollHeight>caption.clientHeight+2||caption.scrollWidth>caption.clientWidth+2;
    }
   }
   if(!loading){
    status.textContent=captionOverflow?'A legenda precisa de mais espaço. Aumente a imagem ou reduza o texto.':'';
    status.dataset.state=captionOverflow?'error':'idle';
   }
  }catch(error){layer.hidden=true;status.textContent=error.message;status.dataset.state='error';}
 }
 function render(){
  const state=getState(),nextKey=JSON.stringify([state.pageId,state.gallery,state.assets.map(a=>a.id)]);
  if(lastAssets!==state.assets){lastAssets=state.assets;key='';}
  if(nextKey!==key){
   const focusedFigure=layer.contains(document.activeElement)?document.activeElement.closest('figure'):null;
   const focusedId=focusedFigure?.dataset.galleryOccurrence;
   key=nextKey;layer.replaceChildren();list.replaceChildren();const assets=lookup(),gallery=state.gallery;
   columns.hidden=label.hidden=!gallery||(editFrames&&gallery.items.length<2);columns.value=String(gallery?.columns||2);
   for(const [index,item]of (gallery?.items||[]).entries()){
    const asset=assets.get(item.assetId);if(!asset)continue;
    const figure=element('figure',{'data-gallery-occurrence':item.id});
    const photo=element('div',{class:'lab-gallery-photo',...(item.blend?{'data-blend':item.blend}:{})});
    photo.append(element('img',{src:asset.uri,alt:item.caption||asset.name,draggable:'false'}));
    figure.append(photo);
    if(editFrames){
     figure.tabIndex=0;
     figure.setAttribute('aria-label','Imagem '+(index+1));
     figure.setAttribute('aria-description','Use as setas para mover, mais ou menos para redimensionar e Enter para alternar o recorte.');
     const overlay=element('div',{class:'lab-gallery-overlay','aria-hidden':'true'});
     overlay.append(element('span',{class:'lab-gallery-crop-grid'}));
     for(const corner of ['tl','tr','bl','br'])overlay.append(element('span',{class:'lab-gallery-resize','data-corner':corner}));
     figure.append(overlay);
     figure.addEventListener('pointerdown',event=>startImageDrag(event,figure));
     figure.addEventListener('dblclick',event=>{
      if(event.target.closest('figcaption,.lab-gallery-resize'))return;
      select(item.id);
      setMode('crop');
     });
     figure.addEventListener('keydown',event=>{
      if(event.key==='Enter'){
       if(board.hasAttribute('data-mesa-image-layout')&&selectedId===item.id)setMode(editMode==='crop'?'position':'crop');
       else figure.click();
       return;
      }
      if(!board.hasAttribute('data-mesa-image-layout'))return;
      if(['-','+','='].includes(event.key)){
       event.preventDefault();
       select(item.id);
       const delta=event.key==='-'?-10:10;
       if(editMode==='crop')zoomCrop(delta);else resizeSelected(delta);
       return;
      }
      const delta=arrowDelta(event);
      if(!delta)return;
      select(item.id);
      const layout=pagePlacement();
      if(!layout)return;
      const {cell,asset,frame,box,scale}=layout;
      if(editMode==='crop'){
       changeFrame(cropAdjustment(asset,frame,box)(...delta));
       return;
      }
      changeFrame(placeImageOnPage(cell,asset,frame,{x:box.x+delta[0],y:box.y+delta[1],scale}));
     });
    }
    if(item.caption)figure.append(element('figcaption',{'data-lm-text-role':'detail'},item.caption));layer.append(figure);
    const row=element('div',{class:editFrames?'lab-gallery-item lab-gallery-item-edit':'lab-gallery-item','data-gallery-item':item.id}),preview=element('img',{src:asset.uri,alt:asset.name}),caption=element('input',{type:'text',value:item.caption,maxlength:'220','data-sort-focus':'','aria-label':'Legenda da imagem '+(index+1)});
    caption.addEventListener('change',()=>{const next=structuredClone(getState().gallery);next.items[index].caption=caption.value;update(next);});
    const remove=control('Remover','Remover imagem '+(index+1),()=>{
     const next=structuredClone(getState().gallery);
     next.items=next.items.filter(image=>image.id!==item.id);
     update(next.items.length?next:null);
    });
    if(editFrames){
     const edit=element('button',{type:'button',class:'lab-gallery-select','aria-label':'Ajustar imagem '+(index+1)});
     edit.append(preview);edit.onclick=()=>{select(item.id);position();frameEditor.scrollIntoView({block:'nearest'});};
     caption.id='lab-gallery-caption-'+item.id;
     remove.className='lab-gallery-remove';
     const legend=element('div',{class:'lab-gallery-caption'});
     const legendHead=element('div',{class:'lab-gallery-caption-head'});
     legendHead.append(element('label',{for:caption.id},'Legenda'),remove);
     legend.append(legendHead,caption);
     row.append(edit,legend);
     if(gallery.items.length>1)row.prepend(sortGrip());
    }else row.append(sortGrip(),preview,caption);
    const actions=element('div',{class:'lab-gallery-item-actions'});
    if(!editFrames||gallery.items.length>1)for(const [text,label,delta]of [['↑','Mover imagem para antes',-1],['↓','Mover imagem para depois',1]]){
     const button=element('button',{type:'button','aria-label':label},text);button.disabled=index+delta<0||index+delta>=gallery.items.length;
     button.onclick=()=>moveImage(structuredClone(getState().gallery),index,index+delta);actions.append(button);
    }
    if(!editFrames)actions.append(remove);
    if(actions.childElementCount)row.append(actions);
    list.append(row);
    if(focusedId===item.id)figure.focus({preventScroll:true});
   }
   summary.textContent='IMAGENS DA PÁGINA'+(gallery?' / '+gallery.items.length:'');
   sort.refresh();
   select(gallery?.items.some(item=>item.id===selectedId)?selectedId:gallery?.items[0]?.id);
  }
  position();
 }
 add.onclick=()=>file.click();columns.onchange=()=>{const gallery=structuredClone(getState().gallery);if(gallery){gallery.columns=Number(columns.value);update(gallery);}};
 file.onchange=async()=>{
  const initial=getState(),files=[...file.files];file.value='';if(!files.length)return;
  if(files.length+(initial.gallery?.items.length||0)>12){onError('Use até 12 imagens por página. Adicione outra página para continuar.');return;}
  loading=true;add.disabled=true;status.textContent='Preparando imagens…';
  try{
   const assets=[],items=[];
   for(const selected of files){
    if(!['image/png','image/jpeg','image/webp'].includes(selected.type))throw Error('Use imagens PNG, JPEG ou WebP.');
    const url=URL.createObjectURL(selected);try{
     const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
     const canvas=document.createElement('canvas');canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
     const uri=canvas.toDataURL('image/webp',.76),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uri)))].map(n=>n.toString(16).padStart(2,'0')).join('');
     const asset={id:'image-'+hash.slice(0,20),name:selected.name.slice(0,180),uri,width:canvas.width,height:canvas.height};assets.push(asset);items.push({id:'image-use-'+crypto.randomUUID(),assetId:asset.id,caption:'',...(editFrames?{frame:{...imageFrameDefaults,notches:true}}:{})});
    }finally{URL.revokeObjectURL(url);}
   }
   const gallery={...initial.gallery,columns:initial.gallery?.columns||Math.min(5,items.length),items:[...(initial.gallery?.items||[]),...items]};
   await onChange({pageId:initial.pageId,gallery,assets,create:!editFrames&&!initial.gallery});tools.open=true;
  }catch(error){onError(error.message);}finally{loading=false;add.disabled=false;render();}
 };
 const observer=new ResizeObserver(position);observer.observe(board);const reading=board.querySelector('#labCopy');if(reading)observer.observe(reading);
 new MutationObserver(records=>{
  if(records.some(record=>record.attributeName==='data-mesa-image-layout')&&!board.hasAttribute('data-mesa-image-layout')){
   if(editMode==='crop')setMode('position');
   showSnap();
  }
  requestAnimationFrame(position);
 }).observe(board,{attributes:true,attributeFilter:['data-format','style','data-mesa-image-layout']});
 render();
 return {render,renderedRegion,measureRegion(){return normalizedRegion(cells()[0]);},select(id){select(id);position();},async capture(width,height,{forReview=false}={}){
  render();if(status.dataset.state==='error')throw Error(status.textContent);
  const assets=lookup(),items=[];
  for(const cell of cells(width,height)){
   const asset=assets.get(cell.item.assetId);if(!asset)throw Error('Imagem da galeria não encontrada.');
   const img=await bitmap(asset),{x,y,w,h}=placedImage(cell,asset),frame=cell.item.frame;
   let source=asset.uri,sourceWidth=img.naturalWidth,sourceHeight=img.naturalHeight;
   if(frame){
    const canvas=document.createElement('canvas'),factor=1920/Math.max(width,height);
    canvas.width=Math.max(1,Math.round(w*factor));canvas.height=Math.max(1,Math.round(h*factor));
    const ctx=canvas.getContext('2d');ctx.scale(canvas.width/w,canvas.height/h);ctx.imageSmoothingQuality='high';
    if(frame.rounded){ctx.beginPath();ctx.roundRect(0,0,w,h,imageCornerRadius(w,h));ctx.clip();}
    if(frame.notches)ctx.clip(new Path2D(imageNotchPath(w,h)),'evenodd');
    const draw=sourceBox(asset,frame,w,h);
    ctx.drawImage(img,draw.x,draw.y,draw.w,draw.h);
    source=forReview?canvas.toDataURL('image/webp',.94):canvas.toDataURL('image/png');sourceWidth=canvas.width;sourceHeight=canvas.height;
   }
   items.push({kind:'image',layer:'gallery',galleryId:cell.item.id,sourceId:cell.item.sourceId,source,sourceWidth,sourceHeight,x,y,w,h,
     ...(cell.item.blend?{blend:cell.item.blend}:{})});
  }
  return items;
 }};
}
