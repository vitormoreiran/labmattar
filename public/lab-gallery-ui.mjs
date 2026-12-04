import { relativeIndex, sortable, sortGrip } from './mesa-unificada/mesa-sort.mjs';
import {galleryCells,placedImage,imageFrameDefaults,imageNotchPath} from './lab-gallery-model.mjs';
import {drawFittedImage} from './lab-geometry.mjs';
const element=(tag,attrs={},text)=>{const node=document.createElement(tag);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,value);if(text!==undefined)node.textContent=text;return node;};
export function installGalleryEditor({board,container,getState,onChange,onError,editFrames=false}){
 if(!board||!container)return null;
 if(!document.querySelector('link[data-gallery-styles]'))document.head.append(element('link',{rel:'stylesheet',href:'/composicao-gallery.css', 'data-gallery-styles':''}));
 const layer=element('div',{id:'labGalleryLayer',class:'lab-gallery-layer','aria-label':'Imagens da página'});board.append(layer);
 const tools=element('details',{class:'lab-gallery-tools'}),summary=element('summary',{},'IMAGENS DA PÁGINA');
 const add=element('button',{type:'button',id:'labGalleryAdd'},'+ ADICIONAR IMAGENS');
 const file=element('input',{type:'file',accept:'image/png,image/jpeg,image/webp',multiple:'',hidden:'',id:'labGalleryFiles'});
 const hint=element('p',{class:'lm-ctrl-helper'},editFrames?'Selecione uma imagem para ajustar posição e recorte.':'As imagens ficam inteiras. Organize a sequência e as legendas abaixo.');
 const columns=element('select',{id:'labGalleryColumns','aria-label':'Colunas da galeria'});
 for(let n=1;n<=5;n++)columns.add(new Option(n+' coluna'+(n>1?'s':''),String(n)));
 const label=element('label',{for:'labGalleryColumns'},'COLUNAS'),list=element('div',{class:'lab-gallery-list',id:'labGalleryList'}),status=element('output',{id:'labGalleryStatus',role:'status'});
 tools.append(summary,add,file,hint,label,columns,list,status);(container.querySelector('.lm-lab-fields')||container).append(tools);
 let key='',loading=false,lastAssets=null,selectedId=null;const cache=new Map();
 const lookup=()=>new Map(getState().assets.map(asset=>[asset.id,asset]));
 const bitmap=asset=>{if(!cache.has(asset.uri))cache.set(asset.uri,(async()=>{const img=new Image();img.src=asset.uri;await img.decode();return img;})());return cache.get(asset.uri);};
 const update=async(gallery,assets=[],create=false)=>{const state=getState();try{await onChange({pageId:state.pageId,gallery,assets,create});}catch(error){onError(error.message);}render();};
 const frameEditor=element('section',{class:'lab-gallery-framing',hidden:'','aria-labelledby':'labGalleryFrameTitle'});
 const frameTitle=element('h3',{id:'labGalleryFrameTitle','data-lm-text-role':'detail'});
 const frameFields=new Map();
 function changeFrame(field,value){
  const next=structuredClone(getState().gallery),item=next?.items.find(item=>item.id===selectedId);
  if(!item)return;
  if(field)item.frame={...imageFrameDefaults,...item.frame,[field]:value};
  else delete item.frame;
  update(next);
 }
 function frameRange(field,label,min,max){
  const input=element('input',{type:'range',min,max,step:'1',id:'lab-gallery-frame-'+field});
  const output=element('output',{for:input.id});
  const row=element('label',{class:'lab-gallery-framing-range'});
  row.append(element('span',{},label),output,input);frameEditor.append(row);
  frameFields.set(field,{input,row,output});
  input.oninput=()=>{output.textContent=input.value+'%';};
  input.onchange=()=>changeFrame(field,Number(input.value));
 }
 if(editFrames){
  frameEditor.append(frameTitle);
  const format=element('select');
  for(const [value,label] of [['original','Proporção original'],['horizontal','Horizontal / 16:9'],['quadrado','Quadrado / 1:1'],['vertical','Vertical / 9:16']])format.add(new Option(label,value));
  const formatLabel=element('label',{},'Enquadramento');formatLabel.append(format);frameEditor.append(formatLabel);
  frameFields.set('format',{input:format});format.onchange=()=>changeFrame('format',format.value);
  const notch=element('input',{type:'checkbox'}),notchLabel=element('label',{class:'lab-gallery-notch-toggle'});
  notchLabel.append(notch,document.createTextNode('Entalhes do M'));frameEditor.append(notchLabel);
  frameFields.set('notches',{input:notch});notch.onchange=()=>changeFrame('notches',notch.checked);
  frameRange('x','Posição horizontal',-100,100);
  frameRange('y','Posição vertical',-100,100);
  frameRange('scale','Escala',25,200);
  frameRange('focusX','Recorte horizontal',0,100);
  frameRange('focusY','Recorte vertical',0,100);
  const reset=element('button',{type:'button',class:'lab-gallery-reset'},'Voltar à posição da grade');
  reset.onclick=()=>changeFrame();frameEditor.append(reset);
  tools.append(frameEditor);
 }
 function select(id){
  if(!editFrames)return;
  const items=getState().gallery?.items??[];
  const index=items.findIndex(item=>item.id===id),item=items[index];
  selectedId=item?.id??null;
  frameEditor.hidden=!item;
  for(const row of list.children)row.toggleAttribute('data-mesa-image-selected',row.dataset.galleryItem===selectedId);
  for(const figure of layer.children)figure.toggleAttribute('data-mesa-image-selected',figure.dataset.galleryOccurrence===selectedId);
  if(!item)return;
  frameTitle.textContent='Imagem '+String(index+1).padStart(2,'0');
  const frame={...imageFrameDefaults,...item.frame};
  for(const [field,{input,row,output}] of frameFields){
   if(input.type==='checkbox')input.checked=frame[field];
   else input.value=String(frame[field]);
   if(output)output.textContent=frame[field]+'%';
   if(field==='focusX'||field==='focusY')row.hidden=frame.format==='original';
  }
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
 function cells(width=board.offsetWidth,height=board.offsetHeight){
  const {gallery}=getState(),reading=board.querySelector('#labCopy'),state=getState().state;
  const hasText=Boolean(state?.title?.trim()||(state?.bodyMode==='visivel'&&state.body?.trim()));
  const rect=board.getBoundingClientRect(),copy=reading?.getBoundingClientRect(),zoom=rect.width/board.offsetWidth||1;
  const text=hasText&&copy?{x:(copy.x-rect.x)/zoom,y:(copy.y-rect.y)/zoom,w:copy.width/zoom,h:copy.height/zoom}:null;
  const gap=height*.025;let top=Math.max(height*.2,width*(state?.margin??8)/100),bottom=height-top;
  for(const slot of board.querySelectorAll('#labSignatureLayer [data-corner]')){
   const box=slot.getBoundingClientRect();if(!box.width||!box.height)continue;
   if(['tl','tr'].includes(slot.dataset.corner))top=Math.max(top,(box.bottom-rect.top)/zoom+gap);
   if(['bl','br'].includes(slot.dataset.corner))bottom=Math.min(bottom,(box.top-rect.top)/zoom-gap);
  }
  return galleryCells(gallery,width,height,{margin:state?.margin??8,text,top,bottom});
 }
 function position(){
  const state=getState();layer.hidden=!state.gallery;
  board.dataset.galleryOnly=String(Boolean(state.gallery)&&!state.state?.title?.trim()&&!(state.state?.bodyMode==='visivel'&&state.state?.body?.trim()));
  if(!state.gallery)return;
  try{
   const assets=lookup();
   for(const cell of cells()){
    const figure=[...layer.children].find(node=>node.dataset.galleryOccurrence===cell.item.id);if(!figure)continue;
    const frame=cell.item.frame,box=frame?placedImage(cell,assets.get(cell.item.assetId)):cell;
    Object.assign(figure.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:(box.h+cell.captionH)+'px'});
    const img=figure.querySelector('img');
    img.style.height=box.h+'px';
    img.style.objectFit=frame?'cover':'';
    img.style.objectPosition=frame?frame.focusX+'% '+frame.focusY+'%':'';
    img.style.clipPath=frame?.notches?'path(evenodd, "'+imageNotchPath(box.w,box.h)+'")':'';
    const caption=figure.querySelector('figcaption');if(caption){caption.style.height=cell.captionH+'px';caption.style.paddingTop=cell.captionH?'8px':'0';if(caption.scrollHeight>caption.clientHeight+2)throw Error('A legenda precisa de mais espaço. Ajuste a escala ou reduza o texto.');}
   }
   if(!loading){status.textContent='';status.dataset.state='idle';}
  }catch(error){layer.hidden=true;status.textContent=error.message;status.dataset.state='error';}
 }
 function render(){
  const state=getState(),nextKey=JSON.stringify([state.pageId,state.gallery,state.assets.map(a=>a.id)]);
  if(lastAssets!==state.assets){lastAssets=state.assets;key='';}
  if(nextKey!==key){
   key=nextKey;layer.replaceChildren();list.replaceChildren();const assets=lookup(),gallery=state.gallery;
   columns.hidden=label.hidden=!gallery;columns.value=String(gallery?.columns||2);
   for(const [index,item]of (gallery?.items||[]).entries()){
    const asset=assets.get(item.assetId);if(!asset)continue;
    const figure=element('figure',{'data-gallery-occurrence':item.id});figure.append(element('img',{src:asset.uri,alt:item.caption||asset.name}));
    if(item.caption)figure.append(element('figcaption',{'data-lm-text-role':'detail'},item.caption));layer.append(figure);
    const row=element('div',{class:'lab-gallery-item','data-gallery-item':item.id}),preview=element('img',{src:asset.uri,alt:asset.name}),caption=element('input',{type:'text',value:item.caption,maxlength:'220','data-sort-focus':'','aria-label':'Legenda da imagem '+(index+1)});
    caption.addEventListener('change',()=>{const next=structuredClone(getState().gallery);next.items[index].caption=caption.value;update(next);});
    if(editFrames){
     const edit=element('button',{type:'button',class:'lab-gallery-select','aria-label':'Ajustar imagem '+(index+1)});
     edit.append(preview);edit.onclick=()=>{select(item.id);frameEditor.querySelector('select').focus({preventScroll:true});frameEditor.scrollIntoView({block:'nearest'});};
     row.append(sortGrip(),edit,caption);
    }else row.append(sortGrip(),preview,caption);
    const actions=element('div',{class:'lab-gallery-item-actions'});
    for(const [text,label,delta]of [['↑','Mover imagem para antes',-1],['↓','Mover imagem para depois',1]]){
     const button=element('button',{type:'button','aria-label':label},text);button.disabled=index+delta<0||index+delta>=gallery.items.length;
     button.onclick=()=>moveImage(structuredClone(getState().gallery),index,index+delta);actions.append(button);
    }
    const remove=element('button',{type:'button','aria-label':'Remover imagem '+(index+1)},'REMOVER');remove.onclick=()=>{const next=structuredClone(getState().gallery);next.items.splice(index,1);update(next.items.length?next:null);};actions.append(remove);
    row.append(actions);list.append(row);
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
   const gallery={columns:initial.gallery?.columns||Math.min(5,items.length),items:[...(initial.gallery?.items||[]),...items]};
   await onChange({pageId:initial.pageId,gallery,assets,create:!editFrames&&!initial.gallery});tools.open=true;
  }catch(error){onError(error.message);}finally{loading=false;add.disabled=false;render();}
 };
 const observer=new ResizeObserver(position);observer.observe(board);const reading=board.querySelector('#labCopy');if(reading)observer.observe(reading);
 new MutationObserver(()=>requestAnimationFrame(position)).observe(board,{attributes:true,attributeFilter:['data-format','style']});
 render();
 return {render,select,async capture(width,height){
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
    if(frame.notches)ctx.clip(new Path2D(imageNotchPath(w,h)),'evenodd');
    drawFittedImage(ctx,img,{x:0,y:0,w,h},{fit:'cover',alignX:frame.focusX/100,alignY:frame.focusY/100});
    source=canvas.toDataURL('image/png');sourceWidth=canvas.width;sourceHeight=canvas.height;
   }
   items.push({kind:'image',layer:'gallery',galleryId:cell.item.id,sourceId:cell.item.sourceId,source,sourceWidth,sourceHeight,x,y,w,h});
  }
  return items;
 }};
}
