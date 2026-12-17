import {assetURL,libraryVideoURL,mesaPhotoKey} from './mesa-editor/acervo-reference.mjs';
import {pickMesaMedia} from './mesa-editor/acervo.mjs';
import {createClip,createPage,sectionState} from './lab-sequence.mjs';
import {findModel} from './mesa-editor/modelos-data.mjs';
import {createModelProject} from './mesa-editor/modelos-projeto.mjs';
import {checkProjectBytes} from './lab-project-lifecycle.mjs';
import {STORY_PRESETS,loadStoryPreset} from './lab-story-presets.mjs';
import {storyTopic} from './lab-story-model.mjs';
import {addStoryTopic,insertStoryPage,removeStoryPhoto,createStoryTemplate,setStoryImageScroll} from './lab-story-project.mjs';
import {pageRows,pageFingerprint,fullCatalog,changeContent,duplicatePage,moveSelected,movePageTo,moveSectionTo} from './lab-desk-model.mjs';
import {gripMarkup,sortable} from './mesa-unificada/mesa-sort.mjs';
import {createPortfolioDraft} from './mesa-editor/portfolio-creation.mjs';
import {installMesaReviews} from './mesa-unificada/mesa-reviews.mjs';
import {libraryGet,libraryList,libraryRecovery,librarySave,requireMesaWorkspace} from './lab-project-library.mjs';
import {installMesaCompor} from './mesa-unificada/mesa-compor.mjs?v=imagem-simples';
import {resizePane} from './mesa-unificada/mesa-pane-resize.mjs';
import {createThumbnailEngine,waitForPageEngine} from './mesa-unificada/mesa-thumbnail.mjs';
import {localVideoSources,uploadLocalVideos,linkLocalVideos} from './lab-local-video-links.mjs';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inMesa=new URLSearchParams(location.search).get('mesa')==='1'&&window.parent!==window;
const frame=$('engine'),hadDraft=Boolean(localStorage.getItem('labmattar-pages-v1'));
let api,host,documentValue,rows=[],selectedId='',currentKey='',records=[],view='all',filter='',panel='content',mode='desk',loading=true,inputTimer,saveTimer,readTimer,pendingText=false,fieldKey='',history=[],queue=Promise.resolve(),thumbTimer,previewBusy=false,previewURL='';
let outlineKey='';
const outlineDrawer=matchMedia('(max-width:1120px)');
let thumbEngine,thumbDocumentKey='',thumbBusy=false;
let mesaCompor;
let pageSort, sectionSort;
let draftSource;
let teamAccount,starterDocument;
let savedDraft,saving=false;
let future=[],historyHead,historyInput,historyReplay=false,historyGroup=null,documentSerialized='';
const historyLimit=8;
const activeDraftKey=()=>teamAccount?'labmattar-desk-active-'+teamAccount.space:'labmattar-desk-active-v1';
const pagePreferenceKey=id=>'labmattar-montar-page:'+teamAccount.space+':'+teamAccount.id+':'+id;

function rememberPage(){
  if(!teamAccount||!currentKey.startsWith('project-')||!selectedId)return;
  try{sessionStorage.setItem(pagePreferenceKey(currentKey),selectedId);}catch{/* A edição segue sem a preferência de navegação. */}
}

function savedPageIndex(record){
  let pageId=record.currentPageId;
  if(teamAccount&&record.id){
    try{pageId=sessionStorage.getItem(pagePreferenceKey(record.id))||pageId;}catch{/* Usa a página inicial. */}
  }
  return Math.max(0,record.document.pages.findIndex(page=>page.id===pageId));
}
const placeholder='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="%23eeefeb"/><text x="320" y="184" text-anchor="middle" fill="%23767873" font-family="Arial,sans-serif" font-size="18">Preparando prévia…</text></svg>'.replaceAll('%23','#'));
const thumbs=new Map(),knownThumbs=new Map(),formatName={horizontal:'Horizontal / 16:9',vertical:'Vertical / 9:16',quadrado:'Quadrado / 1:1',editorial:'Editorial',a4:'A4 / 210 × 297 mm'};
const row=()=>rows.find(p=>p.id===selectedId)||rows[0];
const context=()=>host.LabProductionBridge.snapshot();
function toast(text,error=false){$('toast').textContent=text;$('toast').dataset.error=String(error);$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',6500);}
function native(task){const promise=queue.then(async()=>{for(let n=0;api.isBusy();n++){if(n>600)throw Error('A operação atual ainda está em andamento.');await new Promise(r=>setTimeout(r,50));}return task();});queue=promise.catch(()=>{});return promise;}
function run(task){return Promise.resolve().then(task).catch(error=>{toast(error.message,true);$('saveState').textContent='Revise a mensagem para continuar.';});}
function read(){
  if(api.isBusy())return false;
  const snapshot=api.snapshot();
  if(inMesa){
    documentSerialized=JSON.stringify(snapshot.document);
    const group=historyInput?.group??null;
    if(!loading&&!historyReplay&&historyHead?.key===currentKey&&historyHead.serialized!==documentSerialized){
      if(!group||group!==historyGroup)pushHistory(history,historyHead);
      historyGroup=group;
      future=[];
    }
    historyHead={key:currentKey,document:snapshot.document,id:snapshot.currentPageId,serialized:documentSerialized};
  }
  documentValue=snapshot.document;rows=pageRows(documentValue);selectedId=snapshot.currentPageId||rows[0]?.id;
  return true;
}
function pushHistory(stack,entry){
  stack.push({document:entry.document,id:entry.id});
  if(stack.length>historyLimit)stack.shift();
}
function resetHistory(){history=[];future=[];historyHead=null;historyInput=null;historyGroup=null;}
function syncHistoryButtons(){
  $('undo').disabled=!history.length;
  if($('redo'))$('redo').disabled=!future.length;
}
function onCompositorCommit(){
  if(inMesa&&!loading&&!historyReplay&&!historyInput)read();
  scheduleRead();
}
async function replayHistory(direction){
  await flushText();
  await native(async()=>{
    read();
    const from=direction==='undo'?history:future,to=direction==='undo'?future:history;
    const target=from.at(-1);
    if(!target)return;
    const before={document:documentValue,id:selectedId};
    historyReplay=true;
    try{
      await api.load(target.document,{currentIndex:Math.max(0,target.document.pages.findIndex(page=>page.id===target.id))});
      api.persist();read();
      from.pop();pushHistory(to,before);
    }finally{historyReplay=false;historyInput=null;historyGroup=null;}
    fieldKey='';render();await saveCurrent();
  });
}
function bindHistoryShortcuts(doc){
  function finishInput(){
    if(!historyInput)return;
    if(!loading&&!historyReplay)read();
    historyInput=null;
  }
  let pointerInput=null;
  doc.addEventListener('pointerdown',event=>{
    finishInput();
    pointerInput=event.target.matches?.('input[type=range]')?event.target:null;
  },true);
  for(const event of ['pointerup','pointercancel'])doc.addEventListener(event,()=>{pointerInput=null;},true);
  doc.addEventListener('input',event=>{
    const target=event.target.closest?.('[data-lab-inline],textarea,input[type=text],input[type=number],input[type=range]');
    if(!target||target.closest('dialog'))return;
    const time=performance.now(),previous=historyInput;
    const merging=previous?.target===target&&(pointerInput===target||time-previous.time<650);
    if(previous&&!merging)finishInput();
    historyInput={target,time,group:merging?previous.group:Symbol()};
  },true);
  doc.addEventListener('change',event=>{
    if(historyInput?.target===event.target&&event.target.matches('input[type=range]'))finishInput();
  },true);
  doc.addEventListener('click',event=>{
    if(event.target.closest?.('button,summary'))finishInput();
  },true);
  doc.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.altKey||!(event.ctrlKey||event.metaKey)||doc.querySelector('dialog[open]')||
      event.target.closest?.('[role=dialog],input[type=search]'))return;
    const key=event.key.toLowerCase();
    if(key!=='z'&&key!=='y')return;
    event.preventDefault();
    if(!event.repeat)run(()=>replayHistory(key==='y'||event.shiftKey?'redo':'undo'));
  });
}
function scheduleRead(){clearTimeout(readTimer);readTimer=setTimeout(()=>{if(loading)return;if(!read()){scheduleRead();return;}render();scheduleSave();},120);}
function rememberSaved(document,currentPageId,shared=false){
  savedDraft={document,currentPageId,shared,serialized:JSON.stringify(document)};
  if(currentKey)localStorage.setItem(activeDraftKey(),currentKey);
}
function hasUnsavedChanges(){
  return Boolean(inMesa&&savedDraft&&(pendingText||documentSerialized!==savedDraft.serialized));
}
function syncSaveState(){
  const dirty=hasUnsavedChanges();
  const savedLocally=records.some(record=>record.id===currentKey);
  $('saveState').textContent=saving?'Salvando alterações…':dirty?'Alterações pendentes':
    savedDraft?.shared?(teamAccount?.guest?'Salvo online':'Salvo no espaço compartilhado'):
    savedLocally?'Rascunho salvo neste navegador':'Sem alterações pendentes';
  const save=$('montar-save-changes');
  if(save)save.disabled=saving||!dirty;
}
async function saveCurrent({commit=false}={}){
  if(!documentValue||pendingText)return;
  if(inMesa&&!commit){syncSaveState();return;}
  if(!currentKey||inMesa&&currentKey.startsWith('reference:')){
    if(!teamAccount||JSON.stringify(documentValue)===starterDocument)return;
    currentKey='project-'+crypto.randomUUID();
  }
  const source=draftSource||records.find(item=>item.id===currentKey)?.source;
  const record={id:currentKey,name:documentValue.name,document:documentValue,currentPageId:selectedId,updatedAt:Date.now(),...(source?{source}:{})};
  const saved=await librarySave(record,{local:!inMesa});
  records=records.filter(p=>p.id!==record.id);records.push({...record,...saved});
  if(record.id!==currentKey)return;
  if(inMesa){
    rememberSaved(record.document,record.currentPageId,saved.shared);
    rememberPage();
    syncSaveState();
  }else{
    localStorage.setItem(activeDraftKey(),record.id);
    $('saveState').textContent='Rascunho salvo neste navegador';
    renderProjects();
  }
}
function scheduleSave(){
  if(inMesa){syncSaveState();return;}
  clearTimeout(saveTimer);$('saveState').textContent='Salvando rascunho…';saveTimer=setTimeout(()=>run(saveCurrent),400);
}
async function prepareLeave(){
  await flushText();
  await native(read);
  return hasUnsavedChanges();
}
async function saveChanges(){
  await flushText();
  await native(async()=>{
    read();
    if(!hasUnsavedChanges())return;
    saving=true;syncSaveState();
    try{await saveCurrent({commit:true});}
    finally{saving=false;syncSaveState();}
  });
}
async function discardChanges(){
  await native(async()=>{
    await api.load(savedDraft.document,{currentIndex:Math.max(0,savedDraft.document.pages.findIndex(page=>page.id===savedDraft.currentPageId))});
    api.persist();resetHistory();pendingText=false;fieldKey='';read();render();syncSaveState();
  });
}
function renderProjects(){const search=$('search').value.toLocaleLowerCase('pt-BR'),working=records.filter(p=>!p.id.startsWith('reference:'));let html=working.length?'<p class="list-label">'+(inMesa?'RASCUNHOS':'MEUS PROJETOS')+'</p>':'';for(const item of working)if(item.name.toLocaleLowerCase('pt-BR').includes(search))html+=projectButton(item.id,item.name,item.count??item.document.pages.length,item.document?.story?.topics.length||item.document?.sections?.length||0);html+='<p class="list-label">'+(inMesa?'REFERÊNCIAS':'PROJETOS DE REFERÊNCIA')+'</p>';for(const ref of STORY_PRESETS){const saved=records.find(p=>p.id==='reference:'+ref.id),name=saved?.name||ref.name;if(name.toLocaleLowerCase('pt-BR').includes(search))html+=projectButton('reference:'+ref.id,name,saved?.document.pages.length||({aleteia:32,poiesis:27,'cada-corpo-abre-um-mundo':27})[ref.id],saved?.document.story?.topics.length||10,ref.id);} $('projects').innerHTML=html;}
function projectButton(id,name,count,sections,slug){const item=records.find(x=>x.id===id),first=item?.document?.pages[0],preview=first?thumbs.get(first.id+':'+pageFingerprint(first)):'',src=preview|| (slug?'/presentation-models/covers/'+slug+'.webp':'/identidade/M.svg');return '<button class="project" data-project="'+esc(id)+'" aria-pressed="'+(id===currentKey)+'"><img src="'+esc(src)+'" alt=""><span><strong>'+esc(name)+'</strong><small>'+count+' páginas'+(sections?' · '+sections+' seções':'')+'</small></span></button>';}
function thumbnail(item){return thumbs.get(pageKey(item))||knownThumbs.get(item.id)||placeholder;}
function card(item){const known=thumbs.has(item.id+':'+item.fingerprint),label=documentValue.pages[item.index].composition.pages[0].text.title.value||item.caption||('Imagem '+String(rows.filter(p=>p.topicId===item.topicId).indexOf(item)+1).padStart(2,'0'));return '<button class="page-card '+(!known?'updating':'')+'" data-page="'+esc(item.id)+'" aria-pressed="'+(item.id===selectedId)+'">'+gripMarkup+'<img src="'+esc(thumbnail(item))+'" alt="'+esc(item.name)+'" loading="lazy"><div class="page-meta"><small>'+String(item.index+1).padStart(2,'0')+' / '+esc(item.section)+'</small><span>'+esc(label.replace(/\s+/g,' '))+'</span></div></button>';}
function renderMesaOutline(){
  const gallery=$('gallery'),hasStory=Boolean(documentValue.story);
  const titles=rows.map(item=>documentValue.pages[item.index].composition.pages[0].text.title.value||item.name);
  const key=JSON.stringify([selectedId,rows.map((item,i)=>[item.id,item.topicId,item.section,item.isPhoto,item.fingerprint,titles[i]])]);
  if(key===outlineKey)return;
  outlineKey=key;
  const focused=gallery.contains(document.activeElement)?document.activeElement.closest('[data-page]')?.dataset.page:null;
  const button=(page,index)=>{
    const label=titles[index].replace(/\s+/g,' ').trim()||page.name;
    const number=String(index+1).padStart(2,'0');
    return '<button type="button" class="page-card" data-page="'+esc(page.id)+'" aria-pressed="'+(page.id===selectedId)+'" title="'+esc(label)+'">'+gripMarkup+'<span class="montar-page-number">'+number+'</span><span class="montar-page-image"><img src="'+esc(thumbnail(page))+'" alt="" loading="lazy"></span><span class="montar-page-label">'+esc(label)+'</span></button>';
  };
  if(hasStory||documentValue.sections){
    const groups=Map.groupBy(rows,page=>page.topicId);
    gallery.innerHTML=[...groups].map(([id,pages])=>
      '<section class="montar-outline-group" data-outline-section="'+esc(id)+'"><button class="montar-page-group" type="button" data-open-section="'+esc(pages[0].id)+'">'+gripMarkup+esc(pages[0].section)+'</button>'+
      pages.map(page=>button(page,page.index)).join('')+'</section>').join('');
  }else gallery.innerHTML=rows.map(button).join('');
  pageSort?.refresh();
  sectionSort?.refresh();
  if(focused)gallery.querySelector('[data-page="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
  $('newPage').disabled=rows.length>=100;
  queueThumbnails();
}
function renderGallery(){
  if(!documentValue)return;
  $('projectTitle').textContent=documentValue.name;
  const sectionCount=documentValue.story?.topics.length||documentValue.sections?.length;
  $('projectCount').textContent=rows.length+(rows.length===1?' página':' páginas')+(sectionCount?' · '+sectionCount+(sectionCount===1?' seção':' seções'):'');
  if(inMesa){
    const source=$('montar-source'), origin=draftSource||records.find(item=>item.id===currentKey)?.source;
    if(source){
      source.hidden=!origin;
      if(origin){
        source.textContent='Obra · '+origin.title+' ↗';
        source.href='/mesa-unificada#portfolio/'+encodeURIComponent(origin.projectId);
      }
    }
    renderMesaOutline();
    return;
  }
  const gallery=$('gallery'),visible=rows.filter(p=>!filter||p.topicId===filter);
  const positions=new Map([...gallery.querySelectorAll('[data-page-strip]')].map(el=>[el.dataset.pageStrip,el.scrollLeft]));
  if(view==='all')gallery.innerHTML='<div class="page-grid" data-page-strip="'+esc(currentKey+':'+filter)+'">'+visible.map(card).join('')+'</div>';
  else{
    const groups=[...new Set(visible.map(p=>p.topicId))];
    gallery.innerHTML=groups.map(id=>{
      const group=visible.filter(p=>p.topicId===id);
      return '<section class="section-group"><h2 class="section-title">'+esc(group[0].section)+'<small>'+group.length+' páginas</small></h2><div class="page-grid" data-page-strip="'+esc(currentKey+':'+id)+'">'+group.map(card).join('')+'</div></section>';
    }).join('');
  }
  for(const element of gallery.querySelectorAll('[data-page-strip]'))element.scrollLeft=positions.get(element.dataset.pageStrip)||0;
  pageSort?.refresh();
  syncHistoryButtons();clearTimeout(thumbTimer);thumbTimer=setTimeout(renderThumb,350);
}
function refreshFilter(){const value=filter,groups=[...new Map(rows.map(p=>[p.topicId,p.section])).entries()];$('sectionFilter').innerHTML='<option value="">Todas as seções</option>'+groups.filter(([id])=>id).map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('');if(!groups.some(([id])=>id===value))filter='';$('sectionFilter').value=filter;}
const pageKey=item=>item.id+':'+item.fingerprint;
function renderMesaControls(item){
  const counter=$('montar-stage-page'), position='Página '+String(item.index+1).padStart(2,'0')+' / '+String(rows.length).padStart(2,'0');
  if(counter.textContent!==position)counter.textContent=position;
  for(const [id,atEnd,alternative] of [
    ['montar-prev-page',item.index===0,'montar-next-page'],
    ['montar-next-page',item.index===rows.length-1,'montar-prev-page']
  ]){
    const control=$(id), hadFocus=document.activeElement===control;
    control.disabled=atEnd;
    if(atEnd&&hadFocus)$(alternative).focus();
  }
  const topic=documentValue.story?.topics.find(topic=>topic.id===item.topicId);
  const siblings=topic?topic.photoPageIds:rows.filter(page=>page.topicId===item.topicId).map(page=>page.id);
  const index=siblings.indexOf(item.id);
  $('back').disabled=index<=0;
  $('forward').disabled=index<0||index===siblings.length-1;
  $('duplicate').disabled=index<0||rows.length>=100;
  $('remove').disabled=index<0||siblings.length<=1;
  syncHistoryButtons();
  $('newSection').hidden=!topic;
  $('newSection').disabled=rows.length>=100;
  if($('edit-story-section'))$('edit-story-section').hidden=!topic;
}
function renderInspector(){const item=row();if(!item)return;if(inMesa){renderMesaControls(item);return;}$('pageTitle').textContent='Página '+String(item.index+1).padStart(2,'0');$('pageSection').textContent=item.section+' · '+(formatName[item.format]||item.format);$('selectedImage').src=thumbnail(item);
const key=item.id+':'+panel;if(fieldKey!==key){fieldKey=key;if(panel==='content')$('inspectorFields').innerHTML='<label for="deskTitle">Título'+(documentValue.story?' da seção':'')+'<textarea id="deskTitle" rows="2" maxlength="120"></textarea></label><label for="deskBody">Texto'+(documentValue.story?' da seção':' da página')+'<textarea id="deskBody" rows="7" maxlength="24000"></textarea></label>'+(documentValue.story&&item.isPhoto?'<label for="deskCaption">Legenda desta imagem<textarea id="deskCaption" rows="2" maxlength="380"></textarea></label>':'');if(panel==='layout')$('inspectorFields').innerHTML='<div class="property"><span>Formato</span><span>'+esc(formatName[item.format])+'</span></div><div class="property"><span>Fundo</span><span>'+esc(item.background==='photo'?'Fotografia / vídeo':'Cor')+'</span></div><div class="property"><span>M</span><span>'+esc(item.m==='off'?'Sem M':item.m==='photo'?'Imagem no M':'M sólido')+'</span></div><button class="configure-action" data-config="edit">Configurar composição</button>';if(panel==='motion')$('inspectorFields').innerHTML='<div class="property"><span>Motions da página</span><span>'+item.motions+'</span></div><button class="configure-action" data-config="motion">Configurar motion</button>';}
if(panel==='content'&&!pendingText){for(const [id,value]of [['deskTitle',item.title],['deskBody',item.body],['deskCaption',item.caption]])if($(id)&&document.activeElement!==$(id))$(id).value=value;}
$('back').disabled=item.index===0;$('forward').disabled=item.index===rows.length-1;$('duplicate').disabled=documentValue.story&&!item.isPhoto;$('remove').disabled=rows.length===1;}
function render(){if(!documentValue)return;$('presentationSettings').hidden=!documentValue.story;$('imageScroll').value=documentValue.story?.imageScroll||'horizontal';if(!inMesa){renderProjects();refreshFilter();}renderGallery();renderInspector();}
function showThumbnails(){
  return inMesa&&mode==='configure'&&$('montar-outline').dataset.view!=='list'&&$('montar-outline').getClientRects().length>0;
}
function queueThumbnails(){
  clearTimeout(thumbTimer);
  if(!inMesa||showThumbnails())thumbTimer=setTimeout(renderThumb,320);
}
function canRenderPreview(){return (mode==='desk'||showThumbnails())&&!loading&&!pendingText&&!previewBusy&&!$('presentationPreview').open;}
async function isolatedThumbnail(item) {
  if(!thumbEngine){
    thumbEngine=createThumbnailEngine('montar-thumb-engine').catch(error=>{
      thumbEngine=null;
      throw error;
    });
  }
  const renderer=await thumbEngine;
  const version=JSON.stringify([currentKey,rows.map(pageKey)]);
  if(thumbDocumentKey!==version){
    await renderer.load(documentValue);
    thumbDocumentKey=version;
  }
  if(!rows.some(page=>pageKey(page)===pageKey(item)))return null;
  return renderer.thumbnail(item.id);
}
async function renderThumb(){
  if(thumbBusy)return;
  if(!canRenderPreview()){if(!inMesa||showThumbnails())thumbTimer=setTimeout(renderThumb,650);return;}
  const selected=row();
  const gallery=$('gallery'),bounds=gallery.getBoundingClientRect();
  const visible=[...gallery.querySelectorAll('[data-page]')].filter(el=>{
    const rect=el.getBoundingClientRect();
    return inMesa?rect.bottom>bounds.top&&rect.top<bounds.bottom+180:rect.bottom>72&&rect.top<innerHeight+400;
  }).map(el=>el.dataset.page);
  const candidates=[selected,...visible.map(id=>rows.find(p=>p.id===id))];
  const item=candidates.find(page=>page&&!thumbs.has(pageKey(page)));
  if(!item)return;
  const key=pageKey(item);
  thumbBusy=true;
  function show(data){
    if(!data)return;
    thumbs.set(key,data);
    if(!rows.some(page=>pageKey(page)===key))return;
    for(const image of gallery.querySelectorAll('[data-page="'+CSS.escape(item.id)+'"] img')){
      image.src=data;image.closest('.page-card').classList.remove('updating');
    }
    if(!inMesa&&item.id===selectedId)$('selectedImage').src=data;
  }
  try{
    if(inMesa)show(await isolatedThumbnail(item));
    else await native(async()=>{
      if(!canRenderPreview())return;
      const actual=pageRows(api.snapshot().document).find(page=>page.id===item.id);
      if(!actual||pageKey(actual)!==key)return;
      show(await api.thumbnail(item.id));
    });
  }catch(error){
    if(!canRenderPreview())return;
    thumbs.set(key,knownThumbs.get(item.id)||placeholder);
    if(!inMesa)toast('Prévia: '+error.message,true);
  }finally{thumbBusy=false;queueThumbnails();}
}
async function apply(next,id=selectedId){if(!inMesa)pushHistory(history,{document:documentValue,id:selectedId});await api.load(next,{currentIndex:Math.max(0,next.pages.findIndex(p=>p.id===id))});api.persist();read();render();await saveCurrent();}
async function flushText(){clearTimeout(inputTimer);if(!pendingText||panel!=='content')return;const id=selectedId,value={title:$('deskTitle').value,body:$('deskBody').value,...($('deskCaption')?{caption:$('deskCaption').value}:{})};pendingText=false;try{await native(()=>apply(changeContent(api.snapshot().document,id,value,context().photoCatalog),id));}catch(error){pendingText=true;throw error;}}
async function select(target){
  const restorePageFocus=inMesa&&$('gallery').contains(document.activeElement);
  await flushText();
  const changed=await native(async()=>{
    const id=typeof target==='function'?target():target;
    if(!id)return false;
    if(api.snapshot().currentPageId!==id)await api.selectPage(id);
    read();fieldKey='';render();
    return true;
  });
  if(!changed)return;
  if(inMesa){
    rememberPage();
    const drawerOpen=document.body.hasAttribute('data-montar-outline-open');
    if(drawerOpen){
      setPageOutline(false);
      $('montar-stage-outline').focus();
    }
    else if(restorePageFocus)$('gallery').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    $('gallery').querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest'});
  }else if(innerWidth<=800)document.body.dataset.inspectorOpen='true';
}
function setMode(value){
  mode=inMesa&&value==='desk'?'configure':value;
  document.body.dataset.mode=mode;
  $('returnToPages').hidden=inMesa||value==='desk';
  if(inMesa){
    if(value==='desk'){api.workspace('edit');queueThumbnails();}
  }else $('configurationName').textContent=documentValue.name+' / '+row()?.section+' / Página '+String((row()?.index||0)+1).padStart(2,'0');
}
async function configure(target='edit'){await flushText();await native(async()=>{if(!inMesa)await api.selectPage(selectedId);api.workspace(target);setMode('configure');});}
async function backToPages(){if(api.isBusy()){toast('Aguarde a operação atual terminar.');return;}const dialog=host.document.getElementById('labDeliveryDialog');if(dialog.open)host.document.getElementById('labDeliveryBack').click();setMode('desk');read();fieldKey='';render();await saveCurrent();}
async function openProject(key,{reload=false}={}){
  if(loading||key===currentKey&&!reload)return;
  if(inMesa&&!await window.parent.confirmMontarExit())return;
  try{await flushText();await saveCurrent();}
  catch(error){if(!reload||!error.shared)throw error;}
  loading=true;
  $('saveState').textContent='Abrindo projeto…';
  const old=api.snapshot(),oldKey=currentKey;
  try{
    const reference=STORY_PRESETS.find(item=>'reference:'+item.id===key);
    const saved=inMesa&&!reference?await libraryGet(key,{localFallback:true}):records.find(item=>item.id===key);
    if(!saved&&!reference)throw Error('Rascunho indisponível neste espaço.');
    const next=saved?.document||await loadStoryPreset(reference.id);
    await native(()=>api.load(next,{currentIndex:saved?savedPageIndex(saved):0}));
    if(saved){records=records.filter(item=>item.id!==key);records.push(saved);}
    currentKey=key;draftSource=saved?.source;pendingText=false;resetHistory();filter='';read();fieldKey='';render();
    if(inMesa)rememberSaved(documentValue,selectedId,saved?.shared);
    await saveCurrent();
  }catch(error){
    currentKey=oldKey;
    await api.load(old.document,{currentIndex:old.document.pages.findIndex(page=>page.id===old.currentPageId)});
    throw error;
  }finally{loading=false;scheduleRead();}
}
async function createDraft(build,key='project-'+crypto.randomUUID(),source){
  if(loading || previewBusy)throw Error('Conclua a operação atual antes de criar um projeto.');
  if(inMesa&&!await window.parent.confirmMontarExit())throw Error('Criação cancelada.');
  loading=true;
  try{
    await flushText();
    await native(read);
    await saveCurrent();
    const before=api.snapshot(), oldKey=currentKey;
    const next=await build();
    try{
      await native(()=>api.load(next));
      api.persist();
      currentKey=key;
      draftSource=source;
      resetHistory();filter='';fieldKey='';read();setMode('desk');render();
      setPageInspector(false);
      await saveCurrent({commit:true});
    }catch(error){
      currentKey=oldKey;
      draftSource=undefined;
      await native(()=>api.load(before.document,{currentIndex:before.document.pages.findIndex(page=>page.id===before.currentPageId)}));
      api.persist();read();fieldKey='';render();
      throw error;
    }
  }finally{draftSource=undefined;loading=false;}
}
async function newProject(){
  const name=$('newProjectName').value.trim();
  if(!name)return;
  await createDraft(()=>createStoryTemplate({...context(),name,minimal:true}));
  $('newProjectDialog').close();
}
function draftSignature(){
  return {preset:'custom',scale:100,slots:{
      tl:{kind:'text',symbol:'M.svg',text:'LABMATTAR'},
      tr:{kind:'none',symbol:'M.svg',text:''},bl:{kind:'none',symbol:'M.svg',text:''},br:{kind:'none',symbol:'M.svg',text:''},
  }};
}
function newModel(model,name,options){
  return createDraft(()=>createModelProject(model,name,context(),options));
}
function downloadProject(project){
  const url=URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=(project.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').toLowerCase()||'apresentacao')+'.labmattar.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('Projeto editável salvo em JSON.');
}
async function exportProject(){try{await flushText();}catch(error){if(!error.shared)throw error;}downloadProject(api.snapshot().document);}
async function present(){
 if(loading)return;
 const dialog=$('presentationPreview');
 if(!dialog.open)dialog.showModal();
 if(previewBusy)return;
 previewBusy=true;dialog.dataset.state='loading';
 $('presentationTitle').textContent=documentValue.name;
 $('presentationFrame').hidden=false;$('presentationStatus').hidden=false;
 $('presentationStatus').textContent='Preparando apresentação…';
 try{
  await flushText();
  const blob=await native(()=>api.export('preview',{returnPreview:true,review:inMesa}));
  if(!blob?.size||blob.type!=='text/html;charset=utf-8')throw Error(host.document.getElementById('labExportStatus').textContent||'Não foi possível preparar a apresentação.');
  if(!dialog.open)return;
  if(previewURL)URL.revokeObjectURL(previewURL);
  previewURL=URL.createObjectURL(blob);
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{cleanup();reject(Error('A apresentação não terminou de abrir.'));},30000);const cleanup=()=>{clearTimeout(timeout);$('presentationFrame').removeEventListener('load',loaded);};const loaded=()=>{cleanup();resolve();};$('presentationFrame').addEventListener('load',loaded,{once:true});$('presentationFrame').src=previewURL;});
  if(!dialog.open)return;
  $('presentationStatus').hidden=true;$('presentationFrame').hidden=false;dialog.dataset.state='ready';
 }catch(error){dialog.dataset.state='error';$('presentationStatus').textContent='Não foi possível abrir a apresentação. '+error.message;throw error;}
 finally{previewBusy=false;}
}
function closePresentation(){
 $('presentationFrame').src='about:blank';$('presentationFrame').hidden=true;
 if(previewURL){URL.revokeObjectURL(previewURL);previewURL='';}
 if(!inMesa){clearTimeout(thumbTimer);thumbTimer=setTimeout(renderThumb,180);}
}
function attachEvents(){
$('imageScroll').onchange=()=>{const value=$('imageScroll').value;run(async()=>{try{await flushText();await native(()=>apply(setStoryImageScroll(api.snapshot().document,value,context().photoCatalog)));}catch(error){render();throw error;}});};
$('projects').onclick=e=>{const button=e.target.closest('[data-project]');if(button)run(()=>openProject(button.dataset.project));};$('search').oninput=renderProjects;$('gallery').onclick=e=>{const b=e.target.closest('[data-page],[data-open-section]');if(b)run(()=>select(b.dataset.page||b.dataset.openSection));};if(!inMesa)$('gallery').ondblclick=e=>{const b=e.target.closest('[data-page]');if(b)run(async()=>{await select(b.dataset.page);await configure();});};
pageSort=sortable($('gallery'),{
  selector:'[data-page]',key:element=>element.dataset.page,
  group:element=>rows.find(page=>page.id===element.dataset.page)?.topicId,
  allowed:element=>Boolean(rows.find(page=>page.id===element.dataset.page)?.isPhoto),
  layout:inMesa?'y':'x', disabled:()=>loading||previewBusy||api.isBusy(),
  move:(from,to,after)=>run(async()=>{
    await flushText();
    return native(async()=>{
      const moved=movePageTo(api.snapshot().document,from,to,after,context().photoCatalog);
      await apply(moved.document,moved.id);
      return moved.id;
    });
  }),
});
if(inMesa)sectionSort=sortable($('gallery'),{
  selector:'[data-outline-section]',key:element=>element.dataset.outlineSection,
  allowed:element=>documentValue.story?.topics[0]?.id!==element.dataset.outlineSection,
  disabled:()=>loading||previewBusy||api.isBusy(),
  move:(from,to,after)=>run(async()=>{
    await flushText();
    return native(async()=>apply(moveSectionTo(api.snapshot().document,from,to,after,context().photoCatalog)));
  }),
});
$('sectionFilter').onchange=e=>{filter=e.target.value;renderGallery();};if(!inMesa)$('gallery').parentElement.addEventListener('scroll',()=>{clearTimeout(thumbTimer);thumbTimer=setTimeout(renderThumb,180);});
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{view=b.dataset.view;for(const x of document.querySelectorAll('[data-view]'))x.setAttribute('aria-pressed',String(x===b));renderGallery();};
for(const b of document.querySelectorAll('[data-panel]'))b.onclick=()=>run(async()=>{await flushText();panel=b.dataset.panel;fieldKey='';for(const x of document.querySelectorAll('[data-panel]'))x.setAttribute('aria-pressed',String(x===b));renderInspector();});
$('inspectorFields').oninput=e=>{if(!e.target.matches('textarea'))return;pendingText=true;$('saveState').textContent='Salvando conteúdo…';clearTimeout(inputTimer);inputTimer=setTimeout(()=>run(flushText),450);};$('inspectorFields').onclick=e=>{const b=e.target.closest('[data-config]');if(b)run(()=>configure(b.dataset.config));};
$('configure').onclick=$('largePreview').onclick=$('enlarge').onclick=()=>run(()=>configure());$('returnToPages').onclick=()=>run(backToPages);$('save').onclick=()=>run(exportProject);$('export').onclick=()=>run(async()=>{
  await flushText();
  await native(async()=>{
    if(api.snapshot().currentPageId!==selectedId)await api.selectPage(selectedId);
    setMode('export');
    api.openDelivery();
  });
});
$('present').onclick=()=>run(present);$('closePresentation').onclick=()=>$('presentationPreview').close();$('presentationPreview').addEventListener('close',closePresentation);
for(const [id,delta]of [['back',-1],['forward',1]])$(id).onclick=()=>run(async()=>{await flushText();await native(async()=>{const moved=moveSelected(api.snapshot().document,selectedId,delta,context().photoCatalog);await apply(moved.document,moved.id);});});
$('duplicate').onclick=()=>run(async()=>{await flushText();await native(async()=>{const result=duplicatePage(api.snapshot().document,selectedId,context().photoCatalog);await apply(result.document,result.id);});});
$('undo').onclick=()=>run(()=>replayHistory('undo'));
$('remove').onclick=()=>run(async()=>{if(!confirm('Excluir esta página do projeto? Você pode desfazer pela mesa.'))return;await flushText();await native(async()=>{let next=api.snapshot().document;if(next.story){const topic=next.story.topics.find(t=>t.pageIds.includes(selectedId));next=removeStoryPhoto(next,topic.id,selectedId,context().photoCatalog);}else{next=JSON.parse(JSON.stringify(next));if(next.pages.length<2)return;const page=next.pages.find(p=>p.id===selectedId);if(next.sections&&next.pages.filter(p=>p.sectionId===page.sectionId).length===1)throw Error('Mantenha ao menos uma página na seção.');next.pages=next.pages.filter(p=>p.id!==selectedId);}await apply(next,next.pages[Math.min(row().index,next.pages.length-1)].id);});});
$('newPage').onclick=()=>run(async()=>{
  await flushText();
  if(documentValue.story&&inMesa){
    await native(async()=>{const result=insertStoryPage(api.snapshot().document,selectedId,context().photoCatalog);await apply(result.document,result.id);});
    if(document.body.hasAttribute('data-montar-outline-open'))$('close-outline').click();
  }else if(documentValue.story)await editStorySection();
  else{
    await native(()=>{host.document.getElementById('labPageAdd').click();});
    scheduleRead();
    if(document.body.hasAttribute('data-montar-outline-open'))$('close-outline').click();
  }
});
$('newSection').onclick=()=>run(async()=>{await flushText();if(!documentValue.story){toast('Crie uma apresentação por seções em Nova apresentação.');return;}await native(async()=>{const topic=documentValue.story.topics.find(t=>t.pageIds.includes(selectedId)),next=addStoryTopic(api.snapshot().document,topic.id,'section',context().photoCatalog),created=next.story.topics[next.story.topics.findIndex(t=>t.id===topic.id)+1];await apply(next,created.photoPageIds[0]);});});
$('newProject').onclick=()=>{$('newProjectName').value='';$('newProjectDialog').showModal();$('newProjectName').focus();};$('newProjectForm').onsubmit=e=>{e.preventDefault();run(newProject);};$('cancelNew').onclick=()=>$('newProjectDialog').close();
$('import').onclick=()=>$('projectFile').click();$('projectFile').onchange=()=>run(async()=>{
  const file=$('projectFile').files[0];$('projectFile').value='';
  if(!file||(inMesa&&!await window.parent.confirmMontarExit()))return;
  loading=true;
  try{
    await flushText();await saveCurrent();$('saveState').textContent='Abrindo projeto…';
    checkProjectBytes(file.size);const value=JSON.parse(await file.text());
    await native(()=>value.kind==='labmattar.composition'?api.loadComposition(value):api.load(value));
    currentKey='project-'+crypto.randomUUID();draftSource=undefined;resetHistory();read();fieldKey='';filter='';render();
    await saveCurrent({commit:true});
  }finally{loading=false;scheduleRead();}
});
$('closeInspector').onclick=$('inspectorBackdrop').onclick=()=>{
  setPageInspector(false);
};
window.addEventListener('beforeunload',event=>{
  if(inMesa&&!loading&&api)read();
  if(pendingText||hasUnsavedChanges()){event.preventDefault();event.returnValue='';}
});
}
function setPageInspector(open){
  if(open)document.body.dataset.inspectorOpen='true';
  else delete document.body.dataset.inspectorOpen;
}
function setCompositionInspector(open,options){
  const trigger=$('montar-properties');
  trigger.setAttribute('aria-pressed',String(open));
  mesaCompor.showInspector(open,options);
  if(!open)trigger.focus({preventScroll:true});
}
function setPageOutline(open){
  const drawer=outlineDrawer.matches;
  document.body.toggleAttribute('data-montar-outline-open',drawer&&open);
  if(!drawer)document.body.toggleAttribute('data-montar-outline-collapsed',!open);
  $('montar-stage-outline').setAttribute('aria-expanded',open);
  $('montar-outline-backdrop').hidden=!(drawer&&open);
  frame.inert=drawer&&open;
  queueThumbnails();
}
async function editStorySection(){
  const topic=documentValue.story?.topics.find(item=>item.pageIds.includes(selectedId));
  if(!topic)return;
  await native(()=>{host.LabPages.workspace('pages');setMode('section');host.document.querySelector('[data-story-edit="'+CSS.escape(topic.id)+'"]').click();});
}
async function boot(){
const manifest=fetch('/presentation-models/thumbs/manifest.json').then(r=>r.ok?r.json():null).catch(()=>null);
teamAccount=inMesa?await requireMesaWorkspace():null;
records=await libraryList({local:!inMesa});
frame.src='/compor.html?studio=1&workspace=edit&embedded=mesa'+(inMesa?'&persistence=parent':'')+'#laboratorio';
host=await waitForPageEngine(frame);
api=host.LabPages;
for(const project of (await manifest)?.projects||[])for(const page of project.pages){
  thumbs.set(page.id+':'+page.fingerprint,page.image);
  knownThumbs.set(page.id,page.image);
}
const style=host.document.createElement('style');style.textContent='#labStudioToggle{display:none!important}';host.document.head.append(style);host.document.querySelector('[data-workspace-view=pages]').addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();run(backToPages);},true);
if(inMesa)mesaCompor=installMesaCompor(host,setCompositionInspector);
for(const id of ['labDeliveryDialog','labStoryDialog'])host.document.getElementById(id).addEventListener('close',()=>{if(mode==='export'||mode==='section'){setMode('desk');scheduleRead();}});
host.addEventListener('labmattar:pages-commit',onCompositorCommit);new MutationObserver(()=>{const status=host.document.getElementById('labExportStatus');if(status.textContent)$('operationStatus').textContent=status.textContent;if(previewBusy&&status.textContent)$('presentationStatus').textContent=status.textContent;if(status.dataset.state==='error')toast(status.textContent,true);}).observe(host.document.getElementById('labExportStatus'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-state']});
read();
const previous=records.find(p=>p.id===localStorage.getItem(activeDraftKey()));
const matchesActiveDraft=hadDraft&&previous?.document?.pages.some(saved=>rows.some(page=>page.id===saved.id));
if(teamAccount){
  const initial=previous?.shared?await libraryGet(previous.id):null;
  const project=initial?.document||createModelProject(findModel('abertura'),'Nova apresentação',context(),{blank:true});
  await api.load(project,{currentIndex:initial?savedPageIndex(initial):0});
  currentKey=initial?.id||'';read();
  starterDocument=JSON.stringify(documentValue);
}else if(previous&&(inMesa||!hadDraft)){
  await api.load(previous.document,{currentIndex:previous.document.pages.findIndex(p=>p.id===previous.currentPageId)});
  currentKey=previous.id;read();
}else{
  const preset=STORY_PRESETS.find(p=>rows.some(page=>page.id.startsWith(p.id+'-page-')));
  currentKey=matchesActiveDraft?previous.id:preset?'reference:'+preset.id:'project-'+crypto.randomUUID();
}
const requested=new URLSearchParams(location.search).get('modelo'),requestedKey='reference:'+requested;
if(!teamAccount&&(!inMesa||!previous)&&requested&&STORY_PRESETS.some(p=>p.id===requested)){if(!inMesa&&(hadDraft||previous))await saveCurrent();const saved=records.find(p=>p.id===requestedKey),next=saved?.document||await loadStoryPreset(requested);await api.load(next,{currentIndex:Math.max(0,next.pages.findIndex(p=>p.id===saved?.currentPageId))});currentKey=requestedKey;read();}
if(inMesa){
  const record=records.find(item=>item.id===currentKey);
  draftSource=record?.source;
  rememberSaved(documentValue,selectedId,record?.shared);
}
attachEvents();loading=false;render();await saveCurrent();window.LabDesk={ready:true,flush:flushText,snapshot:()=>({document:documentValue,currentPageId:selectedId,mode,loading}),select:id=>run(()=>select(id)),configure:target=>run(()=>configure(target)),back:()=>run(backToPages),prepareLeave,saveChanges,discardChanges,hasUnsavedChanges:()=>{if(!loading)read();return hasUnsavedChanges();}};document.body.dataset.ready='true';
if(inMesa)connectMesaLibrary();
if(requested&&STORY_PRESETS.some(p=>p.id===requested)){const url=new URL(location.href);url.searchParams.delete('modelo');window.history.replaceState(null,'',url);}
}
function installLocalVideoLinkAction(files,menu){
  const launch=document.createElement('button');
  launch.type='button';launch.id='montar-link-local-videos';launch.textContent='Enviar vídeos locais ao Acervo';launch.hidden=true;
  menu.append(launch);
  files.addEventListener('toggle',()=>{
    if(files.open)launch.hidden=!currentKey.startsWith('project-')||!localVideoSources(documentValue).length;
  });
  const dialog=document.createElement('dialog');
  dialog.id='montar-local-video-links';dialog.setAttribute('aria-labelledby','montar-local-video-title');
  dialog.innerHTML=`<h2 id="montar-local-video-title">Enviar vídeos locais ao Acervo</h2>
    <p role="status" aria-live="polite"></p>
    <ul hidden></ul>
    <div class="main-actions"><button type="button">Fechar</button></div>`;
  document.body.append(dialog);
  const status=dialog.querySelector('p'),failures=dialog.querySelector('ul'),close=dialog.querySelector('button');
  close.onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{if(close.disabled)event.preventDefault();});
  launch.onclick=()=>run(async()=>{
    if(dialog.open||loading||!currentKey.startsWith('project-'))return;
    const draft=currentKey;
    await flushText();
    const sources=await native(()=>{
      if(draft!==currentKey)throw Error('Abra o rascunho novamente para enviar os vídeos.');
      return localVideoSources(api.snapshot().document);
    });
    if(!sources.length){launch.hidden=true;return;}
    failures.replaceChildren();failures.hidden=true;
    status.textContent='Preparando os vídeos deste navegador…';close.disabled=true;
    dialog.showModal();
    try{
      const {uploaded,errors}=await uploadLocalVideos(sources,
        id=>host.LabAcervo.localVideoBlob(id),
        (index,total,name)=>{status.textContent='Enviando '+index+' de '+total+' · '+name;});
      const applied=uploaded.size&&await native(async()=>{
        if(!dialog.isConnected||draft!==currentKey||loading)
          throw Error('Os arquivos foram enviados ao Acervo. Abra o rascunho original para atualizar os vínculos.');
        const snapshot=api.snapshot(),next=linkLocalVideos(snapshot.document,uploaded);
        if(next===snapshot.document)return false;
        await apply(next,snapshot.currentPageId);
        return true;
      });
      for(const {name,message} of errors){
        const item=document.createElement('li');item.textContent=name+' — '+message;failures.append(item);
      }
      failures.hidden=!errors.length;
      status.textContent=applied
        ? (uploaded.size===1?'1 vídeo foi vinculado ao Acervo.':uploaded.size+' vídeos foram vinculados ao Acervo.')+' Feche esta janela e clique em Salvar.'
        : uploaded.size?'Os vídeos enviados já não estão neste rascunho.':'Confira os arquivos listados abaixo.';
    }catch(error){status.textContent=error.message;}
    finally{close.disabled=false;close.focus({preventScroll:true});}
  });
}
function connectMesaLibrary(){
  $('import').textContent='Abrir arquivo';
  $('save').textContent='Baixar projeto editável';
  const source=document.createElement('a');
  source.id='montar-source';
  source.target='_top';
  source.hidden=true;
  const outline=$('montar-outline');
  const makeIcon=name=>{
    const icon=document.createElement('span');
    icon.className='mesa-icon';
    icon.dataset.icon=name;
    icon.setAttribute('aria-hidden','true');
    return icon;
  };
  const toolbar=document.querySelector('.topbar');
  const heading=document.createElement('div');
  heading.className='montar-project-context';
  const back=document.createElement('a');
  back.className='montar-back';
  back.href='/mesa-unificada#montar';
  back.target='_top';
  back.setAttribute('aria-label','Voltar a Criações');
  back.title='Voltar a Criações';
  back.addEventListener('click',event=>{
    if(event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    run(async()=>{if(await window.parent.confirmMontarExit())window.parent.location.hash='montar';});
  });
  const backLabel=document.createElement('span');
  backLabel.textContent='Criações';
  back.append(makeIcon('back'),backLabel);
  const titleBlock=document.createElement('div');
  titleBlock.append($('projectTitle'),source);
  heading.append(back,titleBlock);
  toolbar.querySelector('.brand').replaceWith(heading);
  const actions=toolbar.querySelector('.top-actions');
  frame.after($('montar-page-tools'));
  $('montar-page-tools').hidden=false;
  outline.hidden=false;
  $('newPage').replaceChildren(makeIcon('plus'),'Página');
  $('newPage').setAttribute('aria-label','Adicionar página');
  $('newPage').title='Adicionar página depois da selecionada';
  outline.querySelector('header').insertBefore($('newPage'),$('close-outline'));
  outline.append($('gallery'));
  $('gallery').setAttribute('role','navigation');
  $('gallery').setAttribute('aria-label','Selecionar página');
  $('gallery').addEventListener('scroll',queueThumbnails,{passive:true});
  const outlineModes=[...$('montar-outline-actions').querySelectorAll('[data-outline-view]')];
  function setOutlineMode(value) {
    outline.dataset.view=value;
    for(const choice of outlineModes)choice.setAttribute('aria-pressed',String(choice.dataset.outlineView===value));
    queueThumbnails();
  }
  let viewPreference;
  try{viewPreference=localStorage.getItem('labmattar-outline-mode');}catch{}
  setOutlineMode(viewPreference==='list'?'list':'thumbnails');
  for(const choice of outlineModes)choice.addEventListener('click',()=>{
    const value=choice.dataset.outlineView;
    setOutlineMode(value);
    try{localStorage.setItem('labmattar-outline-mode',value);}catch{}
  });
  resizePane($('montar-outline-resize'),{
    key:'labmattar-outline-width',initial:innerWidth<1150?160:186,min:140,max:()=>342,direction:1,
    apply:width=>document.body.style.setProperty('--montar-rail',width+'px'),
  });
  const fit=$('montar-fit'),properties=$('montar-properties');
  const controls={'montar-zoom-out':'labPreviewZoomOut','montar-fit':'labPreviewFit','montar-zoom-in':'labPreviewZoomIn'};
  for(const [control,native] of Object.entries(controls))$(control).onclick=()=>host.document.getElementById(native).click();
  function syncZoom(){
    for(const [control,native] of Object.entries(controls))$(control).disabled=host.document.getElementById(native).disabled;
    fit.title=host.document.getElementById('labPreviewFit').title;
  }
  new MutationObserver(syncZoom).observe(host.document.getElementById('labArtboard'),{attributes:true,attributeFilter:['data-preview-zoom']});
  syncZoom();
  properties.onclick=()=>setCompositionInspector(properties.getAttribute('aria-pressed')!=='true');
  const files=document.createElement('details'), filesLabel=document.createElement('summary'), filesMenu=document.createElement('div');
  files.className='montar-files';filesLabel.append('Arquivo',makeIcon('down'));
  const saveChangesButton=document.createElement('button');
  saveChangesButton.id='montar-save-changes';
  saveChangesButton.type='button';
  saveChangesButton.textContent='Salvar';
  saveChangesButton.setAttribute('aria-label','Salvar alterações');
  saveChangesButton.setAttribute('aria-describedby','saveState');
  saveChangesButton.onclick=()=>run(saveChanges);
  filesMenu.append($('import'),$('save'),$('export'),$('presentationSettings'));
  installLocalVideoLinkAction(files,filesMenu);
  if(teamAccount){
    const refresh=document.createElement('button');
    refresh.type='button';refresh.textContent='Reabrir versão do espaço';
    refresh.onclick=()=>run(async()=>{
      if(!currentKey.startsWith('project-')){toast('Abra um rascunho compartilhado primeiro.');return;}
      await openProject(currentKey,{reload:true});
    });
    const recovery=document.createElement('button');
    recovery.type='button';recovery.textContent='Baixar cópia de recuperação';
    recovery.onclick=()=>run(async()=>{
      const saved=await libraryRecovery(currentKey);
      if(saved)downloadProject(saved.document);
      else toast('Este rascunho não tem uma cópia de recuperação neste navegador.');
    });
    filesMenu.append(refresh,recovery);
  }
  files.append(filesLabel,filesMenu);
  const review=installMesaReviews({
    getProject:()=>!loading&&!previewBusy&&documentValue&&currentKey?{id:currentKey,name:documentValue.name}:null,
    async render(){
      await flushText();
      const blob=await native(()=>api.export('preview',{returnPreview:true,review:true}));
      if(!blob?.size)throw Error(host.document.getElementById('labExportStatus').textContent||'Não foi possível preparar a apresentação.');
      return blob;
    },
  });
  actions.append(saveChangesButton,files,review,$('present'));
  syncSaveState();
  renderGallery();
  for(const [id,direction] of [['montar-prev-page',-1],['montar-next-page',1]]){
    $(id).onclick=()=>run(()=>select(()=>rows[row()?.index+direction]?.id));
  }
  $('inspectorBackdrop').setAttribute('aria-hidden','true');
  $('inspectorBackdrop').tabIndex=-1;
  $('montar-stage-outline').onclick=()=>{
    const open=$('montar-stage-outline').getAttribute('aria-expanded')!=='true';
    setPageOutline(open);
    if(open){
      const selected=$('gallery').querySelector('[aria-pressed="true"]');
      selected?.focus();
    }
  };
  $('close-outline').onclick=()=>{setPageOutline(false);$('montar-stage-outline').focus();};
  $('montar-outline-backdrop').onclick=()=>$('close-outline').click();
  outlineDrawer.addEventListener('change',event=>{
    setPageOutline(!event.matches&&!document.body.hasAttribute('data-montar-outline-collapsed'));
  });
  setPageOutline(!outlineDrawer.matches);
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented||document.querySelector('dialog[open]'))return;
    const menu=toolbar.querySelector('details[open]');
    if(menu){menu.open=false;menu.querySelector('summary').focus();}
    else if(document.body.hasAttribute('data-montar-outline-open'))$('close-outline').click();
  });
  const sectionEdit=document.createElement('button');
  sectionEdit.type='button';sectionEdit.id='edit-story-section';sectionEdit.textContent='Editar seção';
  sectionEdit.onclick=()=>run(async()=>{await flushText();await editStorySection();});
  const choose=document.createElement('button');
  choose.type='button';choose.textContent='Imagem de fundo';
  const button=document.createElement('button');
  button.type='button';button.id='montar-apply-portfolio';button.textContent='Aplicar imagem do Portfólio';button.hidden=true;
  const matrixButton=document.createElement('button');
  matrixButton.type='button';
  matrixButton.textContent='Inserir página de animação da Matriz';
  matrixButton.hidden=true;
  const pageMenu=$('montar-more-options');
  const redo=document.createElement('button');
  redo.type='button';redo.id='redo';redo.textContent='Refazer';
  redo.onclick=()=>run(()=>replayHistory('redo'));
  pageMenu.append($('duplicate'),$('back'),$('forward'),$('undo'),redo,choose,button,matrixButton,$('newSection'),sectionEdit,$('remove'));
  syncHistoryButtons();
  bindHistoryShortcuts(document);
  bindHistoryShortcuts(host.document);
  const more=pageMenu.closest('details');
  for(const menu of [files,more]){
    menu.addEventListener('toggle',()=>{if(menu.open)(menu===files?more:files).open=false;});
    menu.addEventListener('click',event=>{
      if(!event.target.closest('button'))return;
      menu.open=false;
      menu.querySelector('summary').focus();
    });
  }
  const closeMenus=()=>{files.open=false;more.open=false;};
  document.addEventListener('pointerdown',event=>{if(!event.target.closest('.montar-files,.montar-more'))closeMenus();});
  host.document.addEventListener('pointerdown',closeMenus);
  setMode('desk');
  render();
  const matrixDialog=document.createElement('dialog');
  matrixDialog.id='montar-matrix-options';
  matrixDialog.setAttribute('aria-labelledby','montar-matrix-title');
  matrixDialog.innerHTML=`<form>
    <h2 id="montar-matrix-title">Inserir animação da Matriz</h2>
    <p class="muted">A animação entra como uma passagem depois da página selecionada.</p>
    <label for="montar-matrix-blend">Mesclagem</label>
    <select id="montar-matrix-blend" name="blend" aria-describedby="montar-matrix-blend-help">
      <option value="screen">Tela (Screen)</option>
      <option value="multiply">Multiplicação (Multiply)</option>
    </select>
    <p class="muted" id="montar-matrix-blend-help">Tela para fundo escuro. Multiplicação para fundo claro.</p>
    <fieldset><legend>Reprodução</legend>
      <label><input type="checkbox" name="autoplay" checked> Automática ao chegar à página</label>
      <label><input type="checkbox" name="loop"> Repetir em loop</label>
      <label><input type="checkbox" name="controls" checked> Mostrar controle de reprodução</label>
    </fieldset>
    <div class="main-actions"><button type="button">Cancelar</button><button class="primary" type="submit">Inserir página</button></div>
  </form>`;
  document.body.append(matrixDialog);
  const matrixForm=matrixDialog.querySelector('form');
  matrixForm.querySelector('button[type=button]').onclick=()=>matrixDialog.close();
  matrixForm.onsubmit=event=>{
    event.preventDefault();
    const values=new FormData(matrixForm);
    const options={blend:values.get('blend'),autoplay:values.has('autoplay'),controls:values.has('controls'),loop:values.has('loop')};
    matrixDialog.close();
    run(()=>insertMatrix(options));
  };
  let importedImage,pendingMatrixKey,pendingMatrixInk=false;
  matrixButton.onclick=()=>{
    if(!pendingMatrixInk){run(()=>insertMatrix());return;}
    matrixForm.reset();matrixDialog.showModal();
  };
  async function insertMatrix(matrix){
    const key=pendingMatrixKey;
    if(!key||matrixButton.disabled)return;
    if(!/^project-[a-z0-9-]+$/i.test(currentKey))throw Error('Abra um rascunho editável para inserir a animação.');
    const draft=currentKey,pageId=selectedId;
    matrixButton.disabled=true;
    try{
      const response=await fetch(libraryVideoURL(key),{method:'HEAD'});
      if(!response.ok||response.headers.get('content-type')!=='video/mp4')throw Error('A animação está indisponível neste espaço. Volte à Matriz e envie novamente.');
      await flushText();
      await native(async()=>{
        if(currentKey!==draft||selectedId!==pageId)throw Error('A página mudou. Selecione o destino e insira a animação novamente.');
        const {document:project}=api.snapshot();
        const index=project.pages.findIndex(item=>item.id===pageId);
        if(index<0)throw Error('A página selecionada não está disponível.');
        if(project.pages.length>=100)throw Error('A apresentação já tem 100 páginas.');
        const {state,photoCatalog}=context();
        const prior=project.pages[index],section=project.sections?.find(item=>item.id===prior.sectionId);
        const clip=createClip({kind:'video',provider:'mesa-library',id:key,name:'Animação da Matriz',mimeType:'video/mp4'},'clip-'+crypto.randomUUID());
        Object.assign(clip,{x:0,y:0,width:100,...(matrix?{matrix}:{})});
        const light=matrix?.blend==='multiply';
        const blank={...state,format:'horizontal',background:'color',color:light?'neutral':'black',inkColor:light?'black':'white',
          title:'',titleFonts:[],subtitle:'',body:'',bodyFields:undefined,bodyMode:'oculto',
          mContent:'off',mCaption:'',marker:'none',guides:'nenhuma',footerLeft:'',footerRight:'',kicker:''};
        const story=project.story?insertStoryPage(project,pageId,photoCatalog):null;
        const page=createPage({id:story?.id||'page-'+crypto.randomUUID(),name:'Animação da Matriz',photoCatalog,
          state:section?sectionState(blank,section):blank,maxEdge:prior.composition.output.maxEdge,clips:[clip],
          backgroundVideo:section?.background.video});
        const next=story?.document||project;
        if(story)next.pages[next.pages.findIndex(item=>item.id===story.id)]=page;
        else{
          if(section)page.sectionId=section.id;
          next.pages.splice(index+1,0,page);
        }
        await apply(next,page.id);
      });
      if(key===pendingMatrixKey){
        pendingMatrixKey=undefined;matrixButton.hidden=true;
        window.parent.postMessage({type:'mesa:matrix-video-used',key},location.origin);
      }
      toast('Página de animação inserida. Salve as alterações para manter a passagem.');
    }finally{matrixButton.disabled=false;}
  }
  async function applyToPage(uri,name){
    const photoKey=mesaPhotoKey(uri);
    if(!photoKey)throw Error('Referência de imagem inválida.');
    const response=await fetch(uri,{method:'HEAD'});
    if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('Não foi possível abrir esta imagem na sessão.');
    await flushText();
    await native(async()=>{
      await api.selectPage(selectedId);
      const detail={provider:'mesa',photoKey,original:uri,name};
      host.dispatchEvent(new host.CustomEvent('labmattar:acervo-select',{detail}));
      const background=host.document.getElementById('labBackground');
      if(background&&[...background.options].some(option=>option.value==='photo')){
        background.value='photo';background.dispatchEvent(new host.Event('change',{bubbles:true}));
      }
      api.persist();read();render();await saveCurrent();
    });
    toast('Imagem aplicada à página selecionada.');
  }
  choose.onclick=()=>run(async()=>{
    if(choose.disabled)return;
    choose.disabled=true;
    try{
      const item=await pickMesaMedia('image');
      if(item)await applyToPage(assetURL(item.key),item.name);
    }finally{choose.disabled=false;}
  });
  window.addEventListener('message',async event=>{
    if(event.origin!==location.origin||event.source!==window.parent)return;
    if(event.data?.type==='mesa:matrix-video-ready'){
      const key=event.data.key;
      if(!libraryVideoURL(key)||pendingMatrixKey===key)return;
      pendingMatrixKey=key;pendingMatrixInk=event.data.ink===true;matrixButton.hidden=false;
      toast('Em Mais ações, insira a animação como uma nova página após a selecionada.');
      return;
    }
    if(event.data?.type==='mesa:new-draft'){
      const {name,request,chapter4}=event.data;
      let error;
      try{
        if(typeof name!=='string'||!name.trim()||name.length>120)throw Error('Informe o nome da apresentação.');
        const key=chapter4===true?'project-capitulo-4-'+crypto.randomUUID():undefined;
        await createDraft(()=>createStoryTemplate({...context(),name:name.trim(),signature:draftSignature(),minimal:true,solid:true}),key);
      }catch(exception){error=exception.message;}
      window.parent.postMessage({type:'mesa:draft-result',request,error,id:currentKey},location.origin);
      return;
    }
    if(event.data?.type==='mesa:open-reference'){
      const {id}=event.data;
      if(STORY_PRESETS.some(item=>item.id===id))run(async()=>{setMode('desk');await openProject('reference:'+id);});
      return;
    }
    if(event.data?.type==='mesa:create-from-work'){
      const {payload,request}=event.data;
      let error;
      try{
        const source=payload?.project;
        if(!/^[a-z0-9][a-z0-9-]{0,110}$/.test(source?.id||''))throw Error('Obra inválida.');
        await createDraft(()=>createPortfolioDraft(payload,context()),undefined,{
          projectId:source.id,title:source.title,copiedAt:Date.now(),
        });
      }catch(exception){error=exception.message;}
      window.parent.postMessage({type:'mesa:work-result',request,error,id:currentKey},location.origin);
      return;
    }
    if(event.data?.type==='mesa:open-draft'){
      const {id}=event.data;
      if(!teamAccount&&!records.some(item=>item.id===id))toast('Este rascunho não está disponível neste navegador.',true);
      else run(async()=>{setMode('desk');await openProject(id,{reload:!!teamAccount});});
      return;
    }
    if(event.data?.type==='mesa:open-aleteia-study'){
      run(async()=>{
        const key='project-exemplo-proposta-aleteia';
        if(records.some(project=>project.id===key)){
          setMode('desk');
          await openProject(key);
          return;
        }
        await createDraft(async()=>{
          const response=await fetch('/mesa-editor/exemplos/proposta-aleteia.labmattar.json');
          if(!response.ok)throw Error('Não foi possível abrir a proposta da Aleteia. Tente novamente.');
          const project=await response.json();
          for(const page of project.pages)page.id='page-'+crypto.randomUUID();
          return project;
        },key);
      });
      return;
    }
    if(event.data?.type==='mesa:create-from-model'){
      const {id,name,request}=event.data;
      const model=findModel(id);
      let error;
      try{
        if(!model||typeof name!=='string'||!name.trim()||name.length>120)throw Error('Modelo ou nome de projeto inválido.');
        await newModel(model,name.trim());
      }catch(exception){error=exception.message;}
      window.parent.postMessage({type:'mesa:model-result',request,error,id:currentKey},location.origin);
      return;
    }
    if(event.data?.type!=='mesa:compose-image')return;
    if(!mesaPhotoKey(event.data.url))return;
    importedImage={url:event.data.url,label:String(event.data.label||'Imagem do Portfólio').slice(0,100)};
    button.hidden=false;
    toast('Imagem do Portfólio disponível em Mais ações da página.');
  });
  button.onclick=()=>run(async()=>{
    if(!importedImage||button.disabled)return;
    button.disabled=true;
    const item=importedImage;
    try{
      await applyToPage(item.url,item.label);
      if(importedImage===item){importedImage=null;button.hidden=true;}
    }finally{button.disabled=false;}
  });
  window.parent.postMessage({type:'mesa:composition-ready'},location.origin);
}
if(!inMesa&&location.hostname==='labmattar-mesa-previa.vitormoreiran.workers.dev'){
  location.replace('/mesa-unificada#montar');
}else boot().catch(error=>{$('operationStatus').textContent=error.message;toast(error.message,true);document.body.dataset.error='true';});
