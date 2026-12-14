import {sceneCanvas} from './lab-scene.mjs';
import {installMotionInk} from './lab-motion-ink.mjs';
import {normalizeImageAssets,normalizeGallery} from './lab-gallery-model.mjs';
import {installGalleryEditor} from './lab-gallery-ui.mjs';
import {installClipPlacement} from './lab-clip-placement.mjs';
import {lowContrastPages} from './lab-application-rules.mjs';
import {createPage,createMotion,motionBox,createClip,clipBox,isMatrixTransition,privateClipUrl,createBackgroundVideo,backgroundVideoUrl,readSequence,sequenceDocument,movePage,SEQUENCE_KIND,privatePhotoCatalog,createSection,sectionState,hasSectionText,applyDocumentSignature,MAX_SEQUENCE_PAGES} from './lab-sequence.mjs?v=20261118-apresentacoes';
import {createProductionDocument,formatRatioFor,verifyRoundTrip} from './composicao-document.mjs';
import {motionFrame,officialFonts,webDocument,download} from './lab-presentation-export.mjs?v=20261118-apresentacoes';
import {persistProjectDraft,pagesToSections,fetchMotionCatalog} from './lab-project-lifecycle.mjs';
import {installStoryEditor} from './lab-story-ui.mjs?v=20261118-paginas-organizadas';
import {createStoryTemplate,syncStoryReading} from './lab-story-project.mjs';
import {storyLabel} from './lab-story-model.mjs';
import {STORY_PRESETS,loadStoryPreset} from './lab-story-presets.mjs';
import {relativeIndex,sortable,sortGrip} from './mesa-unificada/mesa-sort.mjs';
import {moveSectionTo} from './lab-desk-model.mjs';
const by=id=>document.getElementById(id),copy=value=>JSON.parse(JSON.stringify(value));
const board=by('labArtboard'),bridge=()=>window.LabProductionBridge;
const key='labmattar-pages-v1';
const defaultRoleScales={subtitle:100,body:100,detail:100};
const params=new URLSearchParams(location.search);
const thumbnailMode=params.get('thumbnail')==='1';
// Montar saves shared documents in the parent desk, not in localStorage.
const parentPersistence=params.get('persistence')==='parent'&&window.parent!==window;
const usesLocalDraft=!thumbnailMode&&!parentPersistence;
const mesaGalleryEditor=params.get('embedded')==='mesa'&&params.get('workspace')==='edit';
const uid=prefix=>prefix+'-'+crypto.randomUUID();
const notify=(message,error=false)=>{by('labPagesStatus').textContent=message;by('labPagesStatus').dataset.state=error?'error':'idle';by('labExportStatus').textContent=message;by('labExportStatus').dataset.state=error?'error':busy?'busy':'idle';};
let imageAssets=[],galleryEditor=null,clipPlacement=null,story=null,storyEditor=null;
let documentSignature=null,sections=null,pages=[],current=0,name='Apresentação LABMATTAR',catalog=null,catalogLoading=false,switching=false,busy=false,timer=0,enabled=false,still=true,selectedMotion='',selectedClip='',clipsPlaying=true;
const panel=by('labPages');
// Inicializar após as variáveis do módulo, sem depender de uma requisição
// assíncrona para escapar das declarações ainda não inicializadas abaixo.
if(board&&panel)queueMicrotask(()=>init().catch(error=>notify(error.message,true)));
function nativePage(id=uid('page'),pageName='Página 1',motions=[],clips=[],backgroundVideo=null,gallery=null){
  const {state,photoCatalog}=bridge().snapshot();
  const result=createPage({id,name:pageName,state,photoCatalog,maxEdge:Number(by('labExportSize').value),motions,clips,backgroundVideo,gallery});
  if(sections)result.sectionId=pages[current]?.sectionId||sections[0].id;return result;
}
function readingGeometry(page){
  const {reading,text:{title,subtitle,body,detail}}=page.composition.pages[0];
  return JSON.stringify([reading,title,subtitle,body,detail.label]);
}
function readingRuler(){
  const page=pages.find(page=>page.composition.pages[0].reading.roleScales)||
    pages.find(page=>page.composition.pages[0].reading.insetPercent!==undefined);
  if(!page)return null;
  const {reading,text}=page.composition.pages[0];
  return {inset:reading.insetPercent,width:reading.widthPercent,scale:text.title.scalePercent,
    alignment:reading.alignment??'left',roleScales:reading.roleScales};
}
function signatureMarkCorner(signature){
  const corners=Object.keys(signature.slots).filter(corner=>corner!=='br'||!signature.folio);
  return corners.find(corner=>signature.slots[corner].kind==='brand')??
    corners.find(corner=>['symbol','symbol-label'].includes(signature.slots[corner].kind))??'';
}
function rulerControls(){
  const {state}=bridge().snapshot(),ruler=readingRuler();
  return {...(ruler??{inset:state.margin,width:state.textWidth,scale:state.titleScale,alignment:'left'}),
    roleScales:ruler?.roleScales??defaultRoleScales,signatureCorner:signatureMarkCorner(documentSignature),
    folio:Boolean(documentSignature.folio)};
}
function withReadingRuler(page,{inset,width,scale,alignment='left',roleScales}){
  const native=page.composition.pages[0];
  if(native.reading.insetPercent===inset&&native.reading.widthPercent===width&&native.text.title.scalePercent===scale&&
    (native.reading.alignment??'left')===alignment&&(!roleScales||native.surface.marginPercent===inset&&
      Object.keys(defaultRoleScales).every(role=>roleScales[role]===native.reading.roleScales?.[role])))return page;
  const {positionYPercent}=native.reading;
  const reading={widthPercent:width,positionYPercent,insetPercent:inset,
    ...(alignment==='center'?{alignment}:{}),...(roleScales?{roleScales}:{})};
  const surface=roleScales?{...native.surface,marginPercent:inset}:native.surface;
  const updated={...native,surface,reading,
    text:{...native.text,title:{...native.text.title,scalePercent:scale}}};
  return {...page,composition:{...page.composition,pages:[updated]}};
}
async function applyReadingRuler(ruler){
  if(!mesaGalleryEditor||deliveryBusy())return false;
  const {inset,width,scale,alignment='left',roleScales,signatureCorner}=ruler;
  const scales=[scale,...Object.keys(defaultRoleScales).map(role=>roleScales?.[role])];
  if(!Number.isFinite(inset)||inset<4||inset>16||!Number.isFinite(width)||width<40||width>100||
    !scales.every(value=>Number.isFinite(value)&&value>=70&&value<=140)||!['left','center'].includes(alignment))
    throw Error('Confira os valores da régua da apresentação.');
  commit();
  const original=current,previous=pages,context=bridge().snapshot();
  const signature=copy(documentSignature),from=signatureMarkCorner(signature);
  if(from&&signatureCorner!==from){
    if(!Object.hasOwn(signature.slots,signatureCorner)||signatureCorner==='br'&&signature.folio)
      throw Error('Escolha um canto disponível para a marca.');
    const {slots}=signature;
    [slots[from],slots[signatureCorner]]=[slots[signatureCorner],slots[from]];
    signature.preset='custom';
  }
  const resized=pages.map(page=>withReadingRuler(page,ruler));
  const updated=applyDocumentSignature(resized,signature,context.photoCatalog);
  switching=true;
  try{
    await document.fonts.ready;
    for(const [index,page] of previous.entries()){
      if(page===resized[index]||!page.gallery||page.gallery.region)continue;
      current=index;
      bridge().restore(verifyRoundTrip(page.composition,privatePhotoCatalog(page.composition,context.photoCatalog)));
      bridge().alignReading();
      const region=galleryEditor.measureRegion();
      if(region)updated[index].gallery={...page.gallery,region};
    }
    current=original;
    bridge().restore(verifyRoundTrip(updated[current].composition,privatePhotoCatalog(updated[current].composition,context.photoCatalog)));
    pages=updated;
    documentSignature=signature;
  }catch(error){
    current=original;
    bridge().restore(context.state);
    throw error;
  }finally{switching=false;}
  commit();
  return true;
}
function commit(){
  if(switching||busy||!pages.length)return {deferred:true};
  clearTimeout(timer);if(sections)syncSectionBackground();
  const old=pages[current],next=nativePage(old.id,old.name,old.motions,old.clips||[],old.backgroundVideo||null,old.gallery||null);
  // Keep the gallery rendered on this page in place before applying a text edit.
  if(mesaGalleryEditor&&next.gallery&&!next.gallery.region&&
    old.composition.pages[0].surface.format===next.composition.pages[0].surface.format&&readingGeometry(old)!==readingGeometry(next)){
    const region=galleryEditor?.renderedRegion(old.id);
    if(region)next.gallery.region=region;
  }
  if(old.chapter)next.chapter=old.chapter;
  pages[current]=next;
  pages=syncStoryReading(pages,current,story,bridge().snapshot().photoCatalog);
  pages=applyDocumentSignature(pages,documentSignature,bridge().snapshot().photoCatalog);
  const result=usesLocalDraft?persistProjectDraft(localStorage,key,{document:sequenceDocument(name,pages,sections,documentSignature,imageAssets,story),current,enabled}):{ok:true,message:''};
  by('labSaveState').textContent=result.message;by('labSaveState').dataset.state=result.ok?'success':'error';
  if(!result.ok)notify(result.message,true);
  renderPages();applySectionVisual();galleryEditor?.render();
  window.dispatchEvent(new CustomEvent('labmattar:pages-commit'));
  return result;
}
let pageListKey='',deliveryFormat='pdf',videoAbort=null;
let pageSort,sectionSort,motionOrder,clipOrder;
function deliveryBusy(){return busy||switching||Boolean(window.LabExportPNG?.isExporting?.());}
function closeDelivery(){if(deliveryBusy())return;by('labDeliveryDialog').close();commit();}
function renderDelivery(){
  by('labWebPublishing').hidden=deliveryFormat!=='html';
  by('labVideoOptions').hidden=deliveryFormat!=='mp4';
  document.querySelector('.lab-delivery-quality').hidden=deliveryFormat==='mp4';
  const slug=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,72)||'nova-apresentacao';
  by('labPublicationAddress').textContent='labmattar.com/capitulo-4/'+slug+'/';
  const names={horizontal:'Horizontal / 16:9',vertical:'Vertical / 9:16',quadrado:'Quadrado / 1:1',editorial:'Editorial / √2:1',a4:'A4 / 210 × 297 mm'};
  const included=deliveryFormat==='png'||(deliveryFormat==='mp4'&&by('labVideoScope').value==='current')?[{page:pages[current],index:current}]:pages.map((page,index)=>({page,index}));
  by('labDeliveryName').textContent=name;by('labDeliveryCount').textContent=story&&deliveryFormat==='html'?story.topics.length+' SEÇÕES / '+story.topics.reduce((n,topic)=>n+topic.photoPageIds.length,0)+' FOTOS':included.length+' PÁGINA'+(included.length>1?'S':'');
  const list=by('labDeliveryPages');list.replaceChildren();
  for(const {page,index} of included){const item=document.createElement('li'),number=document.createElement('span'),caption=document.createElement('div'),title=document.createElement('span'),detail=document.createElement('small');
    number.textContent=String(index+1).padStart(2,'0');number.className='lab-delivery-page-number';title.textContent=page.name;detail.textContent=names[page.composition.pages[0].surface.format];caption.append(title,detail);item.append(number,caption);list.append(item);}
  for(const button of document.querySelectorAll('button[data-delivery-format]'))button.setAttribute('aria-pressed',String(button.dataset.deliveryFormat===deliveryFormat));
  for(const [id,format] of [['labExportPdf','pdf'],['labExportHtml','html'],['labExportPng','png'],['labExportMp4','mp4']])by(id).hidden=format!==deliveryFormat;
  by('labDeliveryScope').textContent=deliveryFormat==='mp4'?`MP4 / ${included.length} página${included.length>1?'s':''} / ${Number(by('labVideoSeconds').value)*included.length} s / 30 fps / sem áudio`:deliveryFormat==='png'?`PNG / página ${current+1}: ${pages[current].name}`:deliveryFormat==='pdf'?`PDF / ${pages.length} página${pages.length>1?'s':''} / motions como quadros estáticos`:`SITE HTML / ${pages.length} página${pages.length>1?'s':''} / motions animados e recursos incorporados`;
}
function openDelivery(){
  if(deliveryBusy()||by('labDeliveryDialog').open)return;
  commit();renderDelivery();by('labVideoProgress').hidden=true;by('labVideoProgress').value=0;by('labExportStatus').textContent='';by('labExportStatus').dataset.state='idle';by('labDeliveryDialog').showModal();
}
function syncDeliveryControls(){
  const status=by('labExportStatus'),dialog=by('labDeliveryDialog'),locked=deliveryBusy();
  by('labDeliveryStatus').textContent=status.textContent;by('labDeliveryStatus').dataset.state=status.dataset.state;
  dialog.setAttribute('aria-busy',String(locked));
  for(const button of dialog.querySelectorAll('button'))button.disabled=locked&&button.id!=='labVideoCancel';
  for(const input of by('labVideoOptions').querySelectorAll('input,select'))input.disabled=locked;
  by('labVideoCancel').hidden=!videoAbort;by('labExportSize').disabled=locked;
  by('labOpenDelivery').disabled=locked;by('labReviewDelivery').disabled=locked;
}
function initDelivery(){
  by('labProjectPreview').addEventListener('click',()=>by('labPresentation').click());
  by('labOpenDelivery').addEventListener('click',openDelivery);by('labReviewDelivery').addEventListener('click',openDelivery);
  by('labDeliveryClose').addEventListener('click',closeDelivery);by('labDeliveryBack').addEventListener('click',closeDelivery);
  by('labDeliveryDialog').addEventListener('cancel',event=>{event.preventDefault();closeDelivery();});
  for(const button of document.querySelectorAll('button[data-delivery-format]'))button.addEventListener('click',()=>{if(deliveryBusy())return;deliveryFormat=button.dataset.deliveryFormat;renderDelivery();});
  for(const id of ['labVideoScope','labVideoSeconds','labVideoQuality'])by(id).addEventListener('change',renderDelivery);
  by('labVideoCancel').addEventListener('click',()=>videoAbort?.abort());
  new MutationObserver(syncDeliveryControls).observe(by('labExportStatus'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-state']});
  syncDeliveryControls();
}

function setWorkspaceView(view){
  const inspector=by('laboratorio').querySelector('.lm-lab-inspector');
  inspector.dataset.workspaceContext=view;
  by('labWorkflowContext').hidden=view!=='edit';
  applySectionVisual();
  by('labPages').hidden=view!=='pages';by('labWorkflowMotion').hidden=view!=='motion';
  for(const button of document.querySelectorAll('button[data-workspace-view]'))button.setAttribute('aria-pressed',String(button.dataset.workspaceView===view));
}
function renderPages(){
  window.LabSignatureComposer?.renderPageNumber();
  const select=by('labPageSelect');select.replaceChildren();
  pages.forEach((page,index)=>select.add(new Option(String(index+1).padStart(2,'0')+' / '+page.name,String(index))));
  select.value=String(current);by('labPageName').value=pages[current].name;by('labSequenceName').value=name;
  by('labPageCount').textContent=`${current+1} / ${pages.length}`;
  const inMesa=document.body.hasAttribute('data-mesa-compor');
  by('labWorkflowContext').textContent=`${sections&&!inMesa?sections.find(section=>section.id===pages[current].sectionId).name+' / ':''}${pages[current].name}`;
  storyEditor?.render();
  if(story){const topic=story.topics.find(item=>item.pageIds.includes(pages[current].id));by('labPageCount').textContent=(story.topics.indexOf(topic)+1)+' / '+story.topics.length+' SEÇÕES';if(!inMesa)by('labWorkflowContext').textContent=storyLabel({story,pages},topic.id)+' / '+pages[current].name;renderSectionControls();return;}
  const listKey=JSON.stringify([sections,pages.map((page,index)=>[page.id,page.name,page.sectionId,page.composition.pages[0].surface.format,index===current])]);
  if(listKey!==pageListKey){
    const list=by('labPageList');list.replaceChildren();const targets=new Map();
    if(sections)for(const section of sections){
      const group=document.createElement('section');group.className='lab-section-group';group.dataset.sectionId=section.id;
      const header=document.createElement('div');header.className='lab-section-heading';
      const caption=document.createElement('span');caption.textContent=section.name+' / '+pages.filter(page=>page.sectionId===section.id).length+' páginas';
      const add=document.createElement('button');add.type='button';add.textContent='+ PÁGINA';add.dataset.addToSection=section.id;add.addEventListener('click',()=>addPageToSection(section.id).catch(error=>notify(error.message,true)));
      caption.tabIndex=0;caption.dataset.sortFocus='';
      header.append(sortGrip(),caption,add);group.append(header);const entries=document.createElement('div');entries.className='lab-section-pages';group.append(entries);list.append(group);targets.set(section.id,entries);
    }
    pages.forEach((page,index)=>{
      const button=document.createElement('button');button.type='button';button.dataset.pageId=page.id;button.dataset.pageIndex=String(index);
      button.setAttribute('aria-pressed',String(index===current));
      const number=document.createElement('span');number.className='lab-page-number';number.textContent=String(index+1).padStart(2,'0');
      const caption=document.createElement('span'),name=document.createElement('span'),format=document.createElement('small');
      name.textContent=page.name;format.textContent=({horizontal:'16:9 / Horizontal',vertical:'9:16 / Vertical',quadrado:'1:1 / Quadrado',editorial:'Editorial',a4:'A4 vertical'})[page.composition.pages[0].surface.format];
      caption.append(name,format);button.append(sortGrip(),number,caption);
      button.addEventListener('click',async()=>{try{await switchPage(index);by('labPageList').querySelector('[data-page-index="'+index+'"]')?.focus({preventScroll:true});}catch(error){notify(error.message,true);}});(targets.get(page.sectionId)||list).append(button);
    });pageListKey=listKey;
    pageSort?.refresh();
    sectionSort?.refresh();
  }
  by('labPageEarlier').disabled=current===0||Boolean(sections&&pages[current-1]?.sectionId!==pages[current].sectionId);by('labPageLater').disabled=current===pages.length-1||Boolean(sections&&pages[current+1]?.sectionId!==pages[current].sectionId);
  renderSectionControls();
  by('labPageDelete').disabled=pages.length===1;
}

function currentSection(){return sections?.find(section=>section.id===pages[current]?.sectionId)||null;}
function currentSectionBackground(){
  const section=currentSection();return section?{...copy(section.background),id:section.id,hasText:hasSectionText(section.id,pages)}:null;
}
function applySectionVisual(){
  const background=currentSectionBackground();
  if(!background){delete board.dataset.sectionActive;delete board.dataset.sectionPhotoText;by('labSectionScope').hidden=true;return;}
  board.dataset.sectionActive='true';board.dataset.sectionPhotoText=String(background.mode==='photo'&&background.hasText);
  board.dataset.backdrop=background.mode==='color'?'color':background.treatment;
  by('labSectionScope').hidden=by('laboratorio').querySelector('.lm-lab-inspector').dataset.workspaceContext!=='edit';by('labSectionScope').textContent='Fundo da seção '+currentSection().name+' / compartilhado por '+pages.filter(page=>page.sectionId===background.id).length+' páginas.';
}
function syncSectionBackground(){
  const section=currentSection();if(!section)return;
  const snapshot=bridge().snapshot(),candidate=createSection(section.id,section.name,snapshot.state,snapshot.photoCatalog).background;
  if(candidate.photoEffect==='auto')candidate.treatment=section.background.treatment;
  if(pages[current].backgroundVideo)candidate.video=copy(pages[current].backgroundVideo);
  if(candidate.mode==='photo'&&(snapshot.state.mContent==='photo'||pages.some((page,index)=>index!==current&&page.sectionId===section.id&&page.composition.pages[0].m.content==='photo')))candidate.treatment='blur';
  const changed=JSON.stringify(candidate)!==JSON.stringify(section.background);section.background=candidate;
  const expected=sectionState(snapshot.state,section);
  if(['background','color','photo','focusX','focusY','mContent','photoContrast','photoEffect','photoBlur','photoGlass','photoZoom'].some(key=>snapshot.state[key]!==expected[key])){
    const previous=switching;switching=true;try{bridge().restore(expected);}finally{switching=previous;}
  }
  if(changed)for(let index=0;index<pages.length;index++){
    if(index===current||pages[index].sectionId!==section.id)continue;
    if(candidate.video)pages[index].backgroundVideo=copy(candidate.video);else delete pages[index].backgroundVideo;
    const state=verifyRoundTrip(pages[index].composition,snapshot.photoCatalog);
    pages[index].composition=createProductionDocument({state:sectionState(state,section),photoCatalog:snapshot.photoCatalog,maxEdge:pages[index].composition.output.maxEdge});
  }
}
function renderSectionControls(){
  const section=currentSection();by('labEnableSections').hidden=Boolean(sections);by('labSectionTools').hidden=!sections;by('labPageSectionField').hidden=!sections;
  try{by('labSectionRestore').hidden=!localStorage.getItem(key+'-before-section-demo');}catch{by('labSectionRestore').hidden=true;}
  if(!section)return;
  by('labSectionName').value=section.name;by('labSectionSettingsTitle').textContent='FUNDO E AJUSTES / '+section.name;
  by('labSectionBackgroundInfo').textContent=section.background.mode==='photo'?(section.background.video?'Vídeo compartilhado / ':'Fotografia compartilhada / ')+(section.background.photoEffect==='glass'?'com efeito de vidro':section.background.treatment==='blur'?'desfocada':'nítida'):'Cor compartilhada / '+section.background.color;
  by('labSectionTreatment').value=section.background.treatment;
  by('labSectionTreatment').disabled=section.background.mode==='color'||pages.some(page=>page.sectionId===section.id&&page.composition.pages[0].m.content==='photo');
  const index=sections.indexOf(section);by('labSectionEarlier').disabled=index===0;by('labSectionLater').disabled=index===sections.length-1;
  by('labSectionDelete').disabled=sections.length===1||pages.every(page=>page.sectionId===section.id);
  const select=by('labPageSection');select.replaceChildren();for(const item of sections)select.add(new Option(item.name,item.id));select.value=section.id;
}
function sortSectionPages(){const id=pages[current]?.id;pages.sort((a,b)=>sections.findIndex(section=>section.id===a.sectionId)-sections.findIndex(section=>section.id===b.sectionId));current=pages.findIndex(page=>page.id===id);}
function blankPage(state,photoCatalog,sectionId){
  const value={...copy(state),title:'NOVA\nPÁGINA',titleFonts:[],subtitle:'',readingDetail:'',mCaption:'',body:'',bodyFields:undefined,bodyMode:'oculto'};
  const page=createPage({id:uid('page'),name:'Página '+(pages.length+1),state:value,photoCatalog,maxEdge:Number(by('labExportSize').value)});page.sectionId=sectionId;const video=sections?.find(section=>section.id===sectionId)?.background.video;if(video)page.backgroundVideo=copy(video);return page;
}
async function addPageToSection(sectionId){
  if(pages.length>=MAX_SEQUENCE_PAGES){notify(`Esta sequência já tem ${MAX_SEQUENCE_PAGES} páginas.`,true);return;}
  commit();const section=sections.find(section=>section.id===sectionId),snapshot=bridge().snapshot();
  const page=blankPage(sectionState(snapshot.state,section),snapshot.photoCatalog,sectionId);pages.push(page);sortSectionPages();
  enabled=true;await switchPage(pages.findIndex(item=>item.id===page.id),{capture:false});
}
async function moveCurrentPageToSection(sectionId){
  const target=sections.find(section=>section.id===sectionId);if(!target||target===currentSection())return;
  commit();const id=pages[current].id,snapshot=bridge().snapshot();
  pages[current].composition=createProductionDocument({state:sectionState(snapshot.state,target),photoCatalog:snapshot.photoCatalog,maxEdge:Number(by('labExportSize').value)});pages[current].sectionId=sectionId;if(target.background.video)pages[current].backgroundVideo=copy(target.background.video);else delete pages[current].backgroundVideo;
  sortSectionPages();await switchPage(pages.findIndex(page=>page.id===id),{capture:false});
}
function enableSections(){
  if(sections)return;
  if(pages.length>30)throw Error('A conversão cria uma seção por página e aceita até 30 páginas. O projeto atual foi preservado.');
  commit();const snapshot=bridge().snapshot(),next=pagesToSections(pages,snapshot.photoCatalog,()=>uid('section'));
  readSequence(sequenceDocument(name,next.pages,next.sections,documentSignature,imageAssets),snapshot.photoCatalog,catalog);
  pages=next.pages;sections=next.sections;enabled=true;commit();notify('Seções ativadas. As páginas existentes conservaram seus fundos. Use Seção desta página para agrupar.');
}
function resetAvailability(){
  let available=false;try{available=Boolean(localStorage.getItem(key+'-before-reset'));}catch{}
  window.dispatchEvent(new CustomEvent('labmattar:reset-availability',{detail:{available}}));
}
function backupBeforeReset(){
  if(deliveryBusy())return false;
  commit();
  const result=persistProjectDraft(localStorage,key+'-before-reset',{document:sequenceDocument(name,pages,sections,documentSignature,imageAssets,story),current,enabled});
  if(!result.ok){notify('Não foi possível guardar a cópia de recuperação. Baixe o projeto JSON antes de restaurar.',true);return false;}
  resetAvailability();return true;
}
async function undoReset(){
  if(deliveryBusy())return;
  const previous=JSON.parse(localStorage.getItem(key+'-before-reset')||'null');
  if(!previous)throw Error('Não há restauração para desfazer.');
  await load(previous.document,{currentIndex:previous.current});
  enabled=Boolean(previous.enabled);
  const result=commit();
  if(!result?.ok){notify('Estudo recuperado nesta sessão. A cópia de recuperação foi preservada; baixe o projeto JSON para guardar as alterações.',true);return;}
  localStorage.removeItem(key+'-before-reset');resetAvailability();
  notify('Apresentação anterior recuperada, incluindo páginas, seções, fundos e motions.');
}
function confirmSectionAction(message,label='CONTINUAR'){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='lab-section-confirm';dialog.setAttribute('aria-label','Confirmar alteração da apresentação');
    const text=document.createElement('p');text.textContent=message;
    const actions=document.createElement('div'),cancel=document.createElement('button'),accept=document.createElement('button');cancel.textContent='CANCELAR';accept.textContent=label;accept.dataset.sectionConfirm='true';
    const finish=value=>{dialog.close();dialog.remove();resolve(value);};cancel.onclick=()=>finish(false);accept.onclick=()=>finish(true);dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});actions.append(cancel,accept);dialog.append(text,actions);document.body.append(dialog);dialog.showModal();cancel.focus();
  });
}
async function sectionDemo(){
  if(!await confirmSectionAction('Abrir o ensaio com duas seções e seis páginas? Uma cópia do projeto atual será guardada neste navegador para restaurar depois.','ABRIR ENSAIO'))return;
  commit();if(!localStorage.getItem(key+'-before-section-demo'))localStorage.setItem(key+'-before-section-demo',JSON.stringify(sequenceDocument(name,pages,sections,documentSignature,imageAssets,story)));
  const snapshot=bridge().snapshot(),nextSections=[],nextPages=[];
  const titles=['UM INÍCIO\nEM COMUM','O QUE NOS\nAPROXIMA','UMA IDEIA\nEM MOVIMENTO','O PROJETO\nGANHA FORMA','CONTEÚDO\nEM SEQUÊNCIA','UM NOVO\nPERCURSO'];
  const bodies=['Uma imagem permanece enquanto a narrativa avança.','Role para percorrer as páginas desta seção.','O mesmo fundo reúne momentos diferentes de leitura.','Uma nova seção traz outra imagem e outro conjunto de páginas.','Os textos usam a entrada do sistema de identidade.','Ao voltar a rolagem, você revisita o conteúdo com a mesma organização.'];
  const names=['Abertura','Contexto','Proposta','Conceito','Desenvolvimento','Encerramento'];
  for(let group=0;group<2;group++){
    const state={...copy(snapshot.state),format:'horizontal',background:'photo',photo:group===0?'64':'179',mContent:'off',marker:'none',focusX:50,focusY:50,guides:'nenhuma',type:'alternada',titleFonts:[],subtitle:'',titleScale:85,textWidth:65,margin:7,
      signature:{preset:'editorial',scale:100,slots:{tl:{kind:'text',text:'LABMATTAR / ENSAIO',symbol:'M.svg'},tr:{kind:'symbol',text:'',symbol:'vaso_03.svg'},bl:{kind:'text',text:'APRESENTAÇÃO POR SEÇÕES',symbol:'M.svg'},br:{kind:'text',text:'2026',symbol:'M.svg'}}}};
    const section=createSection(uid('section'),group===0?'Introdução':'O projeto',state,snapshot.photoCatalog);nextSections.push(section);
    for(let n=0;n<3;n++){const index=group*3+n;const page=createPage({id:uid('page'),name:names[index],state:{...state,title:titles[index],body:bodies[index],bodyMode:'visivel'},photoCatalog:snapshot.photoCatalog,maxEdge:1920});page.sectionId=section.id;nextPages.push(page);}
  }
  await load(sequenceDocument('Ensaio / apresentação por seções',nextPages,nextSections));setWorkspaceView('pages');notify('Ensaio aberto. Use Revisar e exportar → Site HTML ou Ver apresentação para percorrer as seções.');
}
function initSections(){
  const handle=action=>()=>Promise.resolve().then(action).catch(error=>notify(error.message,true));
  by('labEnableSections').addEventListener('click',handle(enableSections));
  by('labSectionDemo').addEventListener('click',handle(sectionDemo));
  by('labSectionRestore').addEventListener('click',handle(async()=>{const previous=localStorage.getItem(key+'-before-section-demo');if(!previous||!await confirmSectionAction('Restaurar o projeto anterior ao ensaio? Salve o ensaio como projeto antes, se quiser guardá-lo.','RESTAURAR PROJETO'))return;await load(JSON.parse(previous));localStorage.removeItem(key+'-before-section-demo');renderSectionControls();}));
  by('labSectionAdd').addEventListener('click',handle(async()=>{
    if(sections.length>=30||pages.length>=MAX_SEQUENCE_PAGES){notify('Limite de seções ou páginas atingido.',true);return;}
    commit();const snapshot=bridge().snapshot(),section=createSection(uid('section'),'Seção '+(sections.length+1),snapshot.state,snapshot.photoCatalog);
    sections.splice(sections.indexOf(currentSection())+1,0,section);const page=blankPage(sectionState(snapshot.state,section),snapshot.photoCatalog,section.id);pages.push(page);sortSectionPages();await switchPage(pages.findIndex(item=>item.id===page.id),{capture:false});
  }));
  by('labSectionName').addEventListener('change',event=>{currentSection().name=event.target.value.trim().slice(0,120)||'Seção';commit();});
  by('labSectionTreatment').addEventListener('change',event=>{const section=currentSection();section.background.treatment=event.target.value;section.background.photoEffect='auto';const previous=switching;switching=true;try{bridge().restore(sectionState(bridge().snapshot().state,section));}finally{switching=previous;}commit();});
  by('labSectionEditBackground').addEventListener('click',()=>{setWorkspaceView('edit');by('laboratorio').querySelector('button[data-mobile-module=fundo]').click();});
  by('labPageSection').addEventListener('change',event=>{const id=event.target.value;handle(()=>moveCurrentPageToSection(id))();});
  for(const [id,delta] of [['labSectionEarlier',-1],['labSectionLater',1]])by(id).addEventListener('click',()=>{commit();const section=currentSection(),from=sections.indexOf(section),to=from+delta;if(to<0||to>=sections.length)return;sections.splice(from,1);sections.splice(to,0,section);sortSectionPages();commit();});
  by('labSectionDelete').addEventListener('click',handle(async()=>{const section=currentSection();if(sections.length<2||pages.every(page=>page.sectionId===section.id)||!await confirmSectionAction('Excluir a seção '+section.name+' e suas páginas?','EXCLUIR SEÇÃO'))return;pages=pages.filter(page=>page.sectionId!==section.id);sections=sections.filter(item=>item!==section);current=0;await switchPage(0,{capture:false});}));
}

function registerPhotos(photoCatalog){
  const known=bridge().snapshot().photoCatalog;
  for(const [photoKey,original] of Object.entries(photoCatalog)){
    if(known[photoKey]||!(/^(ext|loc)-/.test(photoKey)))continue;
    const isLocal=photoKey.startsWith('loc-');
    const url=isLocal?null:new URL(original,location.origin);
    const provider=isLocal?'local':url.pathname.startsWith('/mesa-media/')?'mesa':url.pathname==='/api/acervo/public-media'?'public':url.searchParams.get('provider');
    window.dispatchEvent(new CustomEvent('labmattar:acervo-select',{detail:{photoKey,original,provider,
      id:isLocal?photoKey:url.searchParams.get('id'),projectId:url?.searchParams.get('project')||undefined,
      name:isLocal?'Fotografia local do projeto':'Fotografia do projeto',restore:true}}));
  }
}
async function settled(){
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function switchPage(index,{capture=true}={}){
  if(busy||index<0||index>=pages.length)return;
  clipPlacement?.cancel();
  if(capture)commit();switching=true;
  try{
    const ruler=readingRuler();
    if(ruler)pages[index]=withReadingRuler(pages[index],ruler);
    current=index;const base=bridge().snapshot().photoCatalog;
    const photoCatalog=privatePhotoCatalog(pages[current].composition,base);registerPhotos(photoCatalog);
    bridge().restore(verifyRoundTrip(pages[current].composition,photoCatalog));
    by('labExportSize').value=String(pages[current].composition.output.maxEdge);
    await settled();applySectionVisual();selectedMotion=pages[current].motions[0]?.id||'';renderMotions();renderBackgroundVideo();renderPages();
  }finally{switching=false;commit();syncDeliveryControls();}
}
function syncBackgroundVideoControls({force=false}={}){
  const video=pages[current]?.backgroundVideo||null;
  const inMesa=document.body.hasAttribute('data-mesa-compor');
  const label=by('labBackgroundVideoStatus');
  const remove=by('labBackgroundVideoRemove');
  if(label)label.textContent=video?(inMesa?video.name:'Vídeo de fundo · '+video.name+' · loop sem áudio'):'';
  if(remove)remove.hidden=!video;
  const field=by('labBackgroundFrameField');if(!field)return;
  field.hidden=!video;if(!video)return;
  const player=by('labAmbientVideo'),duration=player?.duration,known=Number.isFinite(duration)&&duration>0;
  const value=video.frameSeconds,maximum=known?Math.min(3600,Math.floor(duration*100)/100):3600;
  for(const id of ['labBackgroundFrame','labBackgroundFrameRange']){
    const input=by(id);input.max=String(Math.max(maximum,value));if(force||document.activeElement!==input)input.value=String(value);input.disabled=!known;
  }
  const range=by('labBackgroundFrameRange'),limits=range.nextElementSibling;
  if(limits?.classList.contains('lm-ctrl-range-limits')){limits.firstElementChild.textContent='0 s';limits.lastElementChild.textContent=maximum.toLocaleString('pt-BR')+' s';}
  by('labBackgroundFrameCurrent').disabled=!known;by('labBackgroundFramePreview').disabled=!known;
  by('labBackgroundFramePreview').textContent=inMesa?(backgroundStill?'Retomar reprodução':'Ver quadro'):(backgroundStill?'REPRODUZIR VÍDEO':'VER QUADRO DE PNG/PDF');
  by('labBackgroundFramePreview').setAttribute('aria-pressed',String(backgroundStill));
  by('labBackgroundFrameHint').textContent=known&&value>duration+1e-6?
    'O quadro salvo ultrapassa a duração atual do vídeo. Escolha outro quadro antes de exportar.':
    (inMesa?'PNG e PDF usam este quadro.':(sections?'Quadro compartilhado pela seção. ':'')+'PNG e PDF usam '+value.toLocaleString('pt-BR',{maximumFractionDigits:2})+' s. HTML e MP4 mantêm o movimento.');
}
let backgroundRenderRevision=0,backgroundStill=false,backgroundFrameAbort=null,backgroundFrameQueue=Promise.resolve(),backgroundSeekVersion=0;
function backgroundPlayers(){return [...document.querySelectorAll('video.lm-lab-background-video')];}
function showBackgroundFrame(){
  const version=++backgroundSeekVersion,revision=backgroundRenderRevision,pageId=pages[current]?.id,seconds=pages[current]?.backgroundVideo?.frameSeconds,signal=backgroundFrameAbort?.signal;
  backgroundFrameQueue=backgroundFrameQueue.catch(()=>{}).then(async()=>{
    if(version!==backgroundSeekVersion||revision!==backgroundRenderRevision||pageId!==pages[current]?.id||!backgroundStill)return;
    const {seekStillMedia}=await import('./lab-video-export.mjs');
    await seekStillMedia(backgroundPlayers(),seconds,signal);
  }).catch(error=>{if(error.name!=='AbortError')notify(error.message,true);});
  return backgroundFrameQueue;
}
function setBackgroundFrame(value){
  const video=pages[current]?.backgroundVideo,player=by('labAmbientVideo');
  if(!video||deliveryBusy()||!Number.isFinite(value)||!Number.isFinite(player?.duration))return;
  video.frameSeconds=Number(Math.max(0,Math.min(value,Math.min(3600,Math.floor(player.duration*100)/100))).toFixed(2));
  backgroundStill=true;commit();syncBackgroundVideoControls();showBackgroundFrame();
}
async function prepareBackgroundFrame({live=false}={}){
  if(live||!pages[current]?.backgroundVideo)return {restore:async()=>{}};
  await backgroundFrameQueue;
  const players=backgroundPlayers(),seconds=pages[current].backgroundVideo.frameSeconds;
  const snapshots=players.map(video=>({video,time:video.currentTime,play:!video.paused||video.autoplay&&!backgroundStill}));
  const {seekStillMedia}=await import('./lab-video-export.mjs');
  const restore=async()=>{await Promise.allSettled(snapshots.map(async({video,time,play})=>{
    if(!video.isConnected)return;
    try{await seekStillMedia([video],time);}finally{if(play)video.play().catch(()=>{});}
  }));};
  try{await seekStillMedia(players,seconds,backgroundFrameAbort?.signal);return {frameSeconds:seconds,restore};}
  catch(error){await restore();throw error;}
}
function renderBackgroundVideo(){
  backgroundFrameAbort?.abort();backgroundFrameAbort=new AbortController();
  const revision=++backgroundRenderRevision;
  for(const video of document.querySelectorAll('.lm-lab-background-video')){
    video.pause();video.removeAttribute('src');video.load();video.remove();
  }
  const currentPage=pages[current],background=currentPage?.backgroundVideo||null;
  board.dataset.videoBackground=background?'true':'false';
  syncBackgroundVideoControls();
  if(!background)return;
  const ambient=by('labAmbientPhoto'),mask=by('labMaskPhoto'),marker=by('labMarkerPhoto');
  const targets=[[ambient,'labAmbientVideo'],[mask,'labMaskVideo'],[marker,'labMarkerVideo'],
    [by('labFocusImage'),'labFocusVideo']];
  const players=targets.map(([img,id])=>{
    const video=document.createElement('video');
    video.id=id;video.className='lm-lab-background-video';
    video.muted=true;video.defaultMuted=true;video.loop=true;video.playsInline=true;
    video.autoplay=!backgroundStill;video.preload='auto';video.setAttribute('aria-hidden','true');
    if(id==='labFocusVideo'){
      video.classList.add('lm-lab-focus-video');
      video.style.objectPosition=by('labFocusX').value+'% '+by('labFocusY').value+'%';
      img.append(video);
    }else img.insertAdjacentElement('afterend',video);
    video.addEventListener('error',()=>{
      if(revision===backgroundRenderRevision)notify('Vídeo de fundo indisponível. Confira o arquivo e o acesso ao acervo.',true);
    });
    if(id==='labAmbientVideo')video.addEventListener('loadedmetadata',()=>{
      if(revision!==backgroundRenderRevision)return;
      syncBackgroundVideoControls();if(backgroundStill&&!deliveryBusy())showBackgroundFrame();
    },{once:true});
    return video;
  });
  const pageId=currentPage.id;
  const apply=src=>{
    if(revision!==backgroundRenderRevision||pages[current]?.id!==pageId)return;
    for(const video of players){video.src=src;if(!backgroundStill)video.play().catch(()=>{});}
  };
  if(background.provider==='local'){
    window.LabAcervo?.localVideoUrl?.(background.fileId).then(apply).catch(error=>{
      if(revision===backgroundRenderRevision)notify('Vídeo de fundo local indisponível: '+error.message,true);
    });
  }else apply(backgroundVideoUrl(background));
}
function renderMotions(){
  galleryEditor?.render();
  const layer=by('labPageMotions');
  for(const video of layer.querySelectorAll('video')){video.motionInk?.dispose();video.pause();video.removeAttribute('src');video.load();}
  layer.replaceChildren();
  if(!catalog){renderMotionControls();renderClips();return;}
  for(const motion of pages[current].motions){
    const asset=catalog.find(asset=>asset.id===motion.assetId),video=document.createElement('video');
    video.dataset.motionId=motion.id;video.dataset.motionInk="";video.dataset.motionControls="false";video.muted=true;video.defaultMuted=true;video.loop=true;video.playsInline=true;
    video.poster=asset.poster;video.src=asset.video;video.preload='auto';video.autoplay=!still;
    const update=()=>{
      if(still){video.pause();video.currentTime=Math.max(0,Math.min(motion.frameSeconds,video.duration-1/30));}
      else video.play().catch(()=>{});
    };
    video.addEventListener('loadedmetadata',update,{once:true});layer.append(video);
  }
  placeMotions();installMotionInk(layer);requestAnimationFrame(placeMotions);renderMotionControls();
  renderClips();
}
function placeMotions(){
  if(!pages.length)return;
  for(const motion of catalog?pages[current].motions:[]){
    const video=by('labPageMotions').querySelector(`[data-motion-id="${motion.id}"]`);
    if(!video)continue;
    const asset=catalog.find(asset=>asset.id===motion.assetId),box=motionBox(motion,asset,board.offsetWidth,board.offsetHeight);
    Object.assign(video.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});video.motionInk?.sync();
  }
  placeClips();
}
function renderMotionControls(){
  const list=by('labMotionInstance');list.replaceChildren();
  if(!catalog){
    motionOrder?.([]);
    by('labMotionSettings').hidden=true;by('labMotionEmpty').hidden=false;
    by('labMotionEmpty').textContent=catalogLoading?'Carregando o acervo Motion. Você já pode editar e salvar as páginas.':'Acervo Motion indisponível. Os motions do projeto estão preservados. Recarregue o catálogo para visualizar e exportar esses elementos.';
    by('labMotionOpen').textContent=catalogLoading?'CARREGANDO MOTION…':'RECARREGAR CATÁLOGO MOTION';by('labMotionOpen').disabled=catalogLoading;
    return;
  }
  by('labMotionOpen').disabled=false;by('labMotionOpen').textContent=mesaGalleryEditor?'Adicionar motion':'ADICIONAR MOTION';
  by('labMotionEmpty').textContent='Adicione uma animação da Matriz à página atual.';
  for(const motion of pages[current].motions){const asset=catalog.find(asset=>asset.id===motion.assetId);list.add(new Option(asset.title,motion.id));}
  motionOrder?.([...list.options]);
  if(!pages[current].motions.some(motion=>motion.id===selectedMotion))selectedMotion=pages[current].motions[0]?.id||'';
  by('labMotionSettings').hidden=!selectedMotion;by('labMotionEmpty').hidden=Boolean(selectedMotion);list.value=selectedMotion;
  const motion=pages[current].motions.find(motion=>motion.id===selectedMotion);if(!motion)return;
  const asset=catalog.find(asset=>asset.id===motion.assetId);
  for(const [input,field] of [['labMotionX','x'],['labMotionY','y'],['labMotionWidth','width'],['labMotionFrame','frameSeconds']])by(input).value=String(motion[field]);
  by('labMotionFrame').max=String(asset.duration);by('labMotionEdit').href=asset.editor;
  by('labMotionPreview').textContent=still?'VER MOVIMENTO':'VER QUADRO DO PDF';
  by('labMotionPreview').setAttribute('aria-pressed',String(still));
}

function placeClips(preview){
  if(!pages.length)return;
  const layer=by('labPageVideos');
  if(!layer)return;
  const clips=pages[current].clips||[];
  const matrixPage=clips.length===1&&isMatrixTransition(clips[0]);
  board.toggleAttribute('data-matrix-transition',matrixPage);
  layer.style.mixBlendMode=matrixPage?clips[0].matrix?.blend||'':'normal';
  layer.toggleAttribute('data-blended-clips',clips.some(clip=>clip.playback&&clip.playback.blend!=='normal'));
  for(const clip of clips){
    const video=[...layer.querySelectorAll('video')].find(node=>node.dataset.clipId===clip.id);
    if(!video)continue;
    const box=clipBox(preview?.id===clip.id?preview:clip,board.offsetWidth,board.offsetHeight);
    Object.assign(video.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
    if(clip.playback)video.dataset.clipFrame=String(clip.frameSeconds);
  }
  clipPlacement?.position();
}
function renderClips(){
  const layer=by('labPageVideos');
  if(!layer||!pages.length)return;
  for(const video of layer.querySelectorAll('video')){
    video.pause();video.removeAttribute('src');video.load();
  }
  layer.replaceChildren();
  const {id:pageId,clips=[]}=pages[current];
  for(const clip of clips){
    const video=document.createElement('video');
    video.dataset.clipId=clip.id;video.setAttribute('aria-label',clip.name);
    const playback=clip.playback;
    video.muted=video.defaultMuted=playback?.autoplay??true;
    video.loop=playback?.loop??clip.matrix?.loop??true;video.playsInline=true;
    const autoplay=clipsPlaying&&(playback?.autoplay??clip.matrix?.autoplay??true);
    video.preload=playback?'auto':'metadata';video.autoplay=autoplay;
    if(playback){
      video.dataset.clipAutoplay=String(playback.autoplay);
      video.controls=playback.controls;
      video.style.mixBlendMode=playback.blend;
      for(const event of ['play','pause','ended'])video.addEventListener(event,()=>{
        if(clip.id===selectedClip&&video.isConnected)syncClipPlay(clip);
      });
    }
    if(clip.matrix?.blend==='screen')video.style.filter='invert(1)';
    if(clip.provider==='local'){
      window.LabAcervo?.localVideoUrl?.(clip.fileId).then(src=>{
        if(layer.contains(video)){video.src=src;if(autoplay)video.play().catch(()=>{});}
      }).catch(()=>{
        if(layer.contains(video))
          by('labClipStatus').textContent='Vídeo local não encontrado neste navegador. Reimporte o arquivo original.';
      });
    }else video.src=privateClipUrl(clip);
    video.addEventListener('loadedmetadata',()=>{
      const active=pages[current]?.id===pageId&&pages[current].clips?.find(item=>item.id===clip.id);
      if(active&&video.isConnected&&!deliveryBusy()&&video.videoWidth&&video.videoHeight){
        const aspect=video.videoWidth/video.videoHeight;
        if(aspect>=.25&&aspect<=4&&Math.abs(aspect-active.aspect)>.005){
          active.aspect=aspect;placeClips();commit();
        }
      }
      if(autoplay)video.play().catch(()=>{});
    });
    video.addEventListener('error',()=>{
      if(layer.contains(video)){
        by('labClipStatus').textContent='Vídeo indisponível. Verifique o acesso à conta ou o formato original.';
      }
    });
    layer.append(video);
    if(autoplay)video.play().catch(()=>{});
  }
  placeClips();requestAnimationFrame(placeClips);renderClipControls();
}
function renderClipControls(){
  const clips=pages[current]?.clips||[],select=by('labClipInstance');
  select.replaceChildren();
  for(const clip of clips)select.add(new Option(clip.name,clip.id));
  clipOrder?.([...select.options]);
  if(!clips.some(clip=>clip.id===selectedClip))selectedClip=clips[0]?.id||'';
  by('labClipSettings').hidden=!selectedClip;
  by('labClipEmpty').hidden=Boolean(clips.length);
  const clip=clips.find(item=>item.id===selectedClip);
  const options=by('labClipPlaybackOptions');
  if(options)options.hidden=!clip?.playback;
  clipPlacement?.position();
  if(!clip)return;
  select.value=selectedClip;
  for(const [input,field] of [['labClipX','x'],['labClipY','y'],['labClipWidth','width'],['labClipFrame','frameSeconds']]){
    by(input).value=String(clip[field]);
  }
  syncClipPlay(clip);
}
function selectedClipVideo(){
  return [...by('labPageVideos').querySelectorAll('video')].find(video=>video.dataset.clipId===selectedClip);
}
function syncClipPlay(clip){
  const video=clip.playback?selectedClipVideo():null;
  const playing=video?!video.paused&&!video.ended:clipsPlaying;
  by('labClipPlay').textContent=playing?'PAUSAR VÍDEO':'REPRODUZIR VÍDEO';
  by('labClipPlay').setAttribute('aria-pressed',String(playing));
}
function installPageClipOptions(){
  const dialog=document.createElement('dialog');
  dialog.className='lab-page-clip-dialog';
  dialog.setAttribute('aria-labelledby','labPageClipTitle');
  dialog.innerHTML=`<form>
    <h2 id="labPageClipTitle">Inserir vídeo na página</h2>
    <p data-video-name></p>
    <fieldset><legend>Reprodução</legend>
      <label><input name="autoplay" type="checkbox" checked> Reprodução automática (Autoplay)</label>
      <label><input name="loop" type="checkbox"> Repetir em loop</label>
      <label><input name="controls" type="checkbox" checked> Mostrar controles</label>
    </fieldset>
    <label for="labPageClipBlend">Mesclagem</label>
    <select name="blend" id="labPageClipBlend">
      <option value="normal">Normal</option>
      <option value="multiply">Multiplicar (Multiply)</option>
      <option value="screen">Tela (Screen)</option>
    </select>
    <output role="status" hidden></output>
    <div class="lab-page-clip-actions"><button type="button">Cancelar</button><button type="submit">Inserir vídeo</button></div>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),submit=form.querySelector('[type=submit]'),output=form.querySelector('output');
  let pending;
  function open(clip,editing=false){
    if(dialog.open||deliveryBusy())return;
    pending={clip,pageId:pages[current].id,editing};
    form.reset();output.hidden=true;
    form.querySelector('h2').textContent=editing?'Opções do vídeo':'Inserir vídeo na página';
    form.querySelector('[data-video-name]').textContent=clip.name;
    submit.textContent=editing?'Aplicar':'Inserir vídeo';
    if(clip.playback){
      form.elements.blend.value=clip.playback.blend;
      for(const field of ['autoplay','controls','loop'])form.elements[field].checked=clip.playback[field];
    }
    dialog.showModal();
  }
  form.querySelector('[type=button]').onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    try{
      if(deliveryBusy()||pages[current].id!==pending.pageId)throw Error('Selecione a página de destino e abra o vídeo novamente.');
      commit();
      const page=pages[current],clips=page.clips||[],values=new FormData(form);
      const previous=pending.editing?clips.find(clip=>clip.id===pending.clip.id):pending.clip;
      if(!previous)throw Error('O vídeo foi removido da página.');
      if(!pending.editing&&clips.length>=8)throw Error('Use até oito vídeos por página.');
      const clip={...previous,playback:{blend:values.get('blend'),autoplay:values.has('autoplay'),
        controls:values.has('controls'),loop:values.has('loop')}};
      page.clips=pending.editing?clips.map(item=>item.id===clip.id?clip:item):[...clips,clip];
      selectedClip=clip.id;enabled=true;
      dialog.close();renderClips();commit();
      notify('Vídeo atualizado na página.');
    }catch(error){output.textContent=error.message;output.hidden=false;}
  };
  const edit=document.createElement('button');
  edit.type='button';edit.id='labClipPlaybackOptions';edit.textContent='Reprodução e mesclagem';edit.hidden=true;
  edit.onclick=()=>{
    const clip=pages[current]?.clips?.find(item=>item.id===selectedClip);
    if(clip?.playback)open(clip,true);
  };
  by('labClipSettings').append(edit);
  return open;
}
function installLayerOrder(select,field,title,render){
  const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('div');
  details.className='lab-layer-order';
  summary.textContent=title;
  details.append(summary,list);
  select.after(details);
  const sort=sortable(list,{
    selector:'[data-layer]',key:row=>row.dataset.layer,disabled:deliveryBusy,
    move(from,to,after){
      const layers=pages[current][field];
      const index=layers.findIndex(item=>item.id===from),target=layers.findIndex(item=>item.id===to);
      movePage(layers,index,relativeIndex(index,target,after)-index);
      render();
      commit();
    },
  });
  let rendered='';
  return options=>{
    details.hidden=options.length<2;
    const key=JSON.stringify(options.map(option=>[option.value,option.text]));
    if(key===rendered)return;
    rendered=key;
    list.replaceChildren(...options.map(option=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.layer=option.value;
      button.append(sortGrip(),option.text);
      button.onclick=()=>{
        select.value=option.value;
        select.dispatchEvent(new Event('change'));
      };
      return button;
    }));
    sort.refresh();
  };
}
async function capturePrivateClips(width,height){
  const items=[],layer=by('labPageVideos');
  for(const clip of pages[current].clips||[]){
    const video=[...layer.querySelectorAll('video')].find(node=>node.dataset.clipId===clip.id);
    if(!video)throw Error('Vídeo do projeto não encontrado: '+clip.name);
    if(video.error)throw Error('Vídeo indisponível: '+clip.name);
    video.preload='auto';
    if(video.readyState<2)await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{cleanup();reject(Error('Vídeo não carregou: '+clip.name));},15000);
      const done=()=>{cleanup();resolve();};
      const fail=()=>{cleanup();reject(Error('Vídeo indisponível: '+clip.name));};
      const cleanup=()=>{clearTimeout(timeout);video.removeEventListener('loadeddata',done);video.removeEventListener('error',fail);};
      video.addEventListener('loadeddata',done,{once:true});
      video.addEventListener('error',fail,{once:true});
    });
    if(video.error)throw Error('Vídeo indisponível: '+clip.name);
    const wasPlaying=!video.paused&&!video.ended;
    video.pause();
    const target=Math.max(0,Math.min(clip.frameSeconds,Number.isFinite(video.duration)?
      Math.max(0,video.duration-.05):clip.frameSeconds));
    if(Math.abs(video.currentTime-target)>.08)await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{cleanup();reject(Error('Quadro de vídeo não carregou: '+clip.name));},15000);
      const done=()=>{cleanup();resolve();};
      const fail=()=>{cleanup();reject(Error('Vídeo indisponível: '+clip.name));};
      const cleanup=()=>{clearTimeout(timeout);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);};
      video.addEventListener('seeked',done,{once:true});
      video.addEventListener('error',fail,{once:true});
      video.currentTime=target;
    });
    const canvas=document.createElement('canvas');
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    if(!canvas.width||!canvas.height)throw Error('Dimensões do vídeo indisponíveis: '+clip.name);
    const context=canvas.getContext('2d');
    context.drawImage(video,0,0);
    let matrixPoster;
    if(clip.matrix){
      matrixPoster=canvas.toDataURL('image/png');
      const frame=context.getImageData(0,0,canvas.width,canvas.height);
      const shade=clip.matrix.blend==='screen'?255:0;
      for(let i=0;i<frame.data.length;i+=4){
        frame.data[i+3]=255-frame.data[i];
        frame.data[i]=frame.data[i+1]=frame.data[i+2]=shade;
      }
      context.putImageData(frame,0,0);
    }
    const box=clipBox(clip,width,height);
    const frame=clip.provider==='mesa'?canvas.toDataURL('image/jpeg',.88):canvas.toDataURL('image/png');
    items.push({kind:'image',privateClipId:clip.id,source:frame,...(matrixPoster?{matrixPoster}:{}),
      ...(clip.playback?{positionedVideo:true,blend:clip.playback.blend}:{}),
      sourceWidth:canvas.width,assetName:clip.name,...box});
    if(wasPlaying)video.play().catch(()=>{});
  }
  return items;
}

function closeLibrary(){
  by('labMotionLibrary').close();
  for(const video of by('labMotionLibrary').querySelectorAll('video')){video.motionInk?.dispose();video.pause();video.removeAttribute('src');video.load();}
  by('labMotionLibraryItems').replaceChildren();
}
async function openLibrary(){
  if(!catalog&&!await loadMotionCatalog())return;
  const list=by('labMotionLibraryItems');list.replaceChildren();
  for(const asset of catalog){
    const button=document.createElement('button');button.type='button';button.dataset.motionAsset=asset.id;
    const video=document.createElement('video');video.src=asset.video;video.poster=asset.poster;
    video.dataset.motionInk="";video.dataset.motionControls="false";video.autoplay=false;video.muted=true;video.loop=true;video.playsInline=true;video.addEventListener("loadedmetadata",()=>{video.currentTime=asset.cut??Math.max(0,video.duration-1/30);},{once:true});
    const text=document.createElement('span');text.textContent=asset.title;
    const detail=document.createElement('small');detail.textContent=asset.duration.toLocaleString('pt-BR')+' s · '+asset.aspect;
    button.append(video,text,detail);button.addEventListener('click',()=>{
      if(pages[current].motions.length>=20){notify('Esta página já tem 20 elementos de motion.',true);return;}
      commit();const motion=createMotion(asset,uid('motion'));pages[current].motions.push(motion);selectedMotion=motion.id;
      enabled=true;closeLibrary();renderMotions();commit();notify(asset.title+' adicionado à página.');
    });list.append(button);
  }
  by('labMotionLibrary').showModal();installMotionInk(list);
}
async function load(document,{currentIndex=0}={}){
  const validated=readSequence(document,bridge().snapshot().photoCatalog,catalog);
  switching=true;
  try{story=validated.story||null;pageListKey='';imageAssets=validated.imageAssets||[];registerPhotos(validated.photoCatalog);sections=validated.sections||null;pages=validated.pages.map(({state,...page})=>page);documentSignature=copy(validated.signature||validated.pages[0].state.signature);pages=applyDocumentSignature(pages,documentSignature,validated.photoCatalog);name=validated.name;current=0;enabled=true;}
  finally{switching=false;}
  await switchPage(Math.max(0,Math.min(Number(currentIndex)||0,pages.length-1)),{capture:false});
}
async function openStoryPreset(id){
  const preset=STORY_PRESETS.find(item=>item.id===id);if(!preset)throw Error('Modelo de apresentação não encontrado.');
  const project=await loadStoryPreset(id);if(deliveryBusy())throw Error('Conclua a operação atual antes de abrir o modelo.');
  if(!await confirmSectionAction('Abrir '+preset.name+'? O projeto atual será substituído. Salve o JSON antes de trocar se quiser guardar suas alterações.','ABRIR CÓPIA'))return;
  await load(project);setWorkspaceView('pages');commit();notify(preset.name+' aberto como cópia editável. Use Editar seção para alterar textos e fotos.');
}
async function loadComposition(document){
  const photoCatalog=privatePhotoCatalog(document,bridge().snapshot().photoCatalog),state=verifyRoundTrip(document,photoCatalog);
  switching=true;
  try{story=null;pageListKey='';imageAssets=[];sections=null;documentSignature=copy(state.signature);registerPhotos(photoCatalog);bridge().restore(state);pages=[{id:uid('page'),name:'Página 1',composition:copy(document),motions:[],clips:[]}];current=0;enabled=false;}
  finally{switching=false;}
  await switchPage(0,{capture:false});
}
async function captureMotions(width,height){
  if(!catalog&&pages[current].motions.length)throw Error('Recarregue o catálogo Motion antes de exportar uma página com motions. As referências estão preservadas.');
  const items=[];
  for(const motion of pages[current].motions){
    const asset=catalog.find(asset=>asset.id===motion.assetId),box=motionBox(motion,asset,width,height);
    items.push({kind:'image',motionId:motion.id,assetName:asset.title,sourceWidth:asset.width,
      source:await motionFrame(asset,motion.frameSeconds),...box});
  }
  items.push(...await capturePrivateClips(width,height));
  return items;
}
function confirmStudy(pages){const names=lowContrastPages(pages);return !names.length||confirm("Contraste baixo em: "+names.join(", ")+". Revise a combinação ou confirme a exportação como estudo.");}
async function exportVideo(){
  if(deliveryBusy())return;
  commit();
  const seconds=Number(by('labVideoSeconds').value),all=by('labVideoScope').value==='all';
  const indices=all?pages.map((_,index)=>index):[current];
  if(!catalog&&indices.some(index=>pages[index].motions.length)){notify('Recarregue o catálogo Motion antes de exportar os motions preservados.',true);return;}
  if(!confirmStudy(indices.map(index=>pages[index])))return;
  const format=pages[indices[0]].composition.pages[0].surface.format;
  if(indices.some(index=>pages[index].composition.pages[0].surface.format!==format)){
    notify('Para reunir a sequência em um MP4, use o mesmo formato em todas as páginas. Você também pode exportar apenas a página em edição.',true);return;
  }
  if(!Number.isFinite(seconds)||seconds<2||seconds>30||seconds*indices.length>180){
    notify('Escolha de 2 a 30 segundos por página, com até 3 minutos no total.',true);return;
  }
  const original=current,originalState=bridge().snapshot().state;
  const selected={motion:selectedMotion,clip:selectedClip};
  const lab=by('laboratorio'),previousInert=lab.inert;
  const progress=by('labVideoProgress');progress.value=0;progress.hidden=false;
  videoAbort=new AbortController();const signal=videoAbort.signal;
  busy=true;switching=true;lab.inert=true;panel.setAttribute('aria-busy','true');
  notify('Preparando vídeo MP4…');
  try{
    const [{encodeMP4,videoSize,videoConfig},{readyMedia,seekMedia,frameRenderer}]=await Promise.all([
      import('./vendor/lab-video.js'),import('./lab-video-export.mjs')]);
    let scene,renderFrame,size;
    const receipts=[];
    const preparePage=async position=>{
      signal.throwIfAborted();current=indices[position];
      notify(`Preparando página ${position+1} de ${indices.length}…`);
      const photos=privatePhotoCatalog(pages[current].composition,bridge().snapshot().photoCatalog);
      registerPhotos(photos);bridge().restore(verifyRoundTrip(pages[current].composition,photos));
      await settled();applySectionVisual();renderMotions();renderBackgroundVideo();await settled();
      scene=await window.LabRenderer.capture({edge:1920,ask:false,live:true});
      await readyMedia(scene.media,signal);
      const ratio=formatRatioFor(pages[current].composition.pages[0].surface.format);
      const dimensions=videoSize(...ratio,by('labVideoQuality').value);
      if(size&&(size.width!==dimensions.width||size.height!==dimensions.height))throw Error('As páginas da sequência precisam ter as mesmas dimensões.');
      size=dimensions;renderFrame=frameRenderer(size.width,size.height,by('labVideoText').checked);
      receipts.push({id:pages[current].id,name:pages[current].name,...size});
    };
    await preparePage(0);await videoConfig(size.width,size.height);
    const blob=await encodeMP4({...size,seconds,pageCount:indices.length,signal,
      preparePage:position=>position===0?undefined:preparePage(position),
      renderFrame:async(position,time)=>{
        // A shared section backdrop continues across its pages; page motions restart.
        let preceding=0;
        if(sections)for(let p=position-1;p>=0&&pages[indices[p]].sectionId===pages[current].sectionId;p--)preceding+=seconds;
        await seekMedia(scene.media,time,preceding+time,signal);
        return renderFrame(scene,time);
      },
      onProgress:(done,total,position,stage)=>{
        progress.value=Math.round(done/total*100);
        notify(stage==='done'?'Finalizando MP4…':`MP4 / página ${position+1} de ${indices.length} / ${progress.value}%`);
      }});
    signal.throwIfAborted();
    const slug=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').toLowerCase().slice(0,64)||'apresentacao';
    download(blob,`labmattar-${slug}-${size.width}x${size.height}.mp4`);
    window.LabPages.lastExport={schemaVersion:1,renderer:'labmattar-scene-v1',type:'mp4',...size,
      fps:30,seconds:seconds*indices.length,audio:false,pages:receipts,bytes:blob.size};
    notify(`MP4 concluído / ${size.width} × ${size.height} / ${seconds*indices.length} s / sem áudio.`);
  }catch(error){notify(error.name==='AbortError'?'Vídeo cancelado. O projeto foi preservado.':'MP4 não concluído: '+error.message,error.name!=='AbortError');}
  finally{
    try{
      current=original;bridge().restore(originalState);await settled();
      selectedMotion=selected.motion;selectedClip=selected.clip;
      renderMotions();renderBackgroundVideo();renderPages();
    }finally{
      lab.inert=previousInert;switching=false;busy=false;videoAbort=null;
      panel.removeAttribute('aria-busy');by('labVideoCancel').hidden=true;
      by('labExportStatus').dataset.state=by('labExportStatus').dataset.state==='error'?'error':'idle';
      commit();
    }
  }
}
async function exportSequence(type,options={}){
  if(deliveryBusy())return;
  if(type==='mp4')return exportVideo();
  if(!catalog&&pages.some(page=>page.motions.length)){notify('Recarregue o catálogo Motion antes de exportar os motions preservados.',true);return;}
  commit();if(type!=='preview'&&!confirmStudy(pages))return;
  if(['html','preview'].includes(type)&&pages.some(page=>(page.clips||[]).some(clip=>!['mesa','mesa-library'].includes(clip.provider))||page.backgroundVideo)){
    if(!confirm('LABMATTAR / VÍDEOS PRIVADOS\\n\\nO HTML offline incorpora os vídeos de fundo e os outros vídeos selecionados. Quem receber o arquivo poderá assisti-los mesmo sem acesso ao Drive. O limite é 32 MB por vídeo e 64 MB por apresentação.\\n\\nDeseja incorporar esses vídeos no arquivo?'))return;
  }
  let preview=null,previewDocument;if(type==='preview'&&!options.returnPreview){preview=options.previewWindow||window.open('about:blank','_blank');if(preview){preview.opener=null;preview.document.body.textContent='Preparando apresentação…';}}
  commit();const original=current,originalState=bridge().snapshot().state,project=sequenceDocument(name,pages,sections,documentSignature,imageAssets,story);
  readSequence(project,bridge().snapshot().photoCatalog,catalog);
  const active=pages[current];busy=true;switching=true;panel.setAttribute('aria-busy','true');
  const lab=by('laboratorio'),previousInert=lab.inert;lab.inert=true;
  try{
    const scenes=[], edge=options.review?1920:Number(by('labExportSize').value);
    const chapterReader=project.pages.some(page=>page.chapter);
    for(let index=0;index<pages.length;index++){
      current=index;notify(`Renderizando página ${index+1} de ${pages.length}…`);
      const photoCatalog=privatePhotoCatalog(pages[index].composition,bridge().snapshot().photoCatalog);
      registerPhotos(photoCatalog);bridge().restore(verifyRoundTrip(pages[index].composition,photoCatalog));
      await settled();applySectionVisual();renderMotions();renderBackgroundVideo();
      await settled();
      const scene=await window.LabRenderer.capture({edge,ask:false,forReview:Boolean(options.review)||chapterReader});
      scene.id=pages[index].id;scene.name=pages[index].name;scene.documentName=name;
      scene.motions=copy(pages[index].motions);scene.clips=copy(pages[index].clips||[]);
       scene.backgroundVideo=pages[index].backgroundVideo?copy(pages[index].backgroundVideo):null;scenes.push(scene);
    }
    const warnings=[...new Set(scenes.flatMap((scene,index)=>scene.warnings.map(warning=>`Página ${index+1}: ${warning}`)))];
    if(type!=='preview'&&warnings.length&&!confirm('LABMATTAR / Qualidade dos originais\n\n'+warnings.join('\n')+'\n\nExportar na dimensão selecionada?')){
      preview?.close();notify('Exportação cancelada. O projeto foi preservado.');return;
    }
    const fonts=await officialFonts();
    if(type==='pdf'){
      const {createPDF}=await import('./vendor/lab-pdf.js');
      download(await createPDF(scenes,fonts),'labmattar-apresentacao.pdf');
    }else{
      const html=await webDocument(scenes,project,catalog||[],fonts,{review:options.review}),blob=new Blob([html],{type:'text/html;charset=utf-8'});
      if(type==='preview'&&options.returnPreview)previewDocument=blob;
      else if(type==='preview'&&preview){const url=URL.createObjectURL(blob);preview.location.replace(url);const cleanup=setInterval(()=>{if(preview.closed){URL.revokeObjectURL(url);clearInterval(cleanup);}},1000);}
      else download(blob,'labmattar-site.html');
    }
    window.LabPages.lastExport={schemaVersion:1,renderer:'labmattar-scene-v1',type,maxEdge:edge,pages:scenes.map(scene=>({id:scene.id,name:scene.name,width:scene.width,height:scene.height,outputWidth:scene.outputWidth,outputHeight:scene.outputHeight,rasterized:scene.rasterized})),warnings};
    notify(`${pages.length} página${pages.length>1?'s':''} / ${type==='pdf'?'PDF':type==='html'?'SITE HTML':'APRESENTAÇÃO'} concluído.`);
    return previewDocument;
  }catch(error){
    const rect=selector=>{const element=board.querySelector(selector);if(!element)return null;const box=element.getBoundingClientRect(),css=getComputedStyle(element);return {x:box.x,y:box.y,width:box.width,height:box.height,scrollWidth:element.scrollWidth,clientWidth:element.clientWidth,hidden:element.hidden,visibility:css.visibility,font:css.fontSize};};
    window.LabPages.lastExportError={page:current+1,name:pages[current].name,status:by('labStatus').textContent,fit:by('labTitleFitInfo').textContent,board:{width:board.offsetWidth,height:board.offsetHeight,...board.getBoundingClientRect().toJSON()},copy:rect('#labCopy'),reading:rect('#labReading'),title:rect('#labRenderedTitle'),body:rect('#labRenderedBody'),footer:rect('.lm-lab-bottom'),kicker:rect('.lm-lab-kicker')};
    preview?.close();notify('Exportação não concluída / página '+(current+1)+': '+error.message,true);
  }
  finally{
    current=original;bridge().restore(originalState);await settled();selectedMotion=active.motions[0]?.id||'';renderMotions();renderBackgroundVideo();renderPages();
    lab.inert=previousInert;switching=false;busy=false;panel.removeAttribute('aria-busy');commit();
    by('labExportStatus').setAttribute('data-state',by('labExportStatus').dataset.state==='busy'?'idle':by('labExportStatus').dataset.state);
  }
}
async function deskThumbnail(id,preview=false){
  if(deliveryBusy())throw Error('Aguarde a operação atual.');
  const index=pages.findIndex(page=>page.id===id);if(index<0)throw Error('Página não encontrada.');
  const original=current,state=copy(bridge().snapshot().state);busy=true;switching=true;
  try{current=index;const photoCatalog=privatePhotoCatalog(pages[index].composition,bridge().snapshot().photoCatalog);registerPhotos(photoCatalog);bridge().restore(verifyRoundTrip(pages[index].composition,photoCatalog));await settled();applySectionVisual();renderMotions();renderBackgroundVideo();await settled();const scene=await window.LabRenderer.capture({edge:1920,ask:false,thumbnail:true});const canvas=await sceneCanvas(scene,preview?1920:640);return canvas.toDataURL('image/webp',preview ? .93 : .86);}
  finally{
    try{
      current=original;bridge().restore(state);await settled();applySectionVisual();renderMotions();renderBackgroundVideo();
    }finally{
      switching=false;busy=false;
      syncDeliveryControls();
    }
  }
}

async function loadMotionCatalog(){
  if(catalogLoading)return false;
  catalogLoading=true;panel.dataset.motionCatalog='loading';renderMotionControls();
  try{
    const next=await fetchMotionCatalog();
    // Só liberar renderização após conferir hashes de todas as referências.
    readSequence(sequenceDocument(name,pages,sections,documentSignature,imageAssets,story),bridge().snapshot().photoCatalog,next);
    catalog=next;panel.dataset.motionCatalog='ready';return true;
  }catch(error){catalog=null;panel.dataset.motionCatalog='unavailable';notify('Páginas disponíveis / Motion: '+error.message,true);return false;}
  finally{catalogLoading=false;renderMotions();}
}
async function init(){
  pages=[nativePage()];documentSignature=copy(bridge().snapshot().state.signature);
  window.LabPages={create:()=>{commit();const doc=sequenceDocument(name,pages,sections,documentSignature,imageAssets,story);readSequence(doc,bridge().snapshot().photoCatalog,catalog);return doc;},load,loadComposition,captureMotions,captureImages:(width,height,options)=>galleryEditor?.capture(width,height,options)||[],getSignature:()=>copy(documentSignature),setSignature:signature=>{documentSignature=copy(signature);pages=applyDocumentSignature(pages,signature,bridge().snapshot().photoCatalog);enabled=true;notify("Assinatura atualizada em todas as páginas do documento.");},
    validate:document=>readSequence(document,bridge().snapshot().photoCatalog,catalog),
    validateComposition:document=>verifyRoundTrip(document,privatePhotoCatalog(document,bridge().snapshot().photoCatalog)),
    hasSequence:()=>Boolean(story)||Boolean(sections)||enabled||pages.length>1||pages.some(page=>page.motions.length||(page.clips||[]).length||page.backgroundVideo||page.gallery),
    sectionBackground:currentSectionBackground,applySectionVisual,prepareBackgroundFrame,
    persist:commit,backupBeforeReset,undoReset,reloadMotionCatalog:loadMotionCatalog,
    snapshot:()=>({document:copy(sequenceDocument(name,pages,sections,documentSignature,imageAssets,story)),currentPageId:pages[current]?.id,busy:deliveryBusy()}),
    selectPage:id=>switchPage(pages.findIndex(page=>page.id===id)),
    rulerControls,applyReadingRuler,
    pageNumber:()=>current+1,
    workspace:setWorkspaceView,thumbnail:deskThumbnail,isBusy:deliveryBusy,
    selectGalleryImage:id=>galleryEditor?.select(id),
    export:exportSequence,openDelivery,kind:SEQUENCE_KIND};
  try{
    const saved=usesLocalDraft?JSON.parse(localStorage.getItem(key)||'null'):null;
    if(saved){const result=readSequence(saved.document,bridge().snapshot().photoCatalog,catalog);
      switching=true;story=result.story||null;pageListKey='';imageAssets=result.imageAssets||[];sections=result.sections||null;registerPhotos(result.photoCatalog);pages=result.pages.map(({state,...page})=>page);documentSignature=copy(result.signature||result.pages[0].state.signature);pages=applyDocumentSignature(pages,documentSignature,result.photoCatalog);name=result.name;enabled=saved.enabled;current=Math.min(Number(saved.current)||0,pages.length-1);
      bridge().restore({...result.pages[current].state,signature:documentSignature});by('labExportSize').value=String(pages[current].composition.output.maxEdge);switching=false;await settled();}
  }catch{switching=false;let recovered=false;try{localStorage.setItem(key+'-recovery',localStorage.getItem(key)||'');recovered=true;}catch{}notify('O rascunho anterior não pôde ser reaberto.'+(recovered?' Uma cópia de recuperação foi preservada neste navegador.':' Abra seu projeto JSON para recuperar a sequência.'),true);}
  galleryEditor=installGalleryEditor({board,container:by('labPanel-imagem'),editFrames:mesaGalleryEditor,
    getState:()=>({pageId:pages[current]?.id,gallery:pages[current]?.gallery||null,assets:imageAssets,state:bridge().snapshot().state}),
    onError:message=>notify(message,true),
    onChange:async({pageId,gallery,assets,create})=>{
      if(deliveryBusy())throw Error('Conclua a exportação antes de alterar as imagens.');
      commit();let target=pages.find(page=>page.id===pageId);if(!target)throw Error('A página selecionada já não existe.');
      const merged=new Map(imageAssets.map(asset=>[asset.id,asset]));for(const asset of assets)merged.set(asset.id,asset);
      const nextAssets=normalizeImageAssets([...merged.values()]),nextGallery=normalizeGallery(gallery,nextAssets);
      const source=verifyRoundTrip(target.composition,privatePhotoCatalog(target.composition,bridge().snapshot().photoCatalog));
      if(create&&!target.gallery&&(source.title.trim()||(source.bodyMode==='visivel'&&(source.body.trim()||source.bodyFields?.length)))){
        if(pages.length>=MAX_SEQUENCE_PAGES)throw Error(`Esta sequência já tem ${MAX_SEQUENCE_PAGES} páginas.`);
        const state={...source,title:'',titleFonts:[],subtitle:'',readingDetail:'',body:'',bodyFields:undefined,bodyMode:'oculto',mContent:'off',mCaption:''};
        const created=createPage({id:uid('page'),name:'Imagens',state,photoCatalog:bridge().snapshot().photoCatalog,maxEdge:target.composition.output.maxEdge,gallery:nextGallery,backgroundVideo:target.backgroundVideo||null});
        if(sections)created.sectionId=target.sectionId;const index=pages.indexOf(target)+1;pages.splice(index,0,created);imageAssets=nextAssets;enabled=true;await switchPage(index,{capture:false});
      }else{
        imageAssets=nextAssets;if(nextGallery)target.gallery=nextGallery;else delete target.gallery;
        const used=new Set(pages.flatMap(page=>page.gallery?.items.map(item=>item.assetId)||[]));imageAssets=imageAssets.filter(asset=>used.has(asset.id));
        enabled=true;commit();galleryEditor?.render();
      }
      notify('Imagens da página atualizadas.');
    }});
  if(mesaGalleryEditor)clipPlacement=installClipPlacement(board,{
    current:()=>{
      const page=pages[current],text=page?.composition.pages[0].text;
      return {pageId:page?.id,clip:page?.clips?.find(clip=>clip.id===selectedClip),
        hasText:Boolean(text&&(text.title.value.trim()||text.subtitle?.value||text.detail.label||text.body.visible&&(text.body.value.trim()||text.body.fields?.length)))};
    },
    select:id=>{if(id!==selectedClip){selectedClip=id;renderClipControls();}},
    preview:placeClips,
    apply:(pageId,next)=>{
      const page=pages[current],clip=page?.clips?.find(clip=>clip.id===next.id);
      if(page?.id!==pageId||!clip||deliveryBusy()){placeClips();return;}
      Object.assign(clip,{x:next.x,y:next.y,width:next.width});
      placeClips();renderClipControls();commit();
    },
  });
  const pageList=by('labPageList');
  pageSort=sortable(pageList,{
    selector:'[data-page-index]',key:row=>row.dataset.pageId,
    group:row=>row.closest('[data-section-id]')?.dataset.sectionId,disabled:deliveryBusy,
    move(from,to,after){
      commit();
      const selected=pages[current].id;
      const index=pages.findIndex(page=>page.id===from),target=pages.findIndex(page=>page.id===to);
      movePage(pages,index,relativeIndex(index,target,after)-index);
      current=pages.findIndex(page=>page.id===selected);
      enabled=true;
      commit();
    },
  });
  sectionSort=sortable(pageList,{
    selector:'.lab-section-group',key:row=>row.dataset.sectionId,disabled:deliveryBusy,
    async move(from,to,after){
      try{
        commit();
        const currentId=pages[current].id,context=bridge().snapshot();
        const document=moveSectionTo(sequenceDocument(name,pages,sections,documentSignature,imageAssets,story),from,to,after,context.photoCatalog);
        await load(document,{currentIndex:document.pages.findIndex(page=>page.id===currentId)});
        commit();
      }catch(error){notify(error.message,true);return false;}
    },
  });
  motionOrder=installLayerOrder(by('labMotionInstance'),'motions','Ordem dos motions',renderMotions);
  clipOrder=installLayerOrder(by('labClipInstance'),'clips','Ordem dos vídeos',renderClips);
  storyEditor=installStoryEditor({panel,list:pageList,
    getProject:()=>({kind:SEQUENCE_KIND,schemaVersion:1,name,pages,signature:documentSignature,...(imageAssets.length?{imageAssets}:{}),...(story?{story}:{})}),
    getContext:()=>({pageId:pages[current]?.id,...bridge().snapshot()}),beforeEdit:commit,isBusy:deliveryBusy,onError:message=>notify(message,true),confirmAction:confirmSectionAction,
    selectPage:id=>switchPage(pages.findIndex(page=>page.id===id)),
    applyProject:async(project,selectedId=pages[current]?.id)=>{await load(project,{currentIndex:Math.max(0,project.pages.findIndex(page=>page.id===selectedId))});commit();notify('Seções, textos e imagens atualizados. Salve o projeto JSON para guardar suas alterações.');},
    createTemplate:async()=>{if((enabled||pages.length>1)&&!await confirmSectionAction('Criar uma apresentação com abertura, introdução, experiência, cinco atos, detalhes e encerramento? O projeto atual terá uma cópia de recuperação.','CRIAR APRESENTAÇÃO'))return;if(!backupBeforeReset())return;const snapshot=bridge().snapshot(),signature={preset:'navigation',scale:100,slots:{tl:{kind:'brand',symbol:'M.svg',text:''},tr:{kind:'symbol',symbol:'M.svg',text:''},bl:{kind:'symbol',symbol:'vaso_03.svg',text:''},br:{kind:'text',symbol:'M.svg',text:String(new Date().getFullYear())}}};await load(createStoryTemplate({...snapshot,signature}));setWorkspaceView('pages');commit();notify('Apresentação criada. Edite cada seção e adicione as fotos na ordem de entrada.');},
    openPreset:openStoryPreset
  });
  initSections();
  initDelivery();
  const initialView=new URLSearchParams(location.search).get('workspace');
  setWorkspaceView(['pages','edit','motion'].includes(initialView)?initialView:'edit');
  for(const button of document.querySelectorAll('button[data-workspace-view]'))button.addEventListener('click',()=>setWorkspaceView(button.dataset.workspaceView));
  by('labEditCurrentPage').addEventListener('click',()=>{setWorkspaceView('edit');by('laboratorio').querySelector('button[data-mobile-module=superficie]').click();});
  renderPages();applySectionVisual();renderMotions();renderBackgroundVideo();
  window.addEventListener('labmattar:background-source-change',()=>{
    if(busy||switching||!pages[current]?.backgroundVideo)return;
    pages[current].backgroundVideo=null;renderBackgroundVideo();commit();
    notify('Fundo alterado. O vídeo anterior foi retirado somente desta página.');
  });
  by('labBackgroundVideoRemove')?.addEventListener('click',()=>{
    if(busy||!pages[current]?.backgroundVideo)return;
    pages[current].backgroundVideo=null;renderBackgroundVideo();commit();
    notify('Vídeo de fundo removido. Escolha uma fotografia ou outro vídeo.');
  });
  for(const id of ['labBackgroundFrame','labBackgroundFrameRange']){
    by(id)?.addEventListener('input',event=>{if(event.target.value!==''&&!event.target.validity.badInput)setBackgroundFrame(Number(event.target.value));});
    by(id)?.addEventListener('change',event=>{if(event.target.value!=='')setBackgroundFrame(Number(event.target.value));});
    by(id)?.addEventListener('blur',()=>syncBackgroundVideoControls({force:true}));
  }
  by('labBackgroundFrameCurrent')?.addEventListener('click',()=>setBackgroundFrame(by('labAmbientVideo')?.currentTime));
  by('labBackgroundFramePreview')?.addEventListener('click',()=>{
    if(deliveryBusy())return;backgroundStill=!backgroundStill;syncBackgroundVideoControls();
    if(backgroundStill)showBackgroundFrame();else{backgroundFrameQueue.then(()=>{if(!backgroundStill)for(const video of backgroundPlayers())video.play().catch(()=>{});});}
  });
  window.addEventListener('labmattar:composition-change',event=>{
    const focus=by('labFocusVideo');
    if(focus)focus.style.objectPosition=by('labFocusX').value+'% '+by('labFocusY').value+'%';
    if(!switching&&!busy&&event.detail?.persist!==false){try{commit();}catch(error){notify(error.message,true);}}
  });
  by('labPageSelect').addEventListener('change',event=>switchPage(Number(event.target.value)).catch(error=>notify(error.message,true)));
  by('labSequenceName').addEventListener('change',event=>{name=event.target.value.slice(0,120);enabled=true;commit();});
  by('labPageName').addEventListener('change',event=>{pages[current].name=event.target.value.slice(0,120);enabled=true;commit();});
  by('labPageAdd').addEventListener('click',async()=>{
    if(pages.length>=MAX_SEQUENCE_PAGES){notify(`Esta sequência já tem ${MAX_SEQUENCE_PAGES} páginas.`,true);return;}
    commit();const snapshot=bridge().snapshot(),state=copy(snapshot.state);state.title='NOVA\nPÁGINA';state.titleFonts=[];state.mCaption='';state.body='';state.bodyMode='oculto';delete state.bodyFields;delete state.readingDetail;
    const page=createPage({id:uid('page'),name:'Página '+(pages.length+1),state,photoCatalog:snapshot.photoCatalog,maxEdge:Number(by('labExportSize').value)});
    if(sections){page.sectionId=pages[current].sectionId;if(currentSection().background.video)page.backgroundVideo=copy(currentSection().background.video);}pages.splice(current+1,0,page);enabled=true;await switchPage(current+1);
  });
  by('labPageDuplicate').addEventListener('click',async()=>{
    if(pages.length>=MAX_SEQUENCE_PAGES){notify(`Esta sequência já tem ${MAX_SEQUENCE_PAGES} páginas.`,true);return;}
    commit();const duplicate=copy(pages[current]);duplicate.id=uid('page');duplicate.name=(duplicate.name+' / cópia').slice(0,120);
    duplicate.motions.forEach(motion=>{motion.id=uid('motion');});
     (duplicate.clips||[]).forEach(clip=>{clip.id=uid('clip');});pages.splice(current+1,0,duplicate);enabled=true;await switchPage(current+1);
  });
  for(const [id,delta] of [['labPageEarlier',-1],['labPageLater',1]])by(id).addEventListener('click',()=>{if(sections&&pages[current+delta]?.sectionId!==pages[current].sectionId)return;commit();current=movePage(pages,current,delta);enabled=true;renderPages();commit();});
  by('labPageDelete').addEventListener('click',async()=>{
    if(pages.length<2||!confirm('Excluir esta página da sequência?'))return;
    const index=current;pages.splice(index,1);current=Math.min(index,pages.length-1);switching=true;
    try{const photoCatalog=privatePhotoCatalog(pages[current].composition,bridge().snapshot().photoCatalog);registerPhotos(photoCatalog);bridge().restore(verifyRoundTrip(pages[current].composition,photoCatalog));await settled();}
    finally{switching=false;enabled=true;renderMotions();renderBackgroundVideo();commit();}
  });
  const openPageClip=mesaGalleryEditor?installPageClipOptions():null;
  by('labClipOpen').addEventListener('click',event=>window.LabAcervo?.openPublic?.({kind:event.currentTarget.dataset.acervoKind}));
  window.addEventListener('labmattar:acervo-video-select',event=>{
    if(!pages.length||busy||switching)return;
    try{
      if(event.detail.destinationPageId&&event.detail.destinationPageId!==pages[current].id)
        throw Error('O vídeo foi enviado ao acervo. Volte à página de destino para inseri-lo.');
      if(event.detail.clipPageId&&openPageClip){
        if(event.detail.clipPageId!==pages[current].id)throw Error('A página mudou. Escolha o vídeo novamente.');
        if((pages[current].clips?.length||0)>=8)throw Error('Use até oito vídeos por página.');
        openPageClip(createClip(event.detail,uid('clip')));
        return;
      }
      const backgroundVideo=createBackgroundVideo(event.detail,uid('background'));
      commit();pages[current].backgroundVideo=backgroundVideo;
      const state=bridge().snapshot().state;
      bridge().restore({...state,background:'photo',
        mContent:state.mContent==='solid'?'photo':state.mContent});
      enabled=true;renderBackgroundVideo();commit();
      setWorkspaceView('edit');
      (document.querySelector('button[data-mesa-video]')||document.querySelector('button[data-mobile-module="fundo"]'))?.click();
      notify(backgroundVideo.name+' aplicado como vídeo de fundo.');
    }catch(error){notify(error.message,true);}
  });
  by('labClipInstance').addEventListener('change',event=>{selectedClip=event.target.value;renderClipControls();});
  for(const [input,field] of [['labClipX','x'],['labClipY','y'],['labClipWidth','width'],['labClipFrame','frameSeconds']]){
    by(input).addEventListener('input',event=>{
      const clip=(pages[current]?.clips||[]).find(item=>item.id===selectedClip);
      if(!clip||busy)return;
      const n=Number(event.target.value);if(!Number.isFinite(n))return;
      clip[field]=Math.max(field==='width'?5:0,Math.min(field==='frameSeconds'?3600:100,n));
      placeClips();commit();
    });
  }
  by('labClipRemove').addEventListener('click',()=>{
    if(busy)return;
    pages[current].clips=(pages[current].clips||[]).filter(clip=>clip.id!==selectedClip);
    selectedClip='';enabled=true;renderClips();commit();
    notify('Vídeo removido da página. O original permanece no acervo.');
  });
  by('labClipPlay').addEventListener('click',()=>{
    const clip=pages[current]?.clips?.find(item=>item.id===selectedClip);
    if(clip?.playback){
      const video=selectedClipVideo();
      if(!video||deliveryBusy())return;
      if(video.paused)video.play().catch(()=>{});
      else video.pause();
      syncClipPlay(clip);
      return;
    }
    clipsPlaying=!clipsPlaying;
    for(const video of by('labPageVideos').querySelectorAll('video')){
      if(clipsPlaying)video.play().catch(()=>{});
      else video.pause();
    }
    renderClipControls();
  });
  by('labMotionOpen').addEventListener('click',openLibrary);by('labMotionClose').addEventListener('click',closeLibrary);
  by('labMotionLibrary').addEventListener('cancel',event=>{event.preventDefault();closeLibrary();});
  by('labMotionInstance').addEventListener('change',event=>{selectedMotion=event.target.value;renderMotionControls();});
  for(const [id,field] of [['labMotionX','x'],['labMotionY','y'],['labMotionWidth','width'],['labMotionFrame','frameSeconds']])by(id).addEventListener('input',event=>{
    if(!catalog)return;
    const motion=pages[current].motions.find(motion=>motion.id===selectedMotion);if(!motion)return;
    const raw=Number(event.target.value);if(!Number.isFinite(raw))return;
    const asset=catalog.find(asset=>asset.id===motion.assetId);
    const value=Math.max(field==='width'?5:0,Math.min(field==='frameSeconds'?asset.duration:100,raw));
    motion[field]=value;if(field==='frameSeconds')still=true;placeMotions();
    if(field==='frameSeconds')renderMotions();commit();
  });
  by('labMotionRemove').addEventListener('click',()=>{pages[current].motions=pages[current].motions.filter(motion=>motion.id!==selectedMotion);renderMotions();commit();});
  by('labMotionPreview').addEventListener('click',()=>{still=!still;renderMotions();});
  by('labExportMp4').addEventListener('click',()=>exportSequence('mp4'));
  by('labExportPdf').addEventListener('click',()=>exportSequence('pdf'));
  by('labExportHtml').addEventListener('click',()=>exportSequence('html'));
  by('labPresentation').addEventListener('click',()=>exportSequence('preview'));
  new MutationObserver(()=>requestAnimationFrame(placeMotions)).observe(board,{attributes:true,attributeFilter:['data-format']});
  window.addEventListener('resize',()=>requestAnimationFrame(placeMotions),{passive:true});
  panel.dataset.ready='true';
  resetAvailability();
  loadMotionCatalog();
  const modelId=new URLSearchParams(location.search).get('modelo');
  if(modelId)openStoryPreset(modelId).catch(error=>notify(error.message,true)).finally(()=>{const url=new URL(location.href);url.searchParams.delete('modelo');history.replaceState(null,'',url);});
}
