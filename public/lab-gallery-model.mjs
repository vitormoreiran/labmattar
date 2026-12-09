// Images are stored once in the document and referenced by each occurrence.
// Occurrences can share an image with independent framing.
const check=(value,message)=>{if(!value)throw Error('Galeria incompatível: '+message);};
const identifier=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
const keys=(value,allowed)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>allowed.includes(key));
export const imageBlendModes=Object.freeze(['multiply','screen']);
export const imageFrameDefaults=Object.freeze({x:0,y:0,scale:100,format:'original',notches:false,focusX:50,focusY:50});
const frameRatios={horizontal:16/9,quadrado:1,vertical:9/16};
function normalizeImageFrame(frame){
 if(frame===undefined)return undefined;
 check(keys(frame,[...Object.keys(imageFrameDefaults),'placement','zoom','rounded']),'campos do enquadramento');
 const value={...imageFrameDefaults,...frame};
 const valid=(key,min,max)=>Number.isFinite(value[key])&&value[key]>=min&&value[key]<=max;
 check(valid('x',-100,100)&&valid('y',-100,100)&&valid('scale',25,200)&&valid('focusX',0,100)&&valid('focusY',0,100),'posição, escala ou foco');
 check(['original',...Object.keys(frameRatios)].includes(value.format)&&typeof value.notches==='boolean','formato ou entalhes');
 check(value.placement===undefined||value.placement==='page','referência de posição');
 check(value.zoom===undefined||valid('zoom',100,200),'aproximação do recorte');
 check(value.rounded===undefined||typeof value.rounded==='boolean','cantos arredondados');
 return value;
}
export function normalizeImageAssets(value=[]){
 check(Array.isArray(value)&&value.length<=300,'quantidade de imagens');const ids=new Set();
 return value.map(asset=>{
  check(keys(asset,['id','name','uri','width','height'])&&identifier(asset.id)&&!ids.has(asset.id),'identificador da imagem');ids.add(asset.id);
  check(typeof asset.name==='string'&&asset.name.length<=180,'nome da imagem');
  check(typeof asset.uri==='string'&&asset.uri.length<=5_000_000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(asset.uri),'arquivo da imagem');
  check(['width','height'].every(key=>Number.isInteger(asset[key])&&asset[key]>0&&asset[key]<=40000),'dimensões da imagem');
  return {id:asset.id,name:asset.name,uri:asset.uri,width:asset.width,height:asset.height};
 });
}
export function normalizeGallery(value,assets){
 if(value===undefined||value===null)return null;
 check(keys(value,['columns','items','captionPlacement','region'])&&Number.isInteger(value.columns)&&value.columns>=1&&value.columns<=5,'colunas');
 check(value.captionPlacement===undefined||value.captionPlacement==='below','posição da legenda');
 if(value.region!==undefined){
  const {region}=value;
  check(keys(region,['x','y','w','h'])&&['x','y','w','h'].every(key=>Number.isFinite(region[key]))&&
   region.x>=0&&region.y>=0&&region.w>0&&region.h>0&&region.x+region.w<=1+1e-9&&region.y+region.h<=1+1e-9,'área da galeria');
 }
 check(Array.isArray(value.items)&&value.items.length>0&&value.items.length<=12,'quantidade na página');
 const ids=new Set(),known=new Set(assets.map(asset=>asset.id));
 const items=value.items.map(item=>{
  check(keys(item,['id','assetId','caption','sourceId','frame','blend'])&&identifier(item.id)&&!ids.has(item.id),'ocorrência da imagem');ids.add(item.id);
  check(known.has(item.assetId),'imagem não cadastrada');
  check(typeof item.caption==='string'&&item.caption.length<=220,'legenda');
  check(item.sourceId===undefined||identifier(item.sourceId),'referência de origem');
  check(item.blend===undefined||imageBlendModes.includes(item.blend),'modo de mesclagem');
  const frame=normalizeImageFrame(item.frame);
  return {id:item.id,assetId:item.assetId,caption:item.caption,...(item.sourceId!==undefined?{sourceId:item.sourceId}:{}),
    ...(frame?{frame}:{}),...(item.blend?{blend:item.blend}:{})};
 });
 return {columns:value.columns,items,...(value.captionPlacement?{captionPlacement:value.captionPlacement}:{}),
   ...(value.region?{region:{...value.region}}:{})};
}
export function galleryCells(gallery,width,height,{margin=8,text=null,top=null,bottom=null,captionLineHeight=18*width/1280}={}){
 if(!gallery)return [];
 const pad=width*margin/100,gap=width*14/1280;
 const start=top??Math.max(height*.2,pad),end=bottom??height-Math.max(height*.2,pad);
 let region={x:pad,y:start,w:width-2*pad,h:end-start};
 if(gallery.region){
  const {x,y,w,h}=gallery.region;
  region={x:x*width,y:y*height,w:w*width,h:h*height};
 }else{
  check(region.w>0&&region.h>=60,'espaço disponível na página');
 }
 if(!gallery.region&&text&&text.w>0&&text.h>0){
  const right=region.x+region.w,bottom=region.y+region.h;
  const options=[
   {x:text.x+text.w+gap,y:region.y,w:right-text.x-text.w-gap,h:region.h},
   {x:region.x,y:region.y,w:region.w,h:text.y-gap-region.y},
   {x:region.x,y:text.y+text.h+gap,w:region.w,h:bottom-text.y-text.h-gap}
  ].filter(box=>box.w>=60&&box.h>=60);
  check(options.length,'reserve espaço para as imagens ou use uma página de galeria');
  region=options.sort((a,b)=>b.w*b.h-a.w*a.h)[0];
 }
 const columns=Math.min(gallery.columns,gallery.items.length),rows=Math.ceil(gallery.items.length/columns);
 const cellW=(region.w-gap*(columns-1))/columns,cellH=(region.h-gap*(rows-1))/rows;
 return gallery.items.map((item,index)=>{
  const below=gallery.captionPlacement==='below';
  const captionW=item.caption&&!below?Math.min(cellW/3,154*width/1280):0;
  const captionH=item.caption&&below?captionLineHeight:0;
  const captionGap=item.caption?6*width/1280:0;
  const captionRight=captionW?captionW+captionGap:0;
  const captionBottom=captionH?captionH+captionGap:0;
  const x=region.x+(index%columns)*(cellW+gap),y=region.y+Math.floor(index/columns)*(cellH+gap);
  return {item,x,y,w:Math.max(1,cellW-captionRight),h:Math.max(1,cellH-captionBottom),
   captionW,captionH,captionGap,captionRight,captionBottom,region,page:{x:0,y:0,w:width,h:height}};
 });
}
export function containImage(width,height,box){
 const scale=Math.min(box.w/width,box.h/height);return {x:box.x+(box.w-width*scale)/2,y:box.y+(box.h-height*scale)/2,w:width*scale,h:height*scale};
}
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
function frameGeometry(cell,asset,frame){
 const ratio=frameRatios[frame.format]??asset.width/asset.height;
 const bounds=frame.placement==='page'?cell.page:cell.region;
 const availableWidth=bounds.w-cell.captionRight,availableHeight=bounds.h-cell.captionBottom;
 const h=Math.min(cell.h*frame.scale/100,cell.w/ratio*frame.scale/100,availableHeight,availableWidth/ratio);
 const w=h*ratio;
 const maxX=bounds.x+availableWidth-w,maxY=bounds.y+availableHeight-h;
 return {
  w,h,minX:bounds.x,minY:bounds.y,maxX,maxY,
  anchorX:clamp(cell.x+(cell.w-w)/2,bounds.x,maxX),anchorY:clamp(cell.y+(cell.h-h)/2,bounds.y,maxY),
 };
}
export function placedImage(cell,asset,frame=cell.item.frame){
 if(!frame)return containImage(asset.width,asset.height,cell);
 const {w,h,anchorX,anchorY,minX,maxX,minY,maxY}=frameGeometry(cell,asset,frame);
 const at=(value,anchor,min,max)=>anchor+(value<0?anchor-min:max-anchor)*value/100;
 return {x:at(frame.x,anchorX,minX,maxX),y:at(frame.y,anchorY,minY,maxY),w,h};
}
export function placeImageOnPage(cell,asset,frame,{x,y,scale}){
 const next={...frame,placement:'page',scale:clamp(scale,25,200)};
 const {anchorX,anchorY,minX,maxX,minY,maxY}=frameGeometry(cell,asset,next);
 const offset=(value,anchor,min,max)=>{
  const delta=clamp(value,min,max)-anchor;
  const distance=delta<0?anchor-min:max-anchor;
  return distance?clamp(100*delta/distance,-100,100):0;
 };
 return {...next,x:offset(x,anchorX,minX,maxX),y:offset(y,anchorY,minY,maxY)};
}

// Coordinates from the official M entalhes and square mask. Both notches
// are scaled uniformly, using the short side as in the Manual de Identidade.
export function imageCornerRadius(w,h){return Math.min(w,h)*12.8629558/627;}
export function imageNotchPath(w,h){
 if(Math.abs(w/h-1)<.0001){
  const r=imageCornerRadius(w,h),c=w*4.9840544/627;
  return `M${r} 0H${w-r}C${w-c} 0 ${w} ${c} ${w} ${r}V${h-r}C${w} ${h-c} ${w-c} ${h} ${w-r} ${h}H${r}C${c} ${h} 0 ${h-c} 0 ${h-r}V${r}C0 ${c} ${c} 0 ${r} 0Z`;
 }
 const s=Math.min(w,h)/627;
 const a=x=>w/2+(x-411)*s,t=y=>y*s,b=y=>h+(y-627)*s;
 return `M0 0H${w}V${h}H0Z M${a(291.277)} 0H${a(530.723)}
 C${a(517.489)} 0 ${a(501.034)} ${t(9.40694)} ${a(494.16)} ${t(20.8978)}
 L${a(423.499)} ${t(139.054)} C${a(416.625)} ${t(150.545)} ${a(405.375)} ${t(150.545)} ${a(398.501)} ${t(139.054)}
 L${a(327.84)} ${t(20.8978)} C${a(320.966)} ${t(9.40694)} ${a(304.511)} 0 ${a(291.277)} 0Z
 M${a(235.926)} ${h} C${a(249.16)} ${h} ${a(268.861)} ${b(620.689)} ${a(279.704)} ${b(612.978)}
 L${a(391.286)} ${b(533.606)} C${a(402.129)} ${b(525.894)} ${a(419.871)} ${b(525.894)} ${a(430.714)} ${b(533.606)}
 L${a(542.296)} ${b(612.978)} C${a(553.139)} ${b(620.689)} ${a(572.84)} ${h} ${a(586.074)} ${h}Z`.replace(/\s+/g,' ');
}
export function galleryMarkup(gallery,assets){
 if(!gallery)return '';
 const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const lookup=new Map(assets.map(asset=>[asset.id,asset]));
 const classes=gallery.captionPlacement==='below'?'story-gallery story-gallery-below':'story-gallery';
 return '<div class="'+classes+'" style="--gallery-columns:'+gallery.columns+'">'+gallery.items.map(item=>{
  const asset=lookup.get(item.assetId);check(asset,'imagem não cadastrada');
  const blend=imageBlendModes.includes(item.blend)?' data-blend="'+item.blend+'"':'';
  return '<figure data-image-occurrence="'+escape(item.id)+'"'+(item.caption?' class="story-gallery-captioned"':'')+(item.sourceId?' data-source-image="'+escape(item.sourceId)+'"':'')+'><img'+blend+' src="'+asset.uri+'" width="'+asset.width+'" height="'+asset.height+'" alt="'+escape(item.caption||asset.name)+'">'+(item.caption?'<figcaption data-lm-text-role="detail">'+escape(item.caption)+'</figcaption>':'')+'</figure>';
 }).join('')+'</div>';
}
export const galleryWebCSS=`.story-page.has-gallery{display:flex;flex-direction:column;justify-content:center;align-items:stretch;gap:32px}.story-page.has-gallery .story-reading{margin:0}.story-page.has-gallery .story-reading:has(h2:empty):not(:has(p)){display:none}.story-gallery{position:relative;z-index:2;display:grid;grid-template-columns:repeat(var(--gallery-columns),minmax(0,1fr));align-items:center;gap:24px;width:100%;min-width:0}.story-gallery:has([data-blend]){z-index:auto}.story-gallery:has([data-blend]) :is(img,figcaption){position:relative;z-index:2}.story-gallery img[data-blend=multiply]{mix-blend-mode:multiply}.story-gallery img[data-blend=screen]{mix-blend-mode:screen}.story-gallery figure{min-width:0;margin:0}.story-gallery img{display:block;width:100%;height:auto;max-height:65svh;object-fit:contain}.story-gallery-captioned{display:grid;grid-template-columns:minmax(0,1fr) min(33.333%,154px);align-items:start;gap:6px}.story-gallery-captioned>img{width:auto;max-width:100%;justify-self:end}.story-gallery figcaption{font-size:var(--lm-type-detail-size,13px);line-height:var(--lm-type-detail-leading,1.35);letter-spacing:var(--lm-type-detail-tracking,.04em);text-align:left;overflow-wrap:anywhere}.story-gallery-below .story-gallery-captioned{display:grid;width:max-content;max-width:100%;justify-self:center;grid-template-columns:minmax(0,1fr);gap:6px}.story-gallery-below .story-gallery-captioned>img{max-width:100%;justify-self:center}.story-gallery-below figcaption{contain:inline-size;white-space:nowrap;text-align:right}@media(max-width:760px){.story-gallery{grid-template-columns:minmax(0,1fr);gap:32px}.story-gallery img{max-height:80svh}.story-page.has-gallery{padding-top:130px;padding-bottom:130px}}`;
