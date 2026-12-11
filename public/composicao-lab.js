/* LABMATTAR / laboratório de composição. Somente demonstração; não altera tokens oficiais. */
(()=>{
  "use strict";
  const by=id=>document.getElementById(id);
  const board=by("labArtboard");
  if(!board)return;
  const storageKey="labmattar-composicao-lab-v1";
  const thumbnailMode=new URLSearchParams(location.search).get("thumbnail")==="1";
  const signatureSymbols=new Set(["M.svg",...Array.from({length:9},(_,i)=>"vaso_"+String(i+1).padStart(2,"0")+".svg")]);
  const signatureCorners=["tl","tr","bl","br"];
  const signatureKinds=new Set(["none","brand","symbol","symbol-label","text"]);
  const freshSignature=()=>({
    preset:"editorial",scale:100,
    slots:{
      tl:{kind:"text",symbol:"M.svg",text:"LABMATTAR / 2026"},
      tr:{kind:"none",symbol:"vaso_03.svg",text:""},
      bl:{kind:"text",symbol:"M.svg",text:"GASTROPERFORMANCE & FOOD DESIGN"},
      br:{kind:"text",symbol:"M.svg",text:"LABMATTAR / IDENTIDADE VISUAL"}
    }
  });
  function sanitizeSignature(input,legacy){
    const fresh=freshSignature();
    if(!input||typeof input!=="object"){
      if(legacy&&typeof legacy==="object"){
        for(const [corner,key] of [["tl","kicker"],["bl","footerLeft"],["br","footerRight"]])
          if(typeof legacy[key]==="string")fresh.slots[corner].text=legacy[key].slice(0,100);
        if(signatureSymbols.has(legacy.symbol))
          fresh.slots.tr={kind:"symbol",symbol:legacy.symbol,text:""};
      }
      return fresh;
    }
    const result={preset:["none","editorial","navigation","symbol","custom"].includes(input.preset)?input.preset:"custom",
      scale:Math.max(60,Math.min(140,Math.round(Number(input.scale)||100))),slots:{},
      ...(input.folio===true?{folio:true}:{})};
    for(const corner of signatureCorners){
      const source=input.slots?.[corner],base=fresh.slots[corner];
      result.slots[corner]={
        kind:signatureKinds.has(source?.kind)?source.kind:base.kind,
        symbol:signatureSymbols.has(source?.symbol)?source.symbol:base.symbol,
        text:typeof source?.text==="string"?source.text.replace(/[\r\n]+/g," ").slice(0,100):base.text
      };
    }
    return result;
  }
  const defaultMetadata={
    photoContrast:40,photoEffect:"auto",photoBlur:50,photoGlass:50,photoZoom:100,autoInkVersion:2,mPositionY:50,mExpandedPositionY:50,textPositionY:50,mCaption:"",titleFonts:[],
    subtitle:"",
    kicker:"LABMATTAR / 2026",
    footerLeft:"GASTROPERFORMANCE & FOOD DESIGN",
    footerRight:"LABMATTAR / IDENTIDADE VISUAL",
    signature:freshSignature()
  };
  const presets={
    tipografia:{
      format:"horizontal",color:"neutral",inkColor:"auto",margin:7,guides:"nenhuma",
      textWidth:61,titleScale:100,type:"alternada",
      background:"color",mContent:"off",mPresentation:"elemento",photo:"64",marker:"none",markerFocus:"blur",mScale:60,focusX:50,focusY:50,symbol:"none",
      title:"PRÁTICAS\nMATERIAIS E\nPROCESSOS",
      body:"Uma experiência de encontro entre diferentes formas de sentir e perceber o mundo.",bodyMode:"oculto",bodyColumns:"1",
      ...defaultMetadata
    },
    mascara:{
      format:"horizontal",color:"neutral",inkColor:"auto",margin:7,guides:"margens",
      textWidth:40,titleScale:95,type:"alternada",
      background:"color",mContent:"photo",mPresentation:"elemento",photo:"64",marker:"none",markerFocus:"blur",mScale:50,focusX:50,focusY:50,symbol:"none",
      title:"CADA CORPO\nABRE UM\nMUNDO",
      body:"Uma experiência de encontro entre diferentes formas de sentir e perceber o mundo.",bodyMode:"visivel",bodyColumns:"1",
      ...defaultMetadata
    },
    imagem:{
      format:"horizontal",color:"neutral",inkColor:"auto",margin:7,guides:"nenhuma",
      textWidth:80,titleScale:95,type:"alternada",
      background:"photo",mContent:"off",mPresentation:"elemento",photo:"179",marker:"none",markerFocus:"blur",mScale:60,focusX:50,focusY:50,symbol:"none",
      title:"CADA CORPO\nABRE UM MUNDO",
      body:"Uma gastroperformance que investiga a sinestesia como possibilidade de encontro entre diferentes formas de sentir e perceber o mundo.",bodyMode:"visivel",bodyColumns:"1",
      ...defaultMetadata
    }
  };
  const fields={
    format:"labFormat",color:"labColor",inkColor:"labInkColor",photoContrast:"labPhotoContrast",photoEffect:"labPhotoEffect",photoBlur:"labPhotoBlur",photoGlass:"labPhotoGlass",margin:"labMargin",guides:"labGuides",
    marker:"labMarker",markerFocus:"labMarkerFocus",textWidth:"labTextWidth",
    titleScale:"labTitleScale",type:"labType",background:"labBackground",mContent:"labMContent",photo:"labPhoto",
    mScale:"labMScale",mPositionY:"labMPositionY",mExpandedPositionY:"labMExpandedPositionY",textPositionY:"labTextPositionY",mCaption:"labMCaption",mPresentation:"labMPresentation",focusX:"labFocusX",
    focusY:"labFocusY",symbol:"labSymbol",title:"labTitleInput",
    subtitle:"labSubtitleInput",body:"labBodyInput",bodyMode:"labBodyMode",bodyColumns:"labBodyColumns"
  };
  const numeric=new Set(["margin","textWidth","titleScale","mScale","focusX","focusY","photoContrast","photoBlur","photoGlass","mPositionY","mExpandedPositionY","textPositionY"]);
  // Institutional colors from design/identity-system.json plus the pure-black surface.
  const palette=Object.freeze({
    neutral:"#F7F6F2",white:"#FFFFFF",black:"#181818","black-pure":"#000000",
    beige:"#E6DBCF",green:"#8FD81B",red:"#E22E24",
    blue:"#1F3554",brown:"#5B463E"
  });
  // New compositions use a readable default; saved projects retain their original profile.
  const automaticInk=Object.freeze({
    neutral:"black",white:"black",black:"white","black-pure":"white",beige:"black",
    green:"black",red:"white",blue:"white",brown:"white"
  });
  function contrastRatio(foreground,background){
    const light=hex=>{
      const parts=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
      const [r,g,b]=parts.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      return .2126*r+.7152*g+.0722*b;
    };
    const a=light(foreground),b=light(background);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  }
  function updateInkContrast(effectiveBackground,ink){
    const note=by("labInkContrast");
    if(!note)return;
    if(effectiveBackground==="photo"){
      note.dataset.contrast="image";
      note.textContent="Sobre fotografia ou vídeo, confira o contraste no enquadramento.";
      return;
    }
    const ratio=contrastRatio(ink,palette[state.color]);
    note.dataset.contrast=ratio>=4.5?"ok":"warning";
    note.textContent=ratio>=4.5?
      "Contraste adequado para leitura.":
      "Contraste baixo: escolha outra cor de texto ou fundo.";
  }
  const photos={
    "64":"/ambiente-editorial/media/BOXDOSENTIR-64.jpg",
    "179":"/ambiente-editorial/media/BOXDOSENTIR-179.jpg",
    "151":"/ambiente-editorial/media/BOXDOSENTIR-151.jpg"
  };
  const workspace=new URLSearchParams(location.search);
  const mesaPhotoPicker=workspace.get('embedded')==='mesa'&&workspace.get('workspace')==='edit';
  const photoChoices=document.querySelector('.lm-ctrl-photos');
  const referencePhoto=photoChoices?.firstElementChild;
  function registerPhotoChoice({photoKey,name,provider,original}){
    const select=by('labPhoto');
    if([...select.options].some(option=>option.value===photoKey))return;
    const restoredName=/^Fotografia (?:local )?do projeto$/.test(name);
    const label=mesaPhotoPicker&&restoredName?'Foto '+String(select.options.length-2).padStart(2,'0'):String(name||'Fotografia').slice(0,100);
    select.add(new Option(mesaPhotoPicker?label:label+' / '+provider,photoKey));
    if(!photoChoices)return;
    const button=document.createElement('button');
    button.type='button';button.className='lm-ctrl-choice';
    button.dataset.labChoice='photo';button.dataset.value=photoKey;
    button.setAttribute('aria-label',label);
    button.title=label;
    const visual=document.createElement('span');
    visual.className='lm-ctrl-visual';visual.setAttribute('aria-hidden','true');
    const tile=document.createElement('span');tile.className='lm-ctrl-mini-photo';
    const image=document.createElement('img');
    image.alt='';image.loading='lazy';image.decoding='async';
    const fallback=document.createElement('span');fallback.className='lm-ctrl-photo-fallback';
    fallback.textContent='Sem prévia';fallback.hidden=true;
    const thumbnail=provider==='public'?original.replace('/public-media?','/public-thumb?'):original;
    image.addEventListener('error',()=>{
      if(image.getAttribute('src')!==original){image.src=original;return;}
      image.hidden=true;fallback.hidden=false;tile.classList.add('is-missing');
    });
    image.src=thumbnail;
    tile.append(image,fallback);visual.append(tile);
    const caption=document.createElement('span');
    caption.className='lm-ctrl-name';caption.textContent=label;
    button.append(visual,caption);
    photoChoices.insertBefore(button,mesaPhotoPicker?referencePhoto:null);
  }
  // Only same-origin media endpoints are accepted. Credentials never enter state.
  const externalMedia=new Map();
  function loadExternalMedia(){
    try{
      const cached=JSON.parse(sessionStorage.getItem("lm-acervo-selected")||"null");
      if(cached && /^(google|dropbox|public)$/.test(cached.provider)&&
        /^ext-[a-z0-9]+$/.test(cached.photoKey)&&
        typeof cached.id==="string"&&cached.id.length<220){
        const url=cached.provider==="public"?
          "/api/acervo/public-media?project="+encodeURIComponent(cached.projectId)+"&id="+encodeURIComponent(cached.id):
          "/api/acervo/media?provider="+cached.provider+"&id="+encodeURIComponent(cached.id);
        photos[cached.photoKey]=url;
        externalMedia.set(cached.photoKey,{...cached,original:url});
        registerPhotoChoice({...cached,original:url});
      }
    }catch{}
  }
  loadExternalMedia();
  const formatNames={
    horizontal:"HORIZONTAL / 16:9",vertical:"VERTICAL / 9:16",
    quadrado:"QUADRADO / 1:1",editorial:"EDITORIAL / √2:1",a4:"A4 / 210 × 297 MM"
  };
  const formatRatio={horizontal:16/9,vertical:9/16,quadrado:1,editorial:Math.SQRT2,a4:210/297};
  const mAspect=990.08/743.18;
  const maxMScale=()=>200;
  // O valor 200 identifica o expandido nos projetos salvos. Na Mesa,
  // a escala do integral ocupa todo o controle e a aplicação é escolhida à parte.
  const displayedMScale=value=>value>=200?100:Math.round(value*(mesaPhotoPicker?100:99)/199);
  const storedMScale=value=>value>=100?200:Math.round(value*199/99);
  // The expanded M leads new studies. Legacy defaults remain available to
  // sanitize older projects without changing their authored presentation.
  const defaultPreset='expandido';
  presets.expandido={...presets.mascara,mScale:200,mPositionY:50,mExpandedPositionY:50,mContinuousVersion:1,mPresentation:'completo',guides:'nenhuma',bodyMode:'oculto'};
  let activePreset=defaultPreset,frame=0;
  const copy=v=>({...v});
  function sanitize(data){
    const result=copy(presets.tipografia);
    if(!data||typeof data!=="object")return result;
    for(const [key,id] of Object.entries(fields)){
      const el=by(id),value=data[key];
      if(numeric.has(key)){
        // O projeto aceita 1–140%. O controle anterior pode pertencer a outro
        // formato; seus limites DOM não podem truncar o valor restaurado.
        const val=Number(value),min=key==='mScale'?0:Number(el.min),max=key==='mScale'?200:Number(el.max);
        if(Number.isFinite(val))result[key]=Math.max(min,Math.min(max,val));
      }else if(key==="title"||key==="subtitle"||key==="body"||key==="mCaption"){
        if(typeof value==="string")result[key]=value.slice(0,Number(el.maxLength)>0?el.maxLength:400);
      }else if(Array.from(el.options).some(option=>option.value===value)){
        result[key]=value;
      }
    }
    for(const [key,max] of [["kicker",80],["footerLeft",100],["footerRight",100]]){
      if(typeof data[key]==="string")result[key]=data[key].replace(/[\r\n]+/g," ").slice(0,max);
    }
    result.titleFonts=Array.isArray(data.titleFonts)?data.titleFonts.slice(0,(result.title.match(/\S+/g)||[]).length).map(f=>["univers","perpetua"].includes(f)?f:null):[];
    if(Array.isArray(data.bodyFields))result.bodyFields=data.bodyFields.slice(0,8)
      .filter(field=>typeof field?.label==="string"&&field.label.trim()&&typeof field.value==="string")
      .map(({label,value})=>({label:label.replace(/[\r\n]+/g," ").slice(0,48),value:value.replace(/[\r\n]+/g," ").slice(0,120)}));
    if(data.photoContrast===undefined)result.photoContrast=20;
    if(Number.isFinite(data.photoZoom))result.photoZoom=Math.max(100,Math.min(200,data.photoZoom));
    if(Number.isFinite(data.textInset))result.textInset=Math.max(4,Math.min(16,data.textInset));
    if(data.hideSignature===true)result.hideSignature=true;
    if(data.textAlign==="center")result.textAlign="center";
    if(data.roleScales)result.roleScales=Object.fromEntries(["subtitle","body","detail"].map(role=>{
      const value=data.roleScales[role];
      return [role,Number.isFinite(value)?Math.max(70,Math.min(140,value)):100];
    }));
    if(typeof data.readingDetail==="string")result.readingDetail=data.readingDetail.replace(/[\r\n]+/g," ").slice(0,80).trim();
    // M antigo expandido não tinha escala editável; conservar sua aparência ao migrar.
    if(data.mContinuousVersion!==1&&result.mPresentation==='completo'){
      result.mScale=200;
      result.mPositionY=Number.isFinite(Number(data.mExpandedPositionY))?Number(data.mExpandedPositionY):50;
    }
    result.mContinuousVersion=1;
    result.mPresentation=result.mScale>=200?'completo':'elemento';
    result.mExpandedPositionY=result.mPositionY;
    result.signature=sanitizeSignature(data.signature,data);
    result.autoInkVersion=data.autoInkVersion===2?2:1;
    return result;
  }
  let state=copy(presets[defaultPreset]);
  try{const saved=thumbnailMode?null:JSON.parse(localStorage.getItem(storageKey));if(saved)state=sanitize(saved)}catch{}
  // M's material survives a temporary "Sem M"; the visible application
  // controls do not create another data model or change the document schema.
  let lastMContent=state.mContent==="off"?(state.background==="photo"?"photo":"solid"):state.mContent;
  // Format-specific reading widths are genuine layout decisions, not zoom.
  // Switching aspect ratios recomposes the text and restores an author's
  // previous column width when they return to that format.
  // The editorial sheet is wide but shorter than the other formats: its default
  // reading column needs room for authored title groups and visible body/footer.
  // The user may still narrow the column; overflow remains a validation error.
  const formatReadingWidths={horizontal:61,vertical:100,quadrado:90,editorial:90,a4:100};
  const rememberedReadingWidths=new Map([[state.format,state.textWidth]]);
  const rememberedMScales=new Map();
  function rememberMScale(format,scale){
    if(!mesaPhotoPicker||scale<200)rememberedMScales.set(format,scale);
  }
  rememberMScale(state.format,state.mScale);
  let mScaleRange=null;
  const previewImg=by("labAmbientPhoto"),maskImg=by("labMaskPhoto"),markerImg=by("labMarkerPhoto"),mark=by("labSignature");
  const title=by("labRenderedTitle"),subtitle=by("labRenderedSubtitle"),body=by("labRenderedBody"),copyArea=by("labCopy");
  const pageDetail=document.createElement("small");
  pageDetail.className="lm-lab-reading-detail";
  pageDetail.dataset.lmTextRole="detail";
  title.before(pageDetail);
  const bodyFields=document.createElement("dl");
  bodyFields.className="lm-lab-body-fields";
  bodyFields.hidden=true;
  body.before(bodyFields);
  const kicker=by("labKicker"),footerLeft=by("labFooterLeft"),footerRight=by("labFooterRight");
  const editorTabs=[];
  const editorPanels=[...document.querySelectorAll("[data-lab-panel]")];
  const validPanels=["pagina","texto","imagem"];
  let activePanel="pagina";
  function selectPanel(name){
    if(validPanels.includes(name))activePanel=name;
    if(document.body.hasAttribute("data-mesa-compor")){
      const inspector=by("laboratorio").querySelector(".lm-lab-inspector");
      if(inspector.dataset.workspaceContext!=="edit")window.LabPages?.workspace("edit");
      if(inspector.dataset.mesaModule!=="texto")inspector.querySelector('[data-mobile-module="texto"]')?.click();
      return;
    }
    for(const panel of editorPanels)panel.hidden=false;
  }
  selectPanel(activePanel);
  function setFieldVisible(id,visible){
    const input=by(id);
    const wrapper=input?.closest(".lm-lab-field,.lm-ctrl-focus-field");
    if(wrapper)wrapper.hidden=!visible;
  }
  function syncInputs(){
    for(const [key,id] of Object.entries(fields)){
      const input=by(id);if(numeric.has(key))input.step=Number.isInteger(state[key])?'1':'any';
      input.value=String(key==='mScale'?displayedMScale(state[key]):state[key]);
    }
    const markerActive=state.marker!=="none" && !(state.mContent!=="off"&&state.mPresentation==="completo");
    const mActive=state.mContent!=="off";
    const backgroundPhoto=state.background==="photo"||state.mContent==="photo";
    const activeImage=backgroundPhoto;
    by("labPhotoEffects").hidden=!activeImage;
    by("labPhotoEffect").disabled=!activeImage;
    by("labPhotoBlur").disabled=!activeImage;
    by("labPhotoGlassField").hidden=!activeImage||state.photoEffect!=="glass";
    by("labPhotoGlass").disabled=!activeImage||state.photoEffect!=="glass";
    const backdropContext=by("labBackdropContext");
    if(backdropContext)backdropContext.textContent=backgroundPhoto?
      markerActive?"Mesma fotografia, duas nitidezes. Os marcadores recortam a variante escolhida; o restante recebe a variante oposta.":
      state.mContent==="photo"?"A mesma fotografia ocupa o M e o fundo, sem preenchimentos sólidos.":"A fotografia permanece nítida, salvo ajuste pelos marcadores.":
      "Composição de cor: M sólido e marcadores cromáticos disponíveis.";
    const canBrowsePhotos=mesaPhotoPicker||activeImage;
    by('labPhoto').disabled=!canBrowsePhotos;
    for(const key of ['focusX','focusY'])by(fields[key]).disabled=!activeImage;
    const fullM=mActive&&state.mPresentation==="completo";
    by("labMPresentationField").hidden=false;
    // Choosing Elemento or Completo also enables the M from "Sem M".
    by("labMPresentation").disabled=false;
    by("labMScale").disabled=!mActive||(mesaPhotoPicker&&fullM);
    by("labMPresentationHint").textContent=!mActive?
      (mesaPhotoPicker?"Escolha M integral ou M expandido.":"Selecione Expandido ou Elemento para aplicar o M."):
      fullM?
      "Expandido: ocupa toda a altura da página, com proporção preservada. O recorte acompanha o formato.":
      "Elemento: M inteiro, centralizado e com escala ajustável.";
    by("labMScale").closest(".lm-m-scale-field").dataset.scaleLocked=String(fullM);
    by("labColor").disabled=state.background==="photo";
    by("labInkColor").disabled=false;
    by("labMarker").disabled=fullM;
    by("labMContentField").hidden=!mActive;
    by("labOpenPhotoFromM").hidden=!(mActive&&backgroundPhoto);
    // M material is independent from the surface: color or image in every format.
    const solidChoice=document.querySelector('[data-lab-choice="mContent"][data-value="solid"]');
    if(solidChoice)solidChoice.hidden=false;
    by("labMContent").querySelector('option[value="solid"]').disabled=false;
    const focusField=by("labMarkerFocusField");
    if(focusField)focusField.hidden=!(markerActive&&backgroundPhoto);
    by("labMarkerFocus").disabled=!(markerActive&&backgroundPhoto);
    // Progressive disclosure: only relevant controls occupy inspector space.
    // Markers are independent of the central M, except in Completo.
    setFieldVisible("labColor",state.background==="color");
    setFieldVisible('labPhoto',canBrowsePhotos);
    for(const id of ["labFocalPreview","labFocusX","labFocusY","labPhotoContrast"])setFieldVisible(id,activeImage);
    setFieldVisible("labMScale",mActive&&(!mesaPhotoPicker||!fullM));
    setFieldVisible("labMarker",!fullM);
    for(const key of numeric){
      by("lab"+key.charAt(0).toUpperCase()+key.slice(1)+"Value").textContent=(key==='mScale'?displayedMScale(state[key]):state[key])+"%";
      const precision=by("labPrecision-"+key);
      if(precision){
        precision.value=key==='mScale'?displayedMScale(state[key]):state[key];
        precision.min=by(fields[key]).min;precision.max=by(fields[key]).max;
        precision.step=by(fields[key]).step;
        precision.disabled=by(fields[key]).disabled;
      }
      const slider=by(fields[key]),limits=slider.nextElementSibling;
      if(limits?.classList.contains('lm-ctrl-range-limits')){
        limits.firstElementChild.textContent=slider.min+'%';limits.lastElementChild.textContent=slider.max+'%';
      }
    }

    // Visual choice cards and hidden select retain the SAME state.
    // The native controls remain in the DOM for predictable serialization.
    document.querySelectorAll("[data-lab-choice]").forEach(button=>{
      const key=button.dataset.labChoice;
      const select=by(fields[key]);
      const photoInUse=key!=='photo'||!mesaPhotoPicker||(state.background==='photo'&&board.dataset.videoBackground!=='true');
      button.setAttribute("aria-pressed",String(key==="mPresentation"
        ? mActive&&state.mPresentation===button.dataset.value
        : photoInUse&&String(state[key])===button.dataset.value));
      button.disabled=Boolean(select&&select.disabled);
    });
    for(const [key,id] of Object.entries(fields)){
      const input=by(id);
      if(input.type==="range"){
        const min=Number(input.min),max=Number(input.max),value=Number(input.value);
        const percent=max>min?(value-min)*100/(max-min):0;
        input.style.setProperty("--lm-range-progress",percent+"%");
      }
    }
    const signature=by("labSymbolPreview");
    if(signature){
      signature.parentElement.dataset.empty=String(state.symbol==="none");
      if(state.symbol!=="none")signature.src="/identidade/"+state.symbol;
    }
    const focusPreview=by("labFocalPreview");
    if(focusPreview){
      focusPreview.disabled=!activeImage;
      focusPreview.dataset.inactive=String(!activeImage);
      focusPreview.setAttribute("aria-label","Enquadramento da imagem: foco horizontal "+state.focusX+"%, vertical "+state.focusY+"%. Use as setas ou arraste.");
      by("labFocusImage").style.backgroundImage="url('"+photos[state.photo]+"')";
      by("labFocusImage").style.backgroundPosition=state.focusX+"% "+state.focusY+"%";
      by("labFocusImage").style.transformOrigin=state.focusX+"% "+state.focusY+"%";
      by("labFocusImage").style.scale=String(state.photoZoom/100);
      by("labFocusPointer").style.left=state.focusX+"%";
      by("labFocusPointer").style.top=state.focusY+"%";
    }
    // The four diagrams show the actual numeric parameters rather than
    // decorative illustrations that might contradict the live page.
    const diagrams={
      margin:["--lm-mini-margin",state.margin+"%"],
      width:["--lm-mini-width",state.textWidth+"%"],
      title:["--lm-mini-title-scale",String(state.titleScale/100)],
      mask:["--lm-mini-mask-scale",String(state.mScale/100)]
    };
    for(const [key,[prop,value]] of Object.entries(diagrams)){
      document.querySelector('[data-control-effect="'+key+'"]')?.style.setProperty(prop,value);
    }
  }
  function readInputs(changed){
    const next={...state};
    for(const [key,id] of Object.entries(fields)){
      if(key==='mScale'&&mesaPhotoPicker)continue;
      if(state.roleScales&&['margin','textWidth','titleScale'].includes(key))continue;
      const value=by(id).value;
      next[key]=numeric.has(key)?(key==='mScale'?storedMScale(Number(value)):Number(value)):value;
    }
    if(mesaPhotoPicker&&changed==="labMScale"&&state.mPresentation==="elemento")
      next.mScale=Math.round(Number(by("labMScale").value)*199/100);
    if(mesaPhotoPicker&&changed==="labMPresentation"){
      rememberMScale(state.format,state.mScale);
      next.mScale=next.mPresentation==="completo"?200:rememberedMScales.get(state.format)??presets.mascara.mScale;
    }
    state=sanitize(next);
  }
  function save(){
    window.dispatchEvent(new CustomEvent("labmattar:composition-change",{detail:{persist:false}}));
    if(window.LabPages?.persist)return window.LabPages.persist();
    if(thumbnailMode)return;
    try{
      localStorage.setItem(storageKey,JSON.stringify(state));
      by("labSaveState").textContent="Configuração salva neste navegador / não publicada.";
    }catch{by("labSaveState").textContent="Rascunho local / armazenamento indisponível.";}
  }
  function titleTokens(){return state.title.match(/\S+/g)||[];}
  function wordFont(index,lineIndex,lineCount){return state.titleFonts[index]||
    (state.type==="perpetua"||state.type==="alternada"&&lineIndex===Math.min(1,lineCount-1)?"perpetua":"univers");}
  function syncTitleWords(){
    const list=by("labTitleWords");if(!list)return;list.replaceChildren();
    let index=0;const lines=state.title.replace(/\r/g,"").split("\n").map(s=>s.trim()).filter(Boolean);
    lines.forEach((line,lineIndex)=>{for(const token of line.match(/\S+/g)||[]){
      const n=index++,font=wordFont(n,lineIndex,lines.length),button=document.createElement("button");
      button.type="button";button.textContent=token;button.dataset.font=font;button.dataset.wordIndex=String(n);
      button.setAttribute("aria-label",token+" / "+(font==="perpetua"?"Perpetua":"Univers")+" / alternar fonte");
      button.setAttribute("aria-pressed",String(font==="perpetua"));
      button.addEventListener("click",()=>{
        while(state.titleFonts.length<=n)state.titleFonts.push(null);
        state.titleFonts[n]=font==="perpetua"?"univers":"perpetua";renderTitleLines();syncTitleWords();requestMeasurement();save();
      });list.append(button);
    }});
  }
  function remapTitleFonts(before,after,previous=state.titleFonts){
    const a=before.match(/\S+/g)||[],b=after.match(/\S+/g)||[],old=previous||[];
    const lengths=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
    for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
      lengths[i][j]=a[i]===b[j]?lengths[i+1][j+1]+1:Math.max(lengths[i+1][j],lengths[i][j+1]);
    const next=Array(b.length).fill(null);let i=0,j=0;
    while(i<a.length&&j<b.length){if(a[i]===b[j]){next[j]=old[i]||null;i++;j++;}
      else if(lengths[i+1][j]>=lengths[i][j+1])i++;else j++;}
    while(next.length&&next.at(-1)===null)next.pop();state.titleFonts=next;
  }
  function renderTitleLines(){
    title.replaceChildren();let index=0;
    const lines=state.title.replace(/\r/g,"").split("\n").map(s=>s.trim()).filter(Boolean);
    lines.forEach((line,i)=>{
      const span=document.createElement("span");span.className="lm-lab-title-line";
      if(state.type==="perpetua"||state.type==="alternada"&&i===Math.min(1,lines.length-1))span.classList.add("perpetua");
      for(const token of line.match(/\s+|\S+/g)||[]){
        if(/^\s+$/.test(token)){span.append(document.createTextNode(token));continue;}
        const word=document.createElement("span"),font=wordFont(index++,i,lines.length);
        word.className="lm-lab-title-word";word.dataset.font=font;
        word.style.setProperty("font-family",font==="perpetua"?"var(--lm-type-perpetua)":"var(--lm-type-univers)","important");
        word.style.setProperty("letter-spacing",font==="perpetua"?"var(--lm-type-title-perpetua-tracking)":"var(--lm-type-title-tracking)","important");
        word.textContent=token;span.append(word);
      }title.append(span);
    });
  }
  function renderTitle(){
    renderTitleLines();syncTitleWords();
    renderReadingDetail();
    subtitle.textContent=state.subtitle;
    subtitle.hidden=!state.subtitle.trim();
    body.textContent=state.body;
    body.hidden=state.bodyMode!=="visivel";
    body.dataset.columns=state.bodyColumns;
    renderBodyFields();
    kicker.textContent=state.kicker;
    footerLeft.textContent=state.footerLeft;
    footerRight.textContent=state.footerRight;
  }
  function renderReadingDetail(){
    pageDetail.textContent=state.readingDetail??"";
    pageDetail.hidden=!pageDetail.textContent;
  }
  function renderBodyFields(){
    bodyFields.hidden=body.hidden||!state.bodyFields?.length;
    bodyFields.replaceChildren();
    if(bodyFields.hidden)return;
    for(const {label,value} of state.bodyFields){
      const field=document.createElement("div"),key=document.createElement("dt"),entry=document.createElement("dd");
      key.dataset.lmTextRole="detail";key.textContent=label;
      entry.dataset.lmTextRole="body";entry.textContent=value;
      field.append(key,entry);bodyFields.append(field);
    }
  }
  function render(){
    const mMax=maxMScale(state.format);
    // 0–99%: vetor inteiro; 100%: fundo completo com dois vazados.
    mScaleRange={format:state.format,min:0,max:100};
    const mScaleInput=by("labMScale");
    mScaleInput.min="0";mScaleInput.max="100";
    const mPrecision=by("labPrecision-mScale");
    if(mPrecision){mPrecision.min="0";mPrecision.max="100";}
    state.mPresentation=state.mScale>=200?"completo":"elemento";
    state.mExpandedPositionY=state.mPositionY;
    syncInputs();
    board.dataset.format=state.format;
    board.dataset.mPresentation=state.mPresentation;
    const markerActive=state.marker!=="none" && !(state.mContent!=="off"&&state.mPresentation==="completo");
    // Photo compositions use one photographic source in two variants.
    // The marker mask chooses which region is sharp and which has blur.
    // The M is a vector clipping region, never a solid substitute for photo.
    const effectiveBackground=(state.background==="photo"||state.mContent==="photo")?"photo":"color";
    const backdrop=effectiveBackground==="color"?"color":
      markerActive?(state.markerFocus==="sharp"?"blur":"photo"):
      state.mContent==="photo"?"blur":"photo";
    board.dataset.background=effectiveBackground;
    board.dataset.backdrop=backdrop;
    board.dataset.backgroundRequested=state.background;
    if(!markerActive&&effectiveBackground==="photo"&&state.photoEffect!=="auto")board.dataset.backdrop="blur";
    board.dataset.photoEffect=state.photoEffect;
    board.style.setProperty("--lab-photo-blur-multiplier",String(state.photoBlur/50));
    board.style.setProperty("--lab-glass-strength",String(state.photoEffect==="glass"?state.photoGlass/100:0));
    board.dataset.markerBlur=String(markerActive&&effectiveBackground==="photo");
    board.dataset.markerFocus=state.markerFocus;
    board.dataset.mContent=state.mContent;
    board.dataset.guide=state.guides;
    board.dataset.photoText="false";
    board.dataset.mText="false";
    board.style.setProperty("--lab-pad",state.margin+"%");
    board.style.setProperty("--lab-text-width",state.textWidth+"%");
    board.toggleAttribute("data-reading-ruler",state.textInset!==undefined);
    board.toggleAttribute("data-centered-reading",state.textAlign==="center");
    board.style.setProperty("--lab-reading-inset",(state.textInset??state.margin)+"cqw");
    board.style.setProperty("--lab-page-inset",state.margin+"cqw");
    board.style.setProperty("--lab-reading-width-factor",String(state.textWidth/100));
    const roleScales=state.roleScales?{title:state.titleScale,...state.roleScales}:{};
    for(const role of ["title","subtitle","body","detail"]){
      board.style.setProperty(`--lab-type-${role}-scale`,String((roleScales[role]??100)/100));
    }
    board.style.setProperty("--lab-m-size",state.mScale+"%");
    board.style.setProperty("--lab-m-scale-factor",String(state.mScale/200));
    board.style.setProperty("--lab-m-element-fraction",String(state.mScale/199));
    board.style.setProperty("--lab-focus-x",state.focusX+"%");
    board.style.setProperty("--lab-focus-y",state.focusY+"%");
    board.style.setProperty("--lab-photo-zoom",String(state.photoZoom/100));
    board.style.setProperty("--lab-photo-contrast",String(state.photoContrast/100));
    board.style.setProperty("--lab-m-x","50%");
    board.style.setProperty("--lab-m-y","50%");
    by("labMMarkers").dataset.marker=markerActive?state.marker:"none";
    const bg=palette[state.color];
    const automatic=effectiveBackground==="color"?
      palette[state.autoInkVersion===1&&state.color==="red"?"black":automaticInk[state.color]]:palette.neutral;
    const ink=state.inkColor==="auto"?automatic:palette[state.inkColor];
    board.dataset.textColor=state.inkColor;
    board.style.setProperty("--lab-bg",bg);
    board.style.setProperty("--lab-ink",ink);
    // Text color must not also repaint the solid M.
    board.style.setProperty("--lab-m-ink",automatic);
    updateInkContrast(effectiveBackground,ink);
    const src=photos[state.photo];
    for(const image of [previewImg,maskImg,markerImg]){
      if(image.getAttribute("src")!==src)image.src=src;
    }
    syncMarkerMask(markerActive&&effectiveBackground==="photo");
    mark.hidden=state.symbol==="none"||state.hideSignature===true;
    const symbolSrc="/identidade/"+state.symbol;
    if(!mark.hidden&&mark.getAttribute("src")!==symbolSrc)mark.src=symbolSrc;
    renderTitle();
    // One canonical signature is assembled separately from the M image mask.
    window.LabSignatureComposer?.render(state.signature);
    by("labSignatureLayer").hidden=state.hideSignature===true;
    const caption=by("labMCaptionPreview");caption.textContent=state.mCaption;caption.hidden=state.mContent==="off"||state.mPresentation!=="elemento"||!state.mCaption.trim();
    by("labMPositionField").hidden=state.mContent==="off";
    by("labMExpandedPositionField").hidden=true;
    const toggle=by("labMEnabled");if(toggle)toggle.checked=state.mContent!=="off";
    const stateLabel=by("labMScaleState");if(stateLabel)stateLabel.textContent=state.mScale>=200?"EXPANDIDO":state.mScale>=140?"AMPLIADO":"ELEMENTO";
    // Do not carry the previous composition's fitted size into this one.
    title.style.removeProperty("font-size");
    body.style.removeProperty("font-size");
    board.dataset.titleBreak="normal";
    by("labFormatLabel").textContent=formatNames[state.format];
    requestMeasurement();
  }
  window.LabSignatureBridge={
    get:()=>sanitizeSignature(state.signature),
    update:signature=>{
      state.signature=sanitizeSignature(signature);
      window.LabPages?.setSignature?.(state.signature);
      activePreset="";
      render();
      save();
    }
  };
  // Read-only bridge for the versioned production document.  The existing
  // state remains the single source of truth; imports use its normal renderer
  // and local-draft persistence rather than rewriting the canvas DOM.
  window.addEventListener("labmattar:acervo-select",event=>{
    const data=event.detail;
    if(!data || !/^(google|dropbox|public|local|mesa)$/.test(data.provider) ||
      !/^(ext|loc)-[a-z0-9]+$/.test(data.photoKey) ||
      !(data.provider==="local"?/^data:image\/(?:webp|png|jpeg);base64,/.test(data.original||""):
        data.provider==="mesa"?/^ext-mesa[a-z0-9]+$/.test(data.photoKey)&&/^\/mesa-media\/(?:[\w.-]+\/)+[\w.-]+\.(?:jpe?g|png|webp|avif)$/i.test(data.original||"")&&!data.original.includes("..")&&!data.original.includes("/./"):
        data.provider==="public"?(data.original||"").startsWith("/api/acervo/public-media?"):
        (data.original||"").startsWith("/api/acervo/media?")))return;
    photos[data.photoKey]=data.original;
    externalMedia.set(data.photoKey,data);
    const input=by("labPhoto");
    registerPhotoChoice(data);
    if(data.provider!=="local"&&data.provider!=="mesa")try{sessionStorage.setItem("lm-acervo-selected",JSON.stringify({
      provider:data.provider,id:data.id,name:data.name,photoKey:data.photoKey,
      ...(data.projectId?{projectId:data.projectId}:{})
    }))}catch{}
    if(!data.restore){
      input.value=data.photoKey;
      input.dispatchEvent(new Event("change",{bubbles:true}));
    }
  });
  window.LabProductionBridge={
    snapshot:()=>({state:JSON.parse(JSON.stringify(state)),photoCatalog:{...photos}}),
    alignReading:()=>alignTextBlock(),
    previewReading:position=>{alignTextBlock(position);syncSolidContrast();},
    setSignatureVisible:visible=>{
      if(typeof visible!=="boolean"||window.LabPages?.isBusy())return;
      state.hideSignature=!visible;
      render();
      save();
    },
    updateReadingDetail:value=>{
      if(typeof value!=="string"||window.LabPages?.isBusy())return;
      state.readingDetail=value.replace(/[\r\n]+/g," ").slice(0,80).trim();
      renderReadingDetail();
      save();
      requestMeasurement();
    },
    updatePhotoZoom:value=>{
      if(!Number.isFinite(value)||window.LabPages?.isBusy())return;
      state.photoZoom=Math.max(100,Math.min(200,value));
      activePreset="";
      render();
      save();
    },
    updateBodyField:(index,value)=>{
      if(!state.bodyFields?.[index]||typeof value!=="string"||typeof window.LabPages?.isBusy==="function"&&window.LabPages.isBusy())return;
      state.bodyFields[index].value=value.replace(/[\r\n]+/g," ").slice(0,120);
      renderBodyFields();
      requestMeasurement();
      save();
    },
    restore:next=>{
      state=sanitize(next);
      mScaleRange=null;
      rememberedReadingWidths.clear();
      rememberedReadingWidths.set(state.format,state.textWidth);
      rememberedMScales.clear();
      rememberMScale(state.format,state.mScale);
      activePreset="";
      render();
      save();
    }
  };

  function syncMarkerMask(active){
    const overlay=by("labMarkerPhotoLayer");
    if(!overlay)return;
    if(!active){
      overlay.style.removeProperty("-webkit-mask-image");
      overlay.style.removeProperty("mask-image");
      return;
    }
    const width=board.offsetWidth,height=board.offsetHeight;
    if(width<=0||height<=0)return;
    // Reuse the paths and viewBoxes of the actual marker SVG elements:
    // no approximation, independent vector, or duplicated geometry.
    const paths=[];
    const boardRect=board.getBoundingClientRect();
    const zoom=boardRect.width/width||1;
    for(const svg of by("labMMarkers").querySelectorAll("svg")){
      if(getComputedStyle(svg).display==="none")continue;
      const view=svg.viewBox.baseVal;
      const shape=svg.querySelector("path")?.getAttribute("d");
      if(!shape||!view.width||!view.height)continue;
      // O navegador já calculou o encaixe proporcional do SVG. Reutilizar
      // essa matriz mantém a máscara fotográfica idêntica ao fragmento sólido.
      const m=svg.querySelector('path').getScreenCTM();
      if(!m)continue;
      const matrix=[m.a/zoom,m.b/zoom,m.c/zoom,m.d/zoom,(m.e-boardRect.left)/zoom,(m.f-boardRect.top)/zoom];
      paths.push('<path transform="matrix('+matrix.join(' ')+')" d="'+shape+'" fill="white"/>');
    }
    if(!paths.length)return;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+paths.join("")+'</svg>';
    const url='url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
    overlay.style.setProperty("-webkit-mask-image",url);
    overlay.style.setProperty("mask-image",url);
  }
  function requestMeasurement(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;syncMarkerMask(board.dataset.markerBlur==="true");measure()});
  }
  function intersects(a,b){
    return a.width>0&&a.height>0&&b.width>0&&b.height>0&&
      a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  }
  function rects(node){
    const range=document.createRange();
    range.selectNodeContents(node);
    const lines=Array.from(range.getClientRects()).filter(r=>r.width>0&&r.height>0);
    return lines.length?lines:[node.getBoundingClientRect()];
  }

  /*
   * Text remains on the page ruler. The relation control changes only its
   * vertical structural band; it never introduces free X/Y positioning.
   */
  function positionCopyOnRuler(){
    copyArea.style.removeProperty("top");
    copyArea.style.removeProperty("transform");
    copyArea.dataset.rulerAdjusted="false";
    return {adjusted:false,room:true};
  }

  /* The three LABMATTAR typography roles are fixed.
   * Validate the rendered title against the shared reading frame. If content
   * exceeds it, report the condition; never shrink an individual title.
   */
  // Validate rendered words, excluding whitespace and the editing surface.
  function textExceedsColumn(element){
    const box=element.getBoundingClientRect();
    const room=Math.max(.5,board.getBoundingClientRect().width*.001);
    const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      for(const word of node.data.matchAll(/\S+/g)){
        const range=document.createRange();range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
        for(const rect of range.getClientRects())if(rect.width>0&&rect.height>0&&(rect.left<box.left-room||rect.right>box.right+room))return true;
      }
    }
    return false;
  }
  function fitTitleToReadingArea(){
    const reading=by("labReading");
    const kicker=reading.querySelector(".lm-lab-kicker");
    const footer=reading.querySelector(".lm-lab-bottom");
    const lines=[...title.querySelectorAll(".lm-lab-title-line")];
    title.style.removeProperty("font-size");
    body.style.removeProperty("font-size");
    board.dataset.titleBreak="normal";
    positionCopyOnRuler();
    const requested=parseFloat(getComputedStyle(title).fontSize)||36;
    const sideRoom=Math.max(.5,board.getBoundingClientRect().width*.001);
    const safe=reading.getBoundingClientRect();
    const surface=board.getBoundingClientRect();
    const inset=state.textInset===undefined?null:surface.width*state.textInset/100;
    const left=inset===null?safe.left:surface.left+inset;
    const right=inset===null?safe.right:surface.right-inset;
    const column=copyArea.getBoundingClientRect();
    const kickerRect=kicker.getBoundingClientRect();
    const footerRect=footer.getBoundingClientRect();
    if(!state.title.trim()&&pageDetail.hidden&&subtitle.hidden&&bodyFields.hidden&&(body.hidden||!state.body.trim())){
      const info=by('labTitleFitInfo');
      if(info){info.dataset.adjusted='false';info.textContent='Sem texto principal visível. Confira a legenda e as identificações na página.';}
      board.dataset.typeFit='natural';
      return {ok:true,adjusted:false,lowLegibility:false,emergency:false,requested,applied:requested};
    }
    let ok=!!safe.width&&!!safe.height&&column.width>=4&&column.height>=1;
    if(ok){
      const gutter=safe.width*.012;
      ok=kickerRect.top>=safe.top-sideRoom&&footerRect.bottom<=safe.bottom+sideRoom&&
        column.left>=left-sideRoom&&column.right<=right+sideRoom&&
        column.top>=Math.max(safe.top,kickerRect.bottom)+gutter-sideRoom&&
        column.bottom<=Math.min(safe.bottom,footerRect.top)-gutter+sideRoom&&
        title.scrollWidth<=title.clientWidth+1.5;
    }
    for(const item of [title,...lines]){
      if(item.scrollWidth>item.clientWidth+1.5)ok=false;
      for(const rect of rects(item)){
        if(rect.left<column.left-sideRoom||rect.right>column.right+sideRoom||
           rect.left<left-sideRoom||rect.right>right+sideRoom||
           rect.top<safe.top-sideRoom||rect.bottom>safe.bottom+sideRoom)ok=false;
      }
    }
    for(const block of [pageDetail,subtitle,body].filter(el=>!el.hidden&&el.getClientRects().length)){
      const b=block.getBoundingClientRect();
      if(textExceedsColumn(block)||
         b.left<left-sideRoom||b.right>right+sideRoom||
         b.top<safe.top-sideRoom||b.bottom>safe.bottom+sideRoom||
         b.bottom>footerRect.top-2)ok=false;
    }
    const info=by("labTitleFitInfo");
    if(info){
      info.dataset.adjusted=String(!ok);
      info.textContent=ok?
        "Texto preservado na régua da página.":
        "Conteúdo excede a área útil. Revise texto, largura, formato ou margens; a tipografia não será reduzida.";
    }
    board.dataset.typeFit=ok?"natural":"review";
    board.setAttribute("aria-invalid",String(!ok));
    return {ok,adjusted:false,lowLegibility:false,emergency:!ok,requested,applied:requested};
  }

  // Expanded M is a full-page surface with only its two canonical notches cut out.
  // Original SVG: 990.08 x 743.18. Scale the central profiles uniformly to height;
  // never stretch their X coordinates to the page aspect ratio.
  const expandedMGeometry=(width,height,position=50)=>{
    const w=Math.max(1,width),h=Math.max(1,height),scale=h/743.18;
    const cx=w/2,dy=(Number(position)-50)/50*h*.16;
    const X=n=>Number((cx+(n-495.04)*scale).toFixed(4));
    const Y=n=>Number((n*scale+dy).toFixed(4));
    const top=[
      "M",X(350.84),Y(-1200),"L",X(639.25),Y(-1200),"L",X(639.25),Y(0),
      "C",X(623.31),Y(0),X(603.49),Y(11.15),X(595.21),Y(24.77),
      "L",X(510.10),Y(164.82),
      "C",X(501.82),Y(178.44),X(488.27),Y(178.44),X(479.99),Y(164.82),
      "L",X(394.88),Y(24.77),
      "C",X(386.60),Y(11.15),X(366.78),Y(0),X(350.84),Y(0),"Z"
    ].join(" ");
    const bottom=[
      "M",X(284.17),Y(743.18),
      "C",X(300.11),Y(743.18),X(323.84),Y(735.70),X(336.90),Y(726.56),
      "L",X(471.30),Y(632.48),
      "C",X(484.36),Y(623.34),X(505.73),Y(623.34),X(518.79),Y(632.48),
      "L",X(653.19),Y(726.56),
      "C",X(666.25),Y(735.70),X(689.98),Y(743.18),X(705.92),Y(743.18),
      "L",X(705.92),Y(1900),"L",X(284.17),Y(1900),"Z"
    ].join(" ");
    return {
      path:`M 0 0 H ${w} V ${h} H 0 Z ${top} ${bottom}`,
      box:{x:0,y:0,w,h},viewBox:[0,0,w,h],rule:"evenodd"
    };
  };
  window.LabExpandedMaskGeometry=expandedMGeometry;
  function syncExpandedMMask(){
    const mask=by("labMask");
    if(state.mContent==="off"||state.mPresentation!=="completo"){
      for(const prop of ["mask-image","-webkit-mask-image","mask-size",
        "-webkit-mask-size","mask-repeat","-webkit-mask-repeat"])
        mask.style.removeProperty(prop);
      return;
    }
    const g=expandedMGeometry(board.offsetWidth,board.offsetHeight,state.mPositionY);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.viewBox[2]} ${g.viewBox[3]}"><path fill="white" fill-rule="evenodd" d="${g.path}"/></svg>`;
    const url=`url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    mask.style.setProperty("mask-image",url);
    mask.style.setProperty("-webkit-mask-image",url);
    mask.style.setProperty("mask-size","100% 100%");
    mask.style.setProperty("-webkit-mask-size","100% 100%");
    mask.style.setProperty("mask-repeat","no-repeat");
    mask.style.setProperty("-webkit-mask-repeat","no-repeat");
  }

  function alignMToCopy(){
    syncExpandedMMask();
    if(state.mContent==="off"||state.mPresentation==="completo")return;
    // Eixo horizontal fixo e deslocamento vertical responsivo à área visível.
    const mask=by("labMask"),caption=by("labMCaptionPreview");
    const height=board.offsetHeight,pad=board.offsetWidth*state.margin/100;
    const mHeight=mask.offsetHeight;
    const room=Math.max(0,height-2*pad-mHeight);
    const displacement=room>0?(state.mPositionY-50)/100*room:
      (state.mPositionY-50)/50*height*.16;
    const desiredCenter=height/2+displacement;
    const edge=mHeight/2+1;
    const center=mesaPhotoPicker?Math.max(edge,Math.min(height-edge,desiredCenter)):desiredCenter;
    board.style.setProperty("--lab-m-x","50%");
    board.style.setProperty("--lab-m-y",center+"px");
    if(!caption.hidden){
      const gap=board.offsetWidth*.012;
      caption.style.left=(mask.offsetLeft-mask.offsetWidth/2)+"px";
      caption.style.width=Math.min(mask.offsetWidth,board.offsetWidth-2*pad)+"px";
      caption.style.top=(center+mHeight/2+gap)+"px";
    }
  }

  function alignTextBlock(position=state.textPositionY){
    const reading=by('labReading'),copy=reading.querySelector('.lm-lab-main-copy');
    // Relative positioning moves the whole title/body group. Its typography,
    // line spacing, width and gap are untouched, and 50% preserves the layout.
    const room=Math.max(0,reading.clientHeight-copy.offsetHeight);
    copy.style.top=((position/100-.5)*room)+'px';
  }

  function syncSolidContrast(){
    let overlay=board.querySelector(".lm-lab-solid-contrast");
    if(state.mContent!=="solid"){
      overlay?.remove();
      return;
    }
    if(!overlay){
      overlay=document.createElement("div");
      overlay.className="lm-lab-solid-contrast";
      overlay.setAttribute("aria-hidden","true");
      overlay.inert=true;
      board.append(overlay);
    }
    const mask=by("labMask"),reading=by("labReading").cloneNode(true);
    for(const node of [reading,...reading.querySelectorAll("*")]){
      node.removeAttribute("id");
      node.removeAttribute("contenteditable");
      node.removeAttribute("tabindex");
      node.removeAttribute("role");
      node.removeAttribute("aria-label");
    }
    overlay.replaceChildren(reading);
    const w=parseFloat(getComputedStyle(mask).width),h=w/mAspect;
    const size=w+"px "+h+"px";
    const position=(mask.offsetLeft-w/2)+"px "+(mask.offsetTop-h/2)+"px";
    overlay.style.maskSize=size;
    overlay.style.webkitMaskSize=size;
    overlay.style.maskPosition=position;
    overlay.style.webkitMaskPosition=position;
  }

  function measure(){
    const titleFit=fitTitleToReadingArea();
    alignTextBlock();
    alignMToCopy();
    syncSolidContrast();
    const backgroundPhoto=board.dataset.backdrop==="blur"||board.dataset.backdrop==="photo";
    const mPhoto=state.mContent==="photo";
    const hasPhoto=backgroundPhoto||mPhoto;
    const candidates=[...board.querySelectorAll(".lm-lab-kicker,.lm-lab-title-line,.lm-lab-bottom span,.lm-lab-signature-caption,#labMCaptionPreview")];
    if(!pageDetail.hidden)candidates.push(pageDetail);
    if(!subtitle.hidden)candidates.push(subtitle);
    if(!body.hidden)candidates.push(body);
    if(!bodyFields.hidden)candidates.push(bodyFields);
    // Metadata hidden by the current signature is not visible copy.
    const textNodes=candidates.filter(node=>node.textContent.trim()&&
      getComputedStyle(node).visibility!=="hidden"&&node.getClientRects().length>0);
    board.dataset.photoText=String(backgroundPhoto&&textNodes.some(n=>n.textContent.trim()));
    const mask=by("labMask");
    const overlap=mPhoto&&
      textNodes.some(n=>rects(n).some(r=>intersects(r,mask.getBoundingClientRect())));
    // Footer and kicker are metadata, not the primary editorial column. They
    // still receive the selected photographic treatment, but do not create a false
    // "separate image/text" conflict beside an otherwise intact title.
    const editorialText=[...board.querySelectorAll(".lm-lab-title-line")];
    if(!pageDetail.hidden)editorialText.push(pageDetail);
    if(!subtitle.hidden)editorialText.push(subtitle);
    if(!body.hidden)editorialText.push(body);
    if(!bodyFields.hidden)editorialText.push(bodyFields);
    const editorialOverlap=mPhoto&&
      editorialText.some(n=>rects(n).some(r=>intersects(r,mask.getBoundingClientRect())));
    board.dataset.mText=String(overlap);
    const rect=board.getBoundingClientRect();
    const copyRect=copyArea.getBoundingClientRect();
    const footerRect=board.querySelector(".lm-lab-bottom").getBoundingClientRect();
    const titleWide=title.scrollWidth>title.clientWidth+3||
      [...title.querySelectorAll(".lm-lab-title-line")].some(n=>n.scrollWidth>n.clientWidth+3);
    const caption=by("labMCaptionPreview"),captionBox=caption.getBoundingClientRect();
    const captionOverflow=!caption.hidden&&(captionBox.bottom>rect.bottom-state.margin*rect.width/100+2||caption.scrollWidth>caption.clientWidth+2);
    const hasEditorial=Boolean(state.title.trim()||!pageDetail.hidden||!subtitle.hidden||!bodyFields.hidden||(!body.hidden&&state.body.trim()));
    const fieldsOverflow=!bodyFields.hidden&&[...bodyFields.querySelectorAll("dt,dd")].some(textExceedsColumn);
    const signatureOverlap=state.signature.folio&&hasEditorial&&
      [...board.querySelectorAll("#labSignatureLayer > .lm-lab-signature-slot")].some(slot=>intersects(copyRect,slot.getBoundingClientRect()));
    const invalid=captionOverflow||!titleFit.ok||hasEditorial&&(titleWide||copyRect.left<rect.left-2||copyRect.right>rect.right+2||
      copyRect.top<rect.top+1||copyRect.bottom>footerRect.top-6||
      (!body.hidden&&textExceedsColumn(body))||fieldsOverflow||signatureOverlap);
    const collision=false;
    // The visual proof and its status must agree: an unintended overlap is
    // never an approved canvas, even if all text fits inside the page.
    board.dataset.state=invalid?"overflow":collision?"collision":"ok";
    board.setAttribute("aria-invalid",String(invalid||collision||titleFit.lowLegibility));
    const status=by("labStatus");
    const desc=invalid?"REVER / CONTEÚDO EXCEDE A ÁREA ÚTIL":
      collision?"REVER / TEXTO E M CRUZAM EM CAMPOS SEPARADOS":
      titleFit.lowLegibility?"REVER LEGIBILIDADE / MARGENS PRESERVADAS":
      titleFit.adjusted?"ESCALA AUTOAJUSTADA / MARGENS PRESERVADAS":
      hasPhoto?"ESTUDO / COMPOSIÇÃO COM IMAGEM":
      "ESTUDO / SUPERFÍCIE TIPOGRÁFICA";
    status.textContent=desc;
    status.dataset.state=invalid?"overflow":collision?"collision":titleFit.lowLegibility?"review":"ok";
    const treatment=by("labPhotoStatus");
    treatment.textContent=!hasPhoto?"SEM VÉU FOTOGRÁFICO":
      backgroundPhoto&&mPhoto?"PRETO "+state.photoContrast+"% / FUNDO + M":
      mPhoto?"PRETO "+state.photoContrast+"% / M":
      "PRETO "+state.photoContrast+"% / FUNDO";
  }
  function applyPreset(key){
    if(!Object.prototype.hasOwnProperty.call(presets,key))return;
    const signature=window.LabPages?.getSignature?.()||state.signature;
    const {roleScales,margin,textInset,textWidth,textAlign,titleScale}=state;
    state={...copy(presets[key]),...(roleScales?{roleScales,margin,textInset,textWidth,textAlign,titleScale}:{})};
    mScaleRange=null;
    state.signature=sanitizeSignature(signature||state.signature);
    rememberedReadingWidths.clear();
    rememberedReadingWidths.set(state.format,state.textWidth);
    rememberedMScales.clear();
    rememberMScale(state.format,state.mScale);
    activePreset=key;
    render();save();
  }
  const undoReset=by('labUndoReset');
  window.addEventListener('labmattar:reset-availability',event=>{if(undoReset)undoReset.hidden=!event.detail.available;});
  try{if(undoReset)undoReset.hidden=!localStorage.getItem(storageKey+'-before-reset');}catch{}
  function requestReset(){
    if(by('labPages')&&!window.LabPages){by('labSaveState').textContent='Aguarde a abertura das páginas antes de restaurar.';return;}
    if(board.dataset.motionPlaying==='true'){by('labSaveState').textContent='Conclua a entrada dos textos antes de restaurar.';return;}
    if(!confirm('Restaurar o estudo da página atual? Textos e ajustes serão substituídos. Se houver uma seção, seu fundo compartilhado também poderá mudar. Uma cópia da apresentação será guardada para desfazer.'))return;
    if(window.LabPages){if(!window.LabPages.backupBeforeReset())return;}
    else{
      try{localStorage.setItem(storageKey+'-before-reset',JSON.stringify(state));if(undoReset)undoReset.hidden=false;}
      catch{by('labSaveState').textContent='Não foi possível guardar a recuperação. Salve o projeto JSON antes de restaurar.';return;}
    }
    applyPreset(defaultPreset);
  }
  undoReset?.addEventListener('click',async()=>{
    if(!confirm('Recuperar o estudo anterior à restauração? Isso substitui as alterações feitas depois dela.'))return;
    try{
      if(window.LabPages)await window.LabPages.undoReset();
      else{
        const previous=JSON.parse(localStorage.getItem(storageKey+'-before-reset')||'null');
        if(!previous)throw Error('Não há restauração para desfazer.');
        state=sanitize(previous);render();save();localStorage.removeItem(storageKey+'-before-reset');undoReset.hidden=true;
      }
    }catch(error){by('labSaveState').textContent='Recuperação não concluída / '+error.message;}
  });
  /*
   * In-canvas editorial editing shares the inspector's state and local draft.
   * Never re-render the currently focused contenteditable on each keystroke:
   * doing so would destroy the caret. Canonical title lines are restored only
   * when editing ends, keeping Univers/Perpetua treatment deterministic.
   */
  const inlineEditors=[
    {key:"title",el:title,limit:140,multiline:true},
    {key:"subtitle",el:subtitle,limit:140,multiline:false},
    {key:"body",el:body,limit:1400,multiline:true},
    {key:"kicker",el:kicker,limit:80,multiline:false},
    {key:"footerLeft",el:footerLeft,limit:100,multiline:false},
    {key:"footerRight",el:footerRight,limit:100,multiline:false}
  ];
  function inlineCopy(node){
    if(node.nodeType===Node.TEXT_NODE)return node.nodeValue;
    if(node.nodeType!==Node.ELEMENT_NODE)return "";
    if(node.matches("br"))return "\n";
    let copy="",previousBlock=false;
    for(const child of node.childNodes){
      const block=child.nodeType===Node.ELEMENT_NODE&&child.matches("div,p,.lm-lab-title-line");
      if(copy&&!copy.endsWith("\n")&&(block||previousBlock))copy+="\n";
      copy+=inlineCopy(child);
      previousBlock=block;
    }
    return copy;
  }
  const readInlineText=({el,multiline})=>{
    // Keep the authored case and the line boundaries created by the in-page editor.
    const raw=inlineCopy(el).replace(/\r/g,"").replace(/\u00a0/g," ");
    return multiline?raw.replace(/\n{3,}/g,"\n\n").replace(/^\n+|\n+$/g,""):
      raw.replace(/\n+/g," ");
  };
  const syncInlineValue=(editor)=>{
    const value=readInlineText(editor).slice(0,editor.limit);
    if(editor.key==="title")remapTitleFonts(state.title,value);
    state[editor.key]=value;
    if(editor.key==="title")syncTitleWords();
    const inspector=fields[editor.key]&&by(fields[editor.key]);
    if(inspector)inspector.value=value;
    activePreset="";
    save();
    requestMeasurement();
  };
  for(const editor of inlineEditors){
    const {el,multiline,key}=editor;
    let snapshot="",fonts=[],cancelled=false,composing=false,changed=false;
    el.addEventListener("focus",()=>{
      snapshot=state[key];
      if(key==="title")fonts=[...state.titleFonts];
      changed=false;
      cancelled=false;
      board.dataset.editing=key;
      selectPanel("texto");
    });
    el.addEventListener("compositionstart",()=>{composing=true});
    el.addEventListener("compositionend",()=>{
      composing=false;
      changed=true;
      syncInlineValue(editor);
    });
    el.addEventListener("beforeinput",e=>{
      if(composing||e.isComposing||!e.inputType?.startsWith("insert"))return;
      const incoming=e.data??e.dataTransfer?.getData("text/plain")??"";
      if(!incoming)return;
      const selected=window.getSelection()?.toString().length||0;
      const current=readInlineText(editor);
      if(current.length-selected+incoming.length>editor.limit)e.preventDefault();
    });
    el.addEventListener("input",()=>{
      changed=true;
      if(!composing)syncInlineValue(editor);
    });
    el.addEventListener("keydown",e=>{
      if(e.key==="Escape"){
        e.preventDefault();
        cancelled=true;
        state[key]=snapshot;
        if(key==="title")state.titleFonts=fonts;
        const inspector=fields[key]&&by(fields[key]);
        if(inspector)inspector.value=snapshot;
        el.blur();
      }else if(e.key==="Enter"&&!multiline){
        e.preventDefault();
        el.blur();
      }
    });
    el.addEventListener("blur",()=>{
      if(!changed){board.removeAttribute("data-editing");return;}
      if(!cancelled){
        const next=readInlineText(editor).slice(0,editor.limit);if(key==="title")remapTitleFonts(state.title,next);state[key]=next;
      }
      const inspector=fields[key]&&by(fields[key]);
      if(inspector)inspector.value=state[key];
      // Only reconcile the editor being closed. A full render here could
      // reset the caret of another text layer receiving the next click.
      if(key==="title"){renderTitleLines();syncTitleWords();}
      else el.textContent=state[key];
      if(key==="subtitle")subtitle.hidden=!state.subtitle.trim();
      board.removeAttribute("data-editing");
      activePreset="";
      save();
      requestMeasurement();
    });
  }

  // Direct manipulation of the image focal point reuses the exact X/Y
  // sliders and their single state pipeline. No new image transform is added.
  const focusSurface=by("labFocalPreview");
  const clampFocus=v=>Math.max(0,Math.min(100,Math.round(v/5)*5));
  const setFocus=(x,y)=>{
    if(focusSurface.disabled)return;
    by("labFocusX").value=String(clampFocus(x));
    by("labFocusY").value=String(clampFocus(y));
    by("labFocusX").dispatchEvent(new Event("input",{bubbles:true}));
  };
  const readFocusPosition=e=>{
    const bounds=focusSurface.getBoundingClientRect();
    if(bounds.width<=0||bounds.height<=0)return;
    setFocus((e.clientX-bounds.left)/bounds.width*100,(e.clientY-bounds.top)/bounds.height*100);
  };
  focusSurface.addEventListener("pointerdown",e=>{
    if(focusSurface.disabled)return;
    focusSurface.setPointerCapture(e.pointerId);
    readFocusPosition(e);
  });
  focusSurface.addEventListener("pointermove",e=>{
    if(focusSurface.disabled||!focusSurface.hasPointerCapture(e.pointerId))return;
    readFocusPosition(e);
  });
  const releaseFocus=e=>{
    if(focusSurface.hasPointerCapture(e.pointerId))focusSurface.releasePointerCapture(e.pointerId);
  };
  focusSurface.addEventListener("pointerup",releaseFocus);
  focusSurface.addEventListener("pointercancel",releaseFocus);
  focusSurface.addEventListener("keydown",e=>{
    if(focusSurface.disabled)return;
    const delta={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]}[e.key];
    if(!delta)return;
    e.preventDefault();
    setFocus(state.focusX+delta[0],state.focusY+delta[1]);
  });
  // One action model for the graphic controls and the original select fields.
  photoChoices?.addEventListener('click',event=>{
    const button=event.target.closest('button[data-lab-choice="photo"]');
    const select=by('labPhoto');
    if(!button||select.disabled||window.LabPages?.isBusy())return;
    select.value=button.dataset.value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  document.querySelectorAll('[data-lab-choice]:not([data-lab-choice="photo"])').forEach(button=>{
    button.addEventListener("click",()=>{
      const key=button.dataset.labChoice;
      const select=by(fields[key]);
      if(!select||select.disabled)return;
      if(key==="mContent"){
        if(state.mContent!=="off")lastMContent=state.mContent;
        if(button.dataset.value!=="off")lastMContent=button.dataset.value;
      }
      // The three M applications are a single decision. Reuse the two
      // existing native fields to preserve export, tests and saved projects.
      if(key==="mPresentation"&&state.mContent==="off"){
        by("labMContent").value=state.background==="photo"?"photo":lastMContent;
      }
      select.value=button.dataset.value;
      select.dispatchEvent(new Event(select.type==="range"?"input":"change",{bubbles:true}));
    });
  });
  by("labOpenPhotoFromM")?.addEventListener("click",()=>{
    const tab=document.querySelector('[data-mobile-module="fundo"]');
    if(document.body.classList.contains("lm-studio-open"))tab?.click();
    else by("labPhoto")?.closest(".lm-photo-library-field")?.scrollIntoView({block:"nearest",behavior:"smooth"});
  });
  document.querySelectorAll('[data-lab-center]').forEach(button=>button.addEventListener('click',()=>{
    const slider=by(fields[button.dataset.labCenter]);
    slider.value='50';slider.dispatchEvent(new Event('input',{bubbles:true}));
  }));
  // Keep the original sliders as the source of truth, but allow exact integer
  // percentages in a compact numeric input. This makes one-percent edits
  // possible without adding separate scale controls or new design tokens.
  for(const key of numeric){
    const slider=by(fields[key]);
    slider.step="1";
    const row=slider.closest(".lm-lab-field")?.querySelector(".lm-lab-value-row");
    const output=row?.querySelector("output");
    if(!row||!output)continue;
    const holder=document.createElement("span");
    holder.className="lm-inspector-precision";
    const number=document.createElement("input");
    number.id="labPrecision-"+key;
    number.type="number";
    number.inputMode="numeric";
    number.min=slider.min;
    number.max=slider.max;
    number.step="1";
    number.value=slider.value;
    const label=row.querySelector("label")?.textContent?.trim()||"Escala";
    number.setAttribute("aria-label",label+" em porcentagem");
    const suffix=document.createElement("span");
    suffix.textContent="%";
    suffix.setAttribute("aria-hidden","true");
    holder.append(number,suffix);
    output.after(holder);
    number.addEventListener("change",()=>{
      if(number.disabled)return;
      const raw=Number(number.value);
      if(!Number.isFinite(raw)){number.value=slider.value;return;}
      slider.value=String(Math.max(Number(slider.min),Math.min(Number(slider.max),Math.round(raw))));
      slider.dispatchEvent(new Event("input",{bubbles:true}));
    });
    number.addEventListener("keydown",e=>{
      if(e.key==="Enter"){number.blur();}
    });
  }
  /*
   * Contextual help: permanent explanations and demonstration diagrams live
   * behind small, keyboard-accessible ? triggers. No state or identity rule
   * is changed by reading help; a single help panel is open at a time.
   */
  const helpContent={
    labFormat:["Formato",
      "Altera a proporção da página.",
      "A composição é refeita; o M não é deformado."],
    labMargin:["Margem",
      "Define a área útil.",
      "O texto não ultrapassa esse limite."],
    labGuides:["Guias",
      "Exibem margens e divisões de construção.",
      "Não fazem parte da composição final."],
    labType:["Título",
      "Define o tratamento tipográfico.",
      "Univers e Perpetua podem ser escolhidas por palavra, inclusive na mesma linha, sem criar outro tratamento de título."],
    labTitleScale:["Escala do título",
      "Ajusta o tamanho do título.",
      "O texto permanece dentro da área útil."],
    labTextWidth:["Largura do texto",
      "Define a largura do bloco editorial.",
      "As quebras respondem a essa largura."],
    labBodyMode:["Presença do parágrafo",
      "Escolhe se a página contém somente título ou título acompanhado de texto de leitura.",
      "Você pode editar o parágrafo diretamente sobre a prévia, quando estiver visível."],
    labTitleInput:["Editar título pelo painel",
      "Use este campo para revisar o título sem digitar na própria página. Uma linha corresponde a um grupo editorial.",
      "Enter define uma quebra; a tipografia e o ajuste automático às margens permanecem ativos."],
    labBodyInput:["Editar texto de leitura",
      "Edite o parágrafo no painel ou clique nele diretamente na página.",
      "A largura de leitura e os limites da superfície continuam aplicados durante a edição."],
    labColor:["Cor do fundo",
      "Escolhe um campo cromático entre as cores oficiais do manual, preto e branco.",
      "Este controle fica disponível quando Fundo está configurado como Cor."],
    labInkColor:["Cor do texto",
      "Aplica a mesma cor a Título, Subtítulo, Corpo e Detalhe.",
      "Padrão mantém o contraste recomendado. Se houver contraste baixo, a exportação pede confirmação como estudo."],
    labPhotoEffect:["Tratamento da imagem",
      "Padrão conserva a aparência anterior. Desfoque preserva as cores; Vidro acrescenta difusão luminosa e um reflexo suave.",
      "O tratamento afeta somente a fotografia ou o vídeo. M, textos e símbolos mantêm a geometria original."],
    labPhotoBlur:["Intensidade do desfoque",
      "Ajuste de 0% a 100%, independentemente do véu preto usado para leitura.",
      "Com seções ativas, o tratamento acompanha todas as páginas da mesma seção."],
    labPhotoGlass:["Reflexo do vidro",
      "Controla a luz suave da superfície, sem mudar a intensidade do desfoque.",
      "O efeito permanece na camada fotográfica; texto, M e símbolos não são deformados."],
    labPhotoContrast:["Tratamento de leitura",
      "Ajusta a camada preta sobre a fotografia ou o vídeo quando há texto sobre a imagem.",
      "Novas composições começam em 40%. Ajuste de 0% a 80% e confirme a leitura no enquadramento e tamanho finais."],
    labBackground:["Fundo",
      "Define se a superfície usa cor ou mídia visual (fotografia ou vídeo).",
      "O fundo é independente do M."],
    labMContent:["Conteúdo do M",
      "Quando o fundo é cor, o M pode receber cor ou fotografia. Sobre fundo fotográfico, o M usa sempre a fotografia.",
      "Os perfis de aplicação não alteram a geometria do vetor."],
    labMPresentation:["Aplicação do M",
      "Sem M desativa a forma; Elemento é uma composição secundária com escala, posição vertical e legenda; Completo ocupa 100% da altura da superfície.",
      "O perfil de Elemento mantém sua escala quando você muda de modo."],
    labPhoto:["Fotografia",
      "Escolha a fotografia de fundo. Vídeos do acervo também ocupam esta camada, preservando M e marcadores.",
      "O mesmo enquadramento é usado por todas as camadas da composição."],
    labMarker:["Marcadores do M",
      "Em fotografia, as pontas recortam a versão nítida ou desfocada da mesma imagem. Em cor, permanecem marcadores gráficos.",
      "Os recortes usam a mesma geometria vetorial do M, sem blocos de cor sobre fotografia."],
    labMarkerFocus:["Tratamento dos marcadores",
      "Blur nos marcadores deixa o restante nítido. Nítido nos marcadores deixa o restante com blur.",
      "As duas regiões utilizam a mesma fotografia e o mesmo ponto de enquadramento."],
    labMScale:["Escala do M",
      "Ajusta o tamanho do M mantendo o eixo horizontal central da página.",
      "A proporção permanece. Em Elemento, ajuste a altura pelo controle Posição vertical."],
    labMPositionY:["Posição vertical do elemento",
      "Move o M Elemento entre o alto e a base da área disponível.",
      "A proporção e o eixo horizontal são preservados; a legenda acompanha o elemento."],
    labMExpandedPositionY:["Posição vertical do M expandido",
      "Move o M expandido sem alterar tamanho, proporção ou enquadramento da fotografia dentro dele.",
      "50% mantém o centro recomendado. Ao deslocar, parte do M pode sair da página; a exceção é salva somente nesta página."],
    labTextPositionY:["Posição vertical do bloco de texto",
      "Move título e corpo juntos dentro da área útil, preservando entrelinhas e a distância entre os dois.",
      "50% mantém o centro recomendado. As identificações dos cantos continuam na moldura da página."],
    labMCaption:["Legenda do elemento",
      "Acrescenta uma legenda opcional em Detalhe abaixo do M Elemento.",
      "A legenda acompanha a borda esquerda do M. Confira o espaço disponível e a leitura no formato final."],
    labFocalPreview:["Enquadramento",
      "Clique ou arraste para escolher o foco.",
      "O ajuste atua apenas na fotografia."],
    labFocusX:["Foco horizontal",
      "Move o ponto de interesse da imagem da esquerda (0%) para a direita (100%).",
      "Você também pode fazer esse ajuste diretamente no pequeno visor de enquadramento."],
    labFocusY:["Foco vertical",
      "Move o ponto de interesse da imagem do alto (0%) para baixo (100%).",
      "O vetor do M permanece estático; apenas o enquadramento da fotografia muda."],
    labSymbol:["Símbolo de assinatura",
      "Acrescenta uma assinatura independente: o M mestre ou um dos nove vasos.",
      "Essa assinatura não é a máscara fotográfica. São aplicações diferentes do sistema de identidade."]
  };
  let openHelp=null;
  function dismissHelp(){
    if(!openHelp)return;
    openHelp.panel.hidden=true;
    openHelp.trigger.setAttribute("aria-expanded","false");
    openHelp=null;
  }
  function positionHelp(trigger,panel){
    const anchor=trigger.getBoundingClientRect();
    const width=Math.min(325,window.innerWidth-24);
    panel.style.width=width+"px";
    panel.style.left=Math.max(12,Math.min(window.innerWidth-width-12,anchor.right-width))+"px";
    panel.style.maxHeight=Math.min(510,Math.max(100,window.innerHeight-24))+"px";
    const height=panel.getBoundingClientRect().height;
    let top=anchor.bottom+10;
    if(top+height>window.innerHeight-12){
      top=anchor.top-height-10>=12?anchor.top-height-10:
        Math.max(12,window.innerHeight-height-12);
    }
    panel.style.top=top+"px";
  }
  function showHelp(trigger,panel){
    if(openHelp?.trigger===trigger){dismissHelp();return}
    dismissHelp();
    panel.hidden=false;
    trigger.setAttribute("aria-expanded","true");
    openHelp={trigger,panel};
    positionHelp(trigger,panel);
  }
  function helpNode(tag,className,text){
    const el=document.createElement(tag);
    el.className=className;
    if(text!==undefined)el.textContent=text;
    return el;
  }
  function addHelp({host,buttonHost,id,subject,effect,rule,overview=false}){
    const trigger=document.createElement("button");
    trigger.type="button";
    trigger.className="lm-help-trigger"+(overview?" lm-help-trigger-overview":"");
    trigger.dataset.labHelp=id;
    trigger.setAttribute("aria-label","Ajuda: "+subject);
    trigger.setAttribute("aria-expanded","false");
    trigger.setAttribute("aria-controls","labHelp-"+id);
    trigger.textContent="?";
    buttonHost.append(trigger);
    const panel=helpNode("section","lm-help-popover");
    panel.id="labHelp-"+id;
    panel.hidden=true;
    panel.setAttribute("role","region");
    panel.setAttribute("aria-label","Ajuda: "+subject);
    panel.append(helpNode("h4","lm-help-popover-title",subject));
    if(effect)panel.append(helpNode("p","lm-help-popover-effect",effect));
    if(rule){
      const note=helpNode("p","lm-help-popover-rule");
      note.append(helpNode("strong","", "Regra. "),document.createTextNode(rule));
      panel.append(note);
    }
    host.append(panel);
    trigger.addEventListener("click",e=>{
      e.stopPropagation();
      showHelp(trigger,panel);
    });
    return panel;
  }
  // Each command retains the same input and editing behavior. Only the
  // nonessential explanations and miniature diagrams move into its help.
  for(const [id,[subject,effect,rule]] of Object.entries(helpContent)){
    const input=by(id);
    const field=input?.closest(".lm-lab-field,.lm-ctrl-focus-field");
    if(!field)continue;
    let header=field.querySelector(".lm-lab-field-title,.lm-lab-value-row,.lm-ctrl-signature-title,.lm-help-label-row");
    let buttonHost=header;
    if(header?.classList.contains("lm-lab-value-row")){
      const label=header.querySelector(":scope > label");
      buttonHost=document.createElement("span");
      buttonHost.className="lm-help-label-inline";
      if(label){header.insertBefore(buttonHost,label);buttonHost.append(label)}
      else buttonHost=header.querySelector(":scope > .lm-help-label-inline")||header;
    }else if(header?.classList.contains("lm-ctrl-signature-title")){
      const label=header.querySelector(":scope > label");
      buttonHost=document.createElement("span");
      buttonHost.className="lm-help-label-inline";
      if(label){header.insertBefore(buttonHost,label);buttonHost.append(label)}
      else buttonHost=header.querySelector(":scope > .lm-help-label-inline")||header;
    }else if(!header){
      const label=field.querySelector(":scope > label");
      buttonHost=document.createElement("div");
      buttonHost.className="lm-help-label-inline";
      field.insertBefore(buttonHost,field.firstChild);
      if(label)buttonHost.append(label);
      else buttonHost.append(helpNode("span","lm-help-field-name",subject));
    }
    const panel=addHelp({host:field,buttonHost,id,subject,effect,rule});
    // Keep the authored explanations in the manual, but show them only if
    // requested. The functional mini-diagram remains live in the popup.
    for(const child of [...field.children]){
      if(child===panel||child===buttonHost)continue;
      if(child.classList.contains("lm-ctrl-helper")||
         (child.tagName==="SMALL"&&!child.classList.contains("lm-lab-fit-info"))||
         child.classList.contains("lm-control-effect")){
        panel.append(child);
      }
    }
  }
  // One guided help sequence for the entire Laboratory. Contextual ? buttons
  // remain independent; reading the tour never edits the composition state.
  const overviewTrigger=by("labOverviewHelp");
  const studioTourTrigger=by("labTourStudioHelp");
  const tourTriggers=[overviewTrigger,studioTourTrigger].filter(Boolean);
  const tourSteps=[
    {
      title:"Como funciona",
      text:"Construa uma página com Superfície, M, Texto e Imagem. As ferramentas mudam o conteúdo e a apresentação, não as regras da identidade.",
      rule:"Uma composição, uma régua e a mesma saída para prévia e exportação.",
      target:".lm-composition-module-index"
    },
    {
      title:"Superfície e margem",
      text:"Escolha Horizontal, Vertical, Quadrado ou Editorial. A margem define a área útil e as guias ajudam a conferir os alinhamentos.",
      rule:"Título, Corpo e Detalhe partem da mesma régua. O formato recompõe, não deforma.",
      module:"superficie",
      target:"#labFormat"
    },
    {
      title:"M e geometria",
      text:"Elemento mostra o M inteiro com escala própria. Completo ocupa toda a altura da página; os marcadores usam as pontas do mesmo vetor.",
      rule:"Eixo central, proporções e matriz vetorial permanecem constantes.",
      module:"m",
      target:"#labMPresentation"
    },
    {
      title:"Área de leitura",
      text:"A coluna organiza o título e, quando ativado, o texto de leitura. A largura pode variar dentro das margens.",
      rule:"Quebre linhas por palavras; não reduza a tipografia para esconder excessos.",
      module:"texto",
      target:"#labTextWidth"
    },
    {
      title:"Título, Corpo e Detalhe",
      text:"Título estabelece a hierarquia. Corpo apresenta a leitura contínua. Detalhe identifica, orienta e credita; suas informações são editadas em Assinatura.",
      rule:"Apenas três tratamentos. Corpo e Detalhe seguem as escalas oficiais do índice de Tipografia.",
      module:"texto",
      target:"#labEditDetail"
    },
    {
      title:"Imagem e contraste",
      text:"Escolha cor, fotografia ou vídeo de fundo e ajuste o enquadramento. O M e os marcadores usam a mesma mídia, com regiões nítidas ou desfocadas.",
      rule:"Tratamento preto ajustável sobre fotografia com texto. Nenhum fundo sólido é criado atrás dos marcadores fotográficos.",
      module:"fundo",
      target:"#labBackground"
    },
    {
      title:"Revisar e exportar",
      text:"Organize a apresentação em Páginas e use Revisar e exportar. Confira as páginas incluídas, escolha PDF, site HTML ou imagem PNG e ajuste a qualidade antes de baixar.",
      rule:"PDF e site incluem a sequência. PNG inclui somente a página em edição. O formato de cada página é definido na montagem.",
      target:"#labOpenDelivery"
    }
  ];
  let tourIndex=-1;
  let tourTarget=null;
  let originalModule=null;
  let tourReturnFocus=null;
  let tourResizeFrame=0;
  const tourSpotlight=helpNode("div","lm-help-tour-spotlight");
  const tourBackdrop=helpNode("div","lm-help-tour-backdrop");
  const tour=helpNode("section","lm-help-tour");
  tour.id="labHelp-overview";
  tour.setAttribute("role","dialog");
  tour.setAttribute("aria-modal","true");
  tour.setAttribute("aria-label","Ajuda guiada do Laboratório");
  tour.setAttribute("aria-labelledby","labTourTitle");
  tour.tabIndex=-1;
  const tourProgress=helpNode("small","lm-help-tour-progress");
  tourProgress.id="labTourProgress";
  tourProgress.setAttribute("aria-live","polite");
  const tourTitle=helpNode("h3","lm-help-tour-title");
  tourTitle.id="labTourTitle";
  const tourText=helpNode("p","lm-help-tour-copy");
  const tourRule=helpNode("small","lm-help-tour-rule");
  const tourActions=helpNode("div","lm-help-tour-actions");
  const tourBack=helpNode("button","lm-help-tour-back","Voltar");
  const tourNext=helpNode("button","lm-help-tour-next","Entendi");
  const tourClose=helpNode("button","lm-help-tour-close","Fechar");
  tourBack.id="labTourBack";
  tourNext.id="labTourNext";
  tourClose.id="labTourClose";
  for(const button of [tourBack,tourNext,tourClose])button.type="button";
  tourActions.append(tourBack,tourNext);
  tour.append(tourProgress,tourTitle,tourText,tourRule,tourActions,tourClose);
  tourSpotlight.hidden=true;
  tourBackdrop.hidden=true;
  tour.hidden=true;
  document.body.append(tourBackdrop,tourSpotlight,tour);

  const guidedTarget=step=>{
    const node=document.querySelector(step.target);
    if(!node)return null;
    const field=node.closest(".lm-lab-field,.lm-ctrl-focus-field");
    return field&&step.target!=="#labEditDetail"?field:node;
  };
  const showTourPosition=()=>{
    if(tourIndex<0)return;
    const target=tourTarget;
    if(!target)return;
    const rect=target.getBoundingClientRect();
    const margin=10;
    const x=Math.max(margin,Math.min(window.innerWidth-margin,rect.left));
    const y=Math.max(margin,Math.min(window.innerHeight-margin,rect.top));
    tourSpotlight.style.left=x+"px";
    tourSpotlight.style.top=y+"px";
    tourSpotlight.style.width=Math.max(1,Math.min(window.innerWidth-margin-x,rect.width))+"px";
    tourSpotlight.style.height=Math.max(1,Math.min(window.innerHeight-margin-y,rect.height))+"px";
    const width=Math.min(360,window.innerWidth-24);
    tour.style.width=width+"px";
    const height=tour.getBoundingClientRect().height;
    const spaceRight=window.innerWidth-rect.right;
    const spaceLeft=rect.left;
    let left=Math.max(12,(window.innerWidth-width)/2);
    let top;
    if(window.innerWidth>700&&spaceRight>=width+26){
      left=rect.right+18;
      top=Math.max(12,Math.min(window.innerHeight-height-12,rect.top));
    }else if(window.innerWidth>700&&spaceLeft>=width+26){
      left=rect.left-width-18;
      top=Math.max(12,Math.min(window.innerHeight-height-12,rect.top));
    }else{
      top=rect.top>=height+24?rect.top-height-12:
        Math.min(window.innerHeight-height-12,rect.bottom+12);
      top=Math.max(12,top);
    }
    tour.style.left=left+"px";
    // Scrolling or a disclosure can move the target outside the viewport.
    // The help dialog must keep its close button reachable in that case.
    tour.style.top=Math.max(12,Math.min(window.innerHeight-height-12,top))+"px";
  };
  const queueTourPosition=()=>{
    if(tourIndex<0)return;
    cancelAnimationFrame(tourResizeFrame);
    tourResizeFrame=requestAnimationFrame(showTourPosition);
  };
  const closeTour=()=>{
    if(tourIndex<0)return;
    tourIndex=-1;
    tourTarget=null;
    cancelAnimationFrame(tourResizeFrame);
    tour.hidden=true;
    tourBackdrop.hidden=true;
    tourSpotlight.hidden=true;
    for(const trigger of tourTriggers)trigger.setAttribute("aria-expanded","false");
    if(originalModule&&document.body.classList.contains("lm-studio-open")){
      const restore=document.querySelector(originalModule==="video"?"[data-mesa-video]":'[data-mobile-module="'+originalModule+'"]');
      if(restore&&restore.getAttribute("aria-pressed")!=="true")restore.click();
    }
    originalModule=null;
    if(document.body.hasAttribute('data-mesa-compor'))document.dispatchEvent(new CustomEvent('labmattar:tour-close'));
    (tourReturnFocus||overviewTrigger)?.focus({preventScroll:true});
    tourReturnFocus=null;
  };
  const renderTourStep=index=>{
    if(index<0||index>=tourSteps.length)return;
    tourIndex=index;
    const step=tourSteps[index];
    if(step.module&&document.body.classList.contains("lm-studio-open")){
      const module=document.querySelector('[data-mobile-module="'+step.module+'"]');
      if(module&&module.getAttribute("aria-pressed")!=="true")module.click();
    }
    tourProgress.textContent=String(index+1).padStart(2,"0")+" / "+String(tourSteps.length).padStart(2,"0");
    tourTitle.textContent=step.title;
    tourText.textContent=step.text;
    tourRule.replaceChildren(helpNode("strong","", "REGRA / "),document.createTextNode(step.rule));
    tourBack.hidden=index===0;
    tourNext.textContent=index===tourSteps.length-1?"Concluir":"Entendi";
    tour.hidden=false;
    tourBackdrop.hidden=false;
    tourSpotlight.hidden=false;
    const destination={...step};
    if(document.body.hasAttribute('data-mesa-compor'))document.dispatchEvent(new CustomEvent('labmattar:tour-target',{detail:destination}));
    const target=tourTarget=guidedTarget(destination);
    if(target){
      const folded=target.closest("details.mesa-compor-adjust");
      if(folded)folded.open=true;
      target.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
    }
    requestAnimationFrame(()=>{
      queueTourPosition();
      tourNext.focus({preventScroll:true});
    });
  };
  const startTour=()=>{
    dismissHelp();
    tourReturnFocus=document.activeElement;
    const current=document.querySelector('.lm-composition-module-index [data-mobile-module][aria-pressed="true"]');
    originalModule=current?.dataset.mobileModule||
      (document.querySelector('[data-mesa-video][aria-pressed="true"]')?"video":null);
    for(const trigger of tourTriggers)trigger.setAttribute("aria-expanded","true");
    renderTourStep(0);
  };
  for(const trigger of tourTriggers)trigger.addEventListener("click",e=>{
    e.stopPropagation();
    if(tourIndex>=0)closeTour();
    else startTour();
  });
  tourBack.addEventListener("click",()=>renderTourStep(tourIndex-1));
  tourNext.addEventListener("click",()=>{
    if(tourIndex===tourSteps.length-1)closeTour();
    else renderTourStep(tourIndex+1);
  });
  tourClose.addEventListener("click",closeTour);
  tourBackdrop.addEventListener("click",closeTour);
  document.addEventListener("keydown",e=>{
    if(tourIndex<0)return;
    if(e.key==="Escape"){e.preventDefault();closeTour();return;}
    if(e.key==="ArrowLeft"){e.preventDefault();if(tourIndex>0)renderTourStep(tourIndex-1);return;}
    if(e.key==="ArrowRight"){e.preventDefault();if(tourIndex<tourSteps.length-1)renderTourStep(tourIndex+1);else closeTour();return;}
    if(e.key==="Tab"){
      const buttons=[tourClose,...(!tourBack.hidden?[tourBack]:[]),tourNext];
      const index=buttons.indexOf(document.activeElement);
      if(e.shiftKey&&index<=0){e.preventDefault();buttons[buttons.length-1].focus();}
      else if(!e.shiftKey&&index===buttons.length-1){e.preventDefault();buttons[0].focus();}
    }
  });
  window.addEventListener("resize",queueTourPosition,{passive:true});
  window.addEventListener("scroll",queueTourPosition,{passive:true});

  document.addEventListener("pointerdown",e=>{
    if(openHelp&&!openHelp.trigger.contains(e.target)&&!openHelp.panel.contains(e.target))dismissHelp();
  });
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&openHelp){
      e.preventDefault();
      const trigger=openHelp.trigger;
      dismissHelp();
      trigger.focus();
    }
  });
  // Auto-scroll from the browser must not close help immediately after
  // a click. Keep the panel anchored while the tool stays on screen.
  const followHelp=()=>{
    if(!openHelp)return;
    const rect=openHelp.trigger.getBoundingClientRect();
    if(rect.bottom<0||rect.top>window.innerHeight){
      dismissHelp();
      return;
    }
    positionHelp(openHelp.trigger,openHelp.panel);
  };
  window.addEventListener("scroll",followHelp,{passive:true});
  window.addEventListener("resize",followHelp,{passive:true});
  for(const tab of editorTabs){
    tab.addEventListener("click",dismissHelp);
    tab.addEventListener("keydown",e=>{
      if(["ArrowRight","ArrowLeft","Home","End"].includes(e.key))dismissHelp();
    });
  }
  for(const more of document.querySelectorAll("[data-lab-more]")){
    more.addEventListener("toggle",dismissHelp);
  }
  // Sliders show both endpoints and the current value without adding another
  // state system. The endpoints are ordinary labels, not draggable controls.
  for(const input of document.querySelectorAll(".lm-lab-inspector input[type=range]")){
    const scale=document.createElement("div");
    scale.className="lm-ctrl-range-limits";
    const min=document.createElement("span");
    const max=document.createElement("span");
    const unit=input.dataset.unit||'%';
    min.textContent=input.min+unit;max.textContent=input.max+unit;
    scale.append(min,max);
    input.insertAdjacentElement("afterend",scale);
  }
  by("labPhotoBlur").addEventListener("input",()=>{
    if(by("labPhotoEffect").value==="auto")by("labPhotoEffect").value="blur";
  });
  for(const id of Object.values(fields)){
    const el=by(id);
    el.addEventListener(el.tagName==="TEXTAREA"||el.type==="range"||el.type==="text"?"input":"change",()=>{
      const previousFormat=state.format,previousWidth=state.textWidth,previousMScale=state.mScale,previousTitle=state.title,previousFonts=[...state.titleFonts];
      if(id==='labPhoto'&&mesaPhotoPicker)by('labBackground').value='photo';
      readInputs(id);
      if(id==="labTitleInput")remapTitleFonts(previousTitle,state.title,previousFonts);
      if(id==="labType")state.titleFonts=[];
      if(id==="labColor"||id==="labInkColor")state.autoInkVersion=2;
      if(id==="labFormat"&&state.format!==previousFormat){
        rememberedReadingWidths.set(previousFormat,previousWidth);
        rememberMScale(previousFormat,previousMScale);
        if(state.textInset===undefined)state.textWidth=rememberedReadingWidths.has(state.format)?
          rememberedReadingWidths.get(state.format):formatReadingWidths[state.format];
        if(!mesaPhotoPicker||state.mPresentation!=="completo")
          state.mScale=rememberedMScales.get(state.format)??Math.min(previousMScale,maxMScale(state.format));
        rememberedReadingWidths.set(state.format,state.textWidth);
        rememberMScale(state.format,state.mScale);
      }
      if(id==="labMScale")rememberMScale(state.format,state.mScale);
      if(id==="labBackground"||id==="labPhoto")
        window.dispatchEvent(new CustomEvent("labmattar:background-source-change",{detail:{kind:state.background==="color"?"color":"image"}}));
      if(id==="labTextWidth"||id==="labBackground"||id==="labMContent")
        rememberedReadingWidths.set(state.format,state.textWidth);
      activePreset="";render();
      // A posição do M responde no próprio evento do slider, sem aguardar resize/RAF.
      if(id==="labMPositionY"||id==="labMScale")alignMToCopy();
      save();
    });
  }
  // A interface simples opera o mesmo estado que os controles legados.
  const enabled=by("labMEnabled");
  enabled?.addEventListener("change",()=>{
    if(state.mContent!=="off")lastMContent=state.mContent;
    const select=by("labMContent");
    select.value=enabled.checked?(lastMContent==="off"?(state.background==="photo"?"photo":"solid"):lastMContent):"off";
    select.dispatchEvent(new Event("change",{bubbles:true}));
  });
  document.querySelectorAll("[data-lab-preset]").forEach(b=>
    b.addEventListener("click",()=>applyPreset(b.dataset.labPreset)));
  by("labTitleWordsReset").addEventListener("click",()=>{state.titleFonts=[];renderTitleLines();syncTitleWords();requestMeasurement();save();});
  by("labReset").addEventListener("click",requestReset);
  const obs=new ResizeObserver(requestMeasurement);
  obs.observe(board);
  document.fonts.ready.then(requestMeasurement);
  document.fonts.addEventListener?.("loadingdone",requestMeasurement);
  previewImg.addEventListener("load",requestMeasurement);
  maskImg.addEventListener("load",requestMeasurement);
  window.addEventListener("resize",requestMeasurement,{passive:true});
  render();
})();

