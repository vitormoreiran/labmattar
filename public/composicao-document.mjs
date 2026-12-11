/* LABMATTAR / contrato de projeto v1.
 * Modelo puro, serializavel e reversivel. Nao renderiza nem altera a Matriz.
 * Formatos futuros usam novos adaptadores, nao alteram este schema retroativamente.
 */
import { A4_MILLIMETERS } from './lab-geometry.mjs';
export const DOCUMENT_KIND="labmattar.composition";
export const SCHEMA_VERSION=1;
export const OFFICIAL_M_MASK="/ambiente-editorial/media/m-publicado.svg";
const FORMATS={horizontal:[16,9],vertical:[9,16],quadrado:[1,1],editorial:[Math.SQRT2,1],a4:A4_MILLIMETERS};
const CHOICES={
  color:["neutral","white","black","black-pure","beige","green","red","blue","brown"],
  inkColor:["auto","neutral","white","black","beige","green","red","blue","brown"],
  guides:["nenhuma","margens","grid"],
  type:["alternada","univers","perpetua"],
  background:["color","photo"],
  mContent:["off","solid","photo"],
  mPresentation:["elemento","completo"],
  bodyMode:["oculto","visivel"],
  marker:["none","top","bottom","both"],
  markerFocus:["blur","sharp"],
  symbol:["none","M.svg",...Array.from({length:9},(_,i)=>"vaso_"+String(i+1).padStart(2,"0")+".svg")]
};
const CORNERS=["tl","tr","bl","br"];
const KINDS=["none","brand","symbol","symbol-label","text"];
const SIGNATURE_PRESETS=["none","editorial","navigation","symbol","custom"];
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const copy=v=>JSON.parse(JSON.stringify(v));
function check(condition,message){if(!condition)throw new Error("Documento incompatível: "+message)}
function enumValue(v,options,name){check(typeof v==="string"&&options.includes(v),name);return v}
function bounded(v,min,max,name){check(typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max,name);return v}
function text(v,max,name){check(typeof v==="string"&&v.length<=max,name);return v}
function safeImagePath(v){
  // A compressed local image is embedded in the project JSON, allowing it
  // to reopen on a different computer without hidden browser storage.
  if(typeof v==="string"&&v.length<=5_000_000&&
    /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return true;
  if(typeof v!=="string"||!v.startsWith("/")||v.startsWith("//")||v.includes(".."))return false;
  if(!/[?#]/.test(v))return true;
  // External images must pass through our same-origin auth proxy. Never allow
  // public share links, arbitrary hosts, token parameters or path traversal.
  if(v.startsWith("/api/acervo/public-media?")){
    try{
      const u=new URL(v,"https://acervo.local"),p=u.searchParams;
      return u.origin==="https://acervo.local"&&u.pathname==="/api/acervo/public-media"&&
        [...p.keys()].sort().join(",")==="id,project"&&
        /^[A-Za-z0-9_-]{5,200}$/.test(p.get("id")||"")&&
        /^[A-Za-z0-9_-]{5,200}$/.test(p.get("project")||"");
    }catch{return false;}
  }
  if(!v.startsWith("/api/acervo/media?"))return false;
  try{
    const u=new URL(v,"https://acervo.local");
    const p=u.searchParams;
    if(u.origin!=="https://acervo.local"||u.pathname!=="/api/acervo/media"||
      [...p.keys()].sort().join(",")!=="id,provider")return false;
    const provider=p.get("provider"),id=p.get("id");
    return provider==="google"?/^[A-Za-z0-9_-]{5,200}$/.test(id||""):
      provider==="dropbox"&&/^id:[A-Za-z0-9_=-]{5,200}$/.test(id||"");
  }catch{return false}
}
export function signatureOf(value){
  check(isObject(value)&&isObject(value.slots),"assinatura");
  check(value.folio===undefined||value.folio===true,"numeração da assinatura");
  const slots={};
  for(const corner of CORNERS){
    const slot=value.slots[corner];
    check(isObject(slot),"assinatura "+corner);
    slots[corner]={
      kind:enumValue(slot.kind,KINDS,"tipo do canto "+corner),
      symbol:enumValue(slot.symbol,CHOICES.symbol.slice(1),"símbolo do canto "+corner),
      text:text(slot.text,100,"texto do canto "+corner).replace(/[\r\n]+/g," ")
    };
  }
  return {
    preset:enumValue(value.preset,SIGNATURE_PRESETS,"preset de assinatura"),
    scale:bounded(value.scale,60,140,"escala da assinatura"),
    slots,
    ...(value.folio?{folio:true}:{})
  };
}
export function wordFonts(value,title){
  check(Array.isArray(value)&&value.length<=(String(title).match(/\S+/g)||[]).length,"fontes por palavra");
  return value.map(font=>font===null?null:enumValue(font,["univers","perpetua"],"fonte da palavra"));
}
function bodyFieldsOf(fields){
  check(Array.isArray(fields)&&fields.length<=8,"campos da página");
  return fields.map(field=>{
    check(isObject(field)&&Object.keys(field).length===2,"campo da página");
    const label=text(field.label,48,"rótulo do campo");
    check(label.trim()&&!/[\r\n]/.test(label),"rótulo do campo");
    const value=text(field.value,120,"valor do campo");
    check(!/[\r\n]/.test(value),"valor do campo");
    return {label,value};
  });
}
export function formatRatioFor(format){
  return FORMATS[enumValue(format,Object.keys(FORMATS),"formato")];
}
export function dimensionsFor(format,maxEdge){
  const ratio=formatRatioFor(format);
  check(maxEdge===1920||maxEdge===3840,"perfil de qualidade");
  const a=ratio[0],b=ratio[1],major=Math.max(a,b);
  return {width:Math.round(maxEdge*a/major),height:Math.round(maxEdge*b/major)};
}
function captureState(state,photoCatalog){
  check(isObject(state),"estado do Laboratório");
  check(isObject(photoCatalog),"catálogo de fotografia");
  const subtitle=text(state.subtitle??"",140,"Subtítulo").replace(/[\r\n]+/g," ").trim();
  const clean={
    format:enumValue(state.format,Object.keys(FORMATS),"formato"),
    color:enumValue(state.color,CHOICES.color,"cor"),
    inkColor:enumValue(state.inkColor??"auto",CHOICES.inkColor,"cor do texto"),
    autoInkVersion:bounded(state.autoInkVersion??1,1,2,"perfil de cor automática"),
    photoContrast:bounded(state.photoContrast??20,0,80,"tratamento de leitura"),
    photoEffect:enumValue(state.photoEffect??"auto",["auto","blur","glass"],"efeito da imagem"),
    photoBlur:bounded(state.photoBlur??50,0,100,"intensidade do desfoque"),
    photoGlass:bounded(state.photoGlass??50,0,100,"reflexo do vidro"),
    ...(state.photoZoom!==undefined&&state.photoZoom!==100?{photoZoom:bounded(state.photoZoom,100,200,"ampliação da fotografia")}:{}),
    margin:bounded(state.margin,4,16,"margem"),
    guides:enumValue(state.guides,CHOICES.guides,"guias"),
    ...(state.hideSignature===true?{hideSignature:true}:{}),
    marker:text(state.marker,40,"marcadores"),
    markerFocus:enumValue(state.markerFocus??"blur",CHOICES.markerFocus,"nitidez dos marcadores"),
    textWidth:bounded(state.textWidth,40,100,"largura de leitura"),
    ...(state.textInset===undefined?{}:{textInset:bounded(state.textInset,4,16,"recuo da régua de leitura")}),
    ...(state.textAlign===undefined?{}:{textAlign:enumValue(state.textAlign,["center"],"alinhamento da leitura")}),
    ...(state.roleScales===undefined?{}:{roleScales:{
      subtitle:bounded(state.roleScales?.subtitle,70,140,"escala do subtítulo"),
      body:bounded(state.roleScales?.body,70,140,"escala do corpo"),
      detail:bounded(state.roleScales?.detail,70,140,"escala do detalhe")
    }}),
    textPositionY:bounded(state.textPositionY??50,0,100,"posição vertical do texto"),
    titleScale:bounded(state.titleScale,70,140,"escala do título"),
    type:enumValue(state.type,CHOICES.type,"tratamento do título"),
    background:enumValue(state.background,CHOICES.background,"fundo"),
    mContent:enumValue(state.mContent,CHOICES.mContent,"conteúdo do M"),
    mPresentation:enumValue(state.mPresentation,CHOICES.mPresentation,"apresentação do M"),
    photo:text(state.photo,30,"foto"),
    mScale:bounded(state.mScale,0,200,"escala do M"),
    ...(state.mContinuousVersion===1?{mContinuousVersion:1}:{}),
    mPositionY:bounded(state.mPositionY??50,0,100,"posição vertical do M"),
    mExpandedPositionY:bounded(state.mContinuousVersion===1?(state.mPositionY??50):(state.mExpandedPositionY??50),0,100,"posição vertical do M expandido"),
    mCaption:text(state.mCaption??"",100,"legenda do elemento"),
    focusX:bounded(state.focusX,0,100,"foco horizontal"),
    focusY:bounded(state.focusY,0,100,"foco vertical"),
    symbol:enumValue(state.symbol,CHOICES.symbol,"símbolo"),
    title:text(state.title,140,"Título"),
    titleFonts:wordFonts(state.titleFonts??[],state.title),
    ...(subtitle?{subtitle}:{}),
    ...(state.readingDetail?{readingDetail:text(state.readingDetail,80,"Detalhe da página")}:{}),
    body:text(state.body,1400,"Corpo"),
    bodyColumns:enumValue(state.bodyColumns??"1",["1","2","3"],"colunas do Corpo"),
    ...(state.bodyFields===undefined?{}:{bodyFields:bodyFieldsOf(state.bodyFields)}),
    bodyMode:enumValue(state.bodyMode,CHOICES.bodyMode,"visibilidade do Corpo"),
    kicker:text(state.kicker,80,"identificação superior"),
    footerLeft:text(state.footerLeft,100,"identificação inferior esquerda"),
    footerRight:text(state.footerRight,100,"identificação inferior direita"),
    signature:signatureOf(state.signature)
  };
  check(Number.isInteger(clean.autoInkVersion),"perfil de cor automática");
  check(CHOICES.marker.includes(clean.marker),"marcadores do M");
  check(Object.hasOwn(photoCatalog,clean.photo)&&safeImagePath(photoCatalog[clean.photo]),"fotografia do catálogo local");
  return clean;
}
function assetList(state,photoCatalog){
  const result=[
    {id:"identity:m-mask",type:"vector",uri:OFFICIAL_M_MASK,source:"identidade-oficial"},
    {id:"photo:"+state.photo,type:"image",uri:photoCatalog[state.photo],source:state.photo.startsWith("loc-")?"arquivo-local":state.photo.startsWith("ext-")?"acervo-privado":"prévia-local",masterVerified:false}
  ];
  const refs=new Set();
  if(state.symbol!=="none")refs.add(state.symbol);
  for(const slot of Object.values(state.signature.slots)){
    if(slot.kind==="brand")refs.add("mattar.svg");
    else if(slot.kind==="symbol"||slot.kind==="symbol-label")refs.add(slot.symbol);
  }
  for(const file of [...refs].sort()){
    result.push({id:"identity:"+file,type:"vector",uri:"/identidade/"+file,source:"identidade-oficial"});
  }
  return result;
}
export function createProductionDocument({state,photoCatalog,maxEdge=3840}){
  const s=captureState(state,photoCatalog);
  const dimensions=dimensionsFor(s.format,maxEdge);
  return {
    kind:DOCUMENT_KIND,
    schemaVersion:SCHEMA_VERSION,
    identity:{id:"LABMATTAR",textRoles:s.subtitle?["title","subtitle","body","detail"]:["title","body","detail"],mMaskAssetId:"identity:m-mask"},
    pages:[{
      id:"page-1",
      surface:{format:s.format,color:s.color,background:s.background,guides:s.guides,marginPercent:s.margin,
        ...(s.hideSignature?{hideSignature:true}:{})},
      reading:{widthPercent:s.textWidth,positionYPercent:s.textPositionY,
        ...(s.textInset===undefined?{}:{insetPercent:s.textInset}),...(s.textAlign?{alignment:s.textAlign}:{}),
        ...(s.roleScales?{roleScales:s.roleScales}:{})},
      text:{
        inkColor:s.inkColor,autoInkVersion:s.autoInkVersion,
        title:{role:"title",value:s.title,treatment:s.type,scalePercent:s.titleScale,wordFonts:s.titleFonts},
        ...(s.subtitle?{subtitle:{role:"subtitle",value:s.subtitle}}:{}),
        body:{role:"body",value:s.body,visible:s.bodyMode==="visivel",
          ...(s.bodyColumns==="1"?{}:{columns:Number(s.bodyColumns)}),...(s.bodyFields?{fields:s.bodyFields}:{})},
        detail:{role:"detail",...(s.readingDetail?{label:s.readingDetail}:{}),
          metadata:{kicker:s.kicker,footerLeft:s.footerLeft,footerRight:s.footerRight},signature:s.signature}
      },
      media:{photoAssetId:"photo:"+s.photo,photoKey:s.photo,photoContrastPercent:s.photoContrast,photoEffect:s.photoEffect,photoBlurPercent:s.photoBlur,photoGlassPercent:s.photoGlass,focalPoint:{x:s.focusX,y:s.focusY},...(s.photoZoom!==undefined?{photoZoomPercent:s.photoZoom}:{})},
      m:{maskAssetId:"identity:m-mask",content:s.mContent,presentation:s.mPresentation,
        ...(s.mContinuousVersion===1?{continuousVersion:1}:{}),
        scalePercent:s.mScale,positionYPercent:s.mPositionY,expandedPositionYPercent:s.mExpandedPositionY,caption:s.mCaption,marker:s.marker,markerFocus:s.markerFocus,legacySymbol:s.symbol}
    }],
    assets:assetList(s,photoCatalog),
    output:{format:"image/png",maxEdge,...dimensions,reference:"laboratorio-canvas-2d",masterVerified:false},
    motion:{engine:"matriz-vetorial",projectRef:null,status:"não-vinculado",
      catalogPath:"tools/matriz-vetorial/src/library.json"}
  };
}
export function readProductionDocument(doc,photoCatalog){
  check(isObject(doc)&&doc.kind===DOCUMENT_KIND&&doc.schemaVersion===SCHEMA_VERSION,"versão do documento");
  check(doc.identity?.id==="LABMATTAR"&&doc.identity?.mMaskAssetId==="identity:m-mask","origem da identidade");
  check(Array.isArray(doc.pages)&&doc.pages.length===1,"somente uma página neste contrato");
  check(Array.isArray(doc.assets),"manifesto de assets");
  const page=doc.pages[0], t=page.text||{},m=page.m||{},media=page.media||{};
  check(page.id==="page-1"&&m.maskAssetId==="identity:m-mask","vetor oficial da página");
  check(typeof media.photoKey==="string"&&media.photoAssetId==="photo:"+media.photoKey,"fotografia da página");
  check(doc.assets.some(a=>a.id==="identity:m-mask"&&a.uri===OFFICIAL_M_MASK&&a.type==="vector"),"M oficial");
  check(doc.assets.some(a=>a.id===media.photoAssetId&&a.uri===photoCatalog?.[media.photoKey]&&a.type==="image"),"origem da fotografia");
  check(doc.motion?.engine==="matriz-vetorial"&&doc.motion?.projectRef===null,"referência de motion ainda não suportada");
  check(doc.output?.format==="image/png","perfil de saída");
  const expected=dimensionsFor(page.surface?.format,doc.output.maxEdge);
  check(doc.output.width===expected.width&&doc.output.height===expected.height,"dimensões da página");
  const state={
    format:page.surface.format,color:page.surface.color,inkColor:t.inkColor??"auto",autoInkVersion:t.autoInkVersion??1,photoContrast:media.photoContrastPercent??20,photoEffect:media.photoEffect??"auto",photoBlur:media.photoBlurPercent??50,photoGlass:media.photoGlassPercent??50,margin:page.surface.marginPercent,
    guides:page.surface.guides,marker:m.marker,markerFocus:m.markerFocus??"blur",textWidth:page.reading?.widthPercent,textPositionY:page.reading?.positionYPercent??50,
    ...(page.surface.hideSignature===undefined?{}:{hideSignature:page.surface.hideSignature}),
    ...(page.reading?.insetPercent===undefined?{}:{textInset:page.reading.insetPercent}),
    ...(page.reading?.alignment===undefined?{}:{textAlign:page.reading.alignment}),
    ...(page.reading?.roleScales===undefined?{}:{roleScales:page.reading.roleScales}),
    titleScale:t.title?.scalePercent,titleFonts:t.title?.wordFonts??[],type:t.title?.treatment,background:page.surface.background,
    mContent:m.content,mPresentation:m.presentation,mContinuousVersion:m.continuousVersion===1?1:undefined,photo:media.photoKey,mScale:m.scalePercent,mPositionY:m.positionYPercent??50,mExpandedPositionY:m.expandedPositionYPercent??50,mCaption:m.caption??"",
    focusX:media.focalPoint?.x,focusY:media.focalPoint?.y,photoZoom:media.photoZoomPercent,symbol:m.legacySymbol,
    title:t.title?.value,body:t.body?.value,bodyMode:t.body?.visible===true?"visivel":"oculto",
    bodyColumns:String(t.body?.columns??1),
    ...(t.subtitle===undefined?{}:{subtitle:t.subtitle?.value}),
    ...(t.detail?.label===undefined?{}:{readingDetail:t.detail.label}),
    ...(t.body?.fields===undefined?{}:{bodyFields:t.body.fields}),
    kicker:t.detail?.metadata?.kicker,footerLeft:t.detail?.metadata?.footerLeft,
    footerRight:t.detail?.metadata?.footerRight,signature:t.detail?.signature
  };
  check(t.title?.role==="title"&&t.body?.role==="body"&&t.detail?.role==="detail","funções de texto");
  if(t.subtitle!==undefined)check(t.subtitle?.role==="subtitle"&&typeof t.subtitle.value==="string","Subtítulo");
  return captureState(state,photoCatalog);
}
export function verifyRoundTrip(doc,photoCatalog){
  const state=readProductionDocument(doc,photoCatalog);
  const normalized=createProductionDocument({state,photoCatalog,maxEdge:doc.output.maxEdge});
  // Earlier v1 documents have no markerFocus. Keep them readable without
  // inventing a new schema version; a missing value means blur in markers.
  if(doc.pages[0].m.markerFocus===undefined)delete normalized.pages[0].m.markerFocus;
  if(doc.pages[0].m.positionYPercent===undefined)delete normalized.pages[0].m.positionYPercent;
  if(doc.pages[0].m.expandedPositionYPercent===undefined)delete normalized.pages[0].m.expandedPositionYPercent;
  if(doc.pages[0].reading.positionYPercent===undefined)delete normalized.pages[0].reading.positionYPercent;
  if(doc.pages[0].m.caption===undefined)delete normalized.pages[0].m.caption;
  if(doc.pages[0].text.title.wordFonts===undefined)delete normalized.pages[0].text.title.wordFonts;
  // Legacy documents preserve their 20% treatment and original automatic red ink.
  if(doc.pages[0].media.photoContrastPercent===undefined)delete normalized.pages[0].media.photoContrastPercent;
  if(doc.pages[0].media.photoEffect===undefined)delete normalized.pages[0].media.photoEffect;
  if(doc.pages[0].media.photoBlurPercent===undefined)delete normalized.pages[0].media.photoBlurPercent;
  if(doc.pages[0].media.photoGlassPercent===undefined)delete normalized.pages[0].media.photoGlassPercent;
  if(doc.pages[0].text.autoInkVersion===undefined)delete normalized.pages[0].text.autoInkVersion;
  // Legacy v1 documents remain readable without a color field.
  if(doc.pages[0].text.inkColor===undefined)delete normalized.pages[0].text.inkColor;
  check(JSON.stringify(doc)===JSON.stringify(normalized),"documento alterado ou campos não reconhecidos");
  return state;
}
