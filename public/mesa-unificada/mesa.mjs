import {linkDraftVideosInBulk} from '/lab-local-video-batch.mjs';
import { findModel } from '/mesa-editor/modelos-data.mjs';
import { libraryChange, libraryChangeCard, libraryCopyToPreview, libraryDraftCatalog, libraryGet, libraryHistory, libraryList, librarySyncPreviewDrafts, requireMesaWorkspace } from '/lab-project-library.mjs';
import { installMesaTeam, makeDialog } from './team.mjs';
import { assetURL, libraryVideoURL } from '/mesa-editor/acervo-reference.mjs';
import { formatRatioFor } from '/composicao-document.mjs';
import { createThumbnailEngine } from './mesa-thumbnail.mjs';

const get = id => document.getElementById(id);
const workspaces = get('mesa-workspaces');
const screens = {inicio:get('mesa-inicio'),site:get('mesa-site'),chapter4:get('mesa-capitulo-4'),portfolio:get('mesa-portfolio'),
  'montar-inicio':get('mesa-montar'),nova:get('mesa-nova')};
const tools = {
  acervo:{src:'/mesa-editor/acervo.html',title:'Acervo de modelos'},
  obra:{src:'/mesa-editor/portfolio.html',title:'Editor do Portfólio',style:'aleteia'},
  montar:{src:'/montar.html?mesa=1#laboratorio',title:'Laboratório de Composição',style:'apresentacao'},
  cartao:{src:'/assinatura-email.html?origem=mesa',title:'Cartão MATTAR',style:'cartao'},
  matriz:{src:'/editor/?mesa=1',title:'Matriz Vetorial'},
  capitulo:{src:'/mesa-editor/chapter.html',title:'Editor de Como trabalhamos'},
  contato:{src:'/mesa-editor/contact.html',title:'Editor de Contato'},
  gastro:{src:'/mesa-editor/site-chapter.html?chapter=gastro',title:'Editor de Gastroperformance'},
  convite:{src:'/mesa-editor/site-chapter.html?chapter=convite',title:'Editor de Apresentação por convite'},
};
const frames = new Map();
const matrixVideoKey='mesa-matrix-video-v1';
const matrixVideoName='Animação da Matriz';
let pendingMatrixVideo,pendingMatrixInk=false,matrixUpload=false;
try{
  const stored=sessionStorage.getItem(matrixVideoKey);
  pendingMatrixInk=stored?.startsWith('ink:')||false;
  const key=pendingMatrixInk?stored.slice(4):stored;
  if(libraryVideoURL(key))pendingMatrixVideo=key;
}catch{/* A transferência continua disponível nesta aba. */}
const themeRoot = document.documentElement;
new MutationObserver(() => {
  for (const frame of frames.values()) {
    const doc = frame.contentDocument;
    if (doc?.body?.hasAttribute('data-mesa-controls')) doc.documentElement.dataset.mesaTheme = themeRoot.dataset.mesaTheme;
  }
}).observe(themeRoot, { attributeFilter:['data-mesa-theme'] });
let compositionReady = false, portfolioReady = false;
let pendingImage, pendingModel, pendingCreation, pendingDraft, pendingPortfolio, pendingWork;
let portfolioProjects = [], catalogLoad;
let homeDraftRequest = 0;
const projectSearch = get('mesa-project-search');
const projectCategory = get('mesa-project-category');
const chapterReviewTargets = {gastro:'gastro',capitulo:'chapter',convite:'invitation-copy',contato:'contact'};
const draftForm = get('mesa-create-draft'), draftName = get('draft-name');
const references = new Set(['aleteia','poiesis','cada-corpo-abre-um-mundo']);
const chapter4DraftPrefix='project-capitulo-4-';
const releasedCpcDraft='project-939f919f-7e0d-473b-92fb-c0662ed76437';
const draftManager=makeDialog('mesa-draft-manager-title','Gerenciar rascunho');
const draftDelete=makeDialog('mesa-draft-delete-title','Excluir rascunho?');
const draftVideos=makeDialog('mesa-draft-videos-title','Enviar vídeos locais ao Acervo');
const draftDate=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
let shownHash=location.hash, navigating=false, exitDecision;
const openDesk=()=>frames.get('montar')?.contentWindow?.LabDesk;

function route() {
  const [place,arg,id] = location.hash.slice(1).split('/');
  switch (place) {
    case 'acervo': return {area:'acervo',screen:'acervo',action:{group:['documentos','composicoes'].includes(arg)?arg:undefined}};
    case 'montar':
      if(arg==='cartao'||arg==='matriz')return {area:'montar',screen:arg};
      if(arg==='nova'&&id!=='pagina')return {area:'montar',screen:'nova',action:{chapter4:id==='capitulo-4'}};
      if(arg==='editar')return {area:'montar',screen:'montar'};
      if(arg==='rascunho' && /^project-[a-z0-9-]+$/i.test(id))return {area:'montar',screen:'montar',action:{type:'mesa:open-draft',id}};
      if(arg==='referencia' && references.has(id))return {area:'montar',screen:'montar',action:{type:'mesa:open-reference',id}};
      if(arg==='exemplo' && id==='proposta-aleteia')return {area:'montar',screen:'montar',action:{type:'mesa:open-aleteia-study'}};
      return {area:'montar',screen:'montar-inicio'};
    case 'criacao':
    case 'criacoes': return {area:'montar',screen:'montar-inicio'};
    case 'apresentacao': return {area:'montar',screen:'montar'};
    case 'aleteia': return {area:'portfolio',screen:'obra',action:{id:'aleteia'}};
    case 'obras':
    case 'portfolio': return /^[a-z0-9][a-z0-9-]{0,110}$/.test(arg||'') ?
      {area:'portfolio',screen:'obra',action:arg==='nova' ? {create:true} : {id:arg}} :
      {area:'portfolio',screen:'portfolio'};
    case 'como-trabalhamos': return {area:'site',screen:'capitulo'};
    case 'site': return {area:'site',screen:({'como-trabalhamos':'capitulo',contato:'contato',gastroperformance:'gastro','apresentacao-por-convite':'convite','capitulo-4':'chapter4'})[arg]||'site'};
    default: return {area:'inicio',screen:'inicio'};
  }
}

function installEditorBar(doc,screen) {
  const portfolio=screen==='obra';
  const bar=doc.querySelector(portfolio?'body > header':'.editor-bar');
  const context=bar.querySelector(portfolio?'.brand':'.editor-context');
  const actions=bar.querySelector(portfolio?'.actions':'.save-actions');
  const path=doc.createElement('div');
  path.className='mesa-editor-path';
  const back=doc.createElement('a');
  back.className='mesa-editor-back';
  back.href='/mesa-unificada#'+(portfolio?'portfolio':'site');
  back.target='_top';
  const label=portfolio?'Portfólio':'Site';
  back.setAttribute('aria-label','Voltar ao '+label);
  back.title='Voltar ao '+label;
  const icon=doc.createElement('span');
  icon.className='mesa-icon';
  icon.dataset.icon='back';
  icon.setAttribute('aria-hidden','true');
  const text=doc.createElement('span');
  text.textContent=label;
  back.append(icon,text);
  context.before(path);
  path.append(back,context);

  const review=doc.createElement('button');
  review.id='mesa-editor-review';
  review.type='button';
  review.textContent='Revisão';
  review.hidden=get('mesa-context-review').hidden;
  review.onclick=()=>get('mesa-context-review').click();
  actions.insertBefore(review,actions.lastElementChild);
  if(portfolio){
    context.replaceChildren(doc.getElementById('title'),doc.getElementById('category'));
    doc.querySelector('.gallery-heading').after(doc.getElementById('progress'));
    const works=doc.querySelector('body > aside');
    const picker=doc.createElement('details');
    picker.className='mesa-work-picker';
    const pickerSummary=doc.createElement('summary');
    pickerSummary.textContent='Obras';
    picker.append(pickerSummary,...works.children);
    works.append(picker);
    const compact=doc.defaultView.matchMedia('(max-width:800px)');
    const updatePicker=()=>{picker.open=!compact.matches;};
    compact.addEventListener('change',updatePicker);
    updatePicker();
    const commands=doc.querySelector('.projectHeading .actions');
    const media=doc.createElement('details');
    media.className='insertion mesa-gallery-add';
    const summary=doc.createElement('summary');
    summary.textContent='Adicionar mídia';
    const options=doc.createElement('div');
    options.className='insert-options';
    for(const id of ['addImages','pickSharedMedia','addYoutube'])options.append(doc.getElementById(id));
    media.append(summary,options);
    commands.append(media);
  }else{
    const toolbar=doc.querySelector('.chapter-toolbar');
    doc.querySelector('.chapter-area').after(toolbar);
  }
}

function keepCardPreviewVisible(doc,frame,stage) {
  const mobile=matchMedia('(max-width:760px)');
  const viewport=window.visualViewport;
  const win=doc.defaultView;
  const listeners=new AbortController();
  const options={signal:listeners.signal};
  const focusedField=()=>doc.activeElement?.matches('#signatureForm input:not([type="checkbox"])') ? doc.activeElement : null;
  let pending;

  function update(event) {
    const active=mobile.matches&&!frame.hidden&&document.body.dataset.workspace==='cartao';
    const field=focusedField();
    // The keyboard shrinks the top window's visual viewport, not the iframe's layout viewport.
    const keyboard=Boolean(active&&viewport&&Math.abs(viewport.scale-1)<.05
      && window.innerHeight-viewport.height>90
      && (field||frame.hasAttribute('data-mesa-card-keyboard')));
    frame.toggleAttribute('data-mesa-card-keyboard',keyboard);
    doc.body.toggleAttribute('data-mesa-card-keyboard',keyboard);
    if(keyboard){
      frame.style.setProperty('--mesa-card-viewport-height',viewport.height+'px');
      frame.style.setProperty('--mesa-card-viewport-top',viewport.offsetTop+'px');
    }
    if(!active||!field||event.type==='scroll')return;
    win.cancelAnimationFrame(pending);
    pending=win.requestAnimationFrame(()=>{
      if(focusedField()!==field)return;
      const bounds=field.getBoundingClientRect();
      const top=stage.getBoundingClientRect().bottom+8;
      const bottom=win.innerHeight-8;
      if(bounds.bottom>bottom)win.scrollBy(0,bounds.bottom-bottom);
      else if(bounds.top<top)win.scrollBy(0,bounds.top-top);
    });
  }

  for(const name of ['resize','scroll'])viewport?.addEventListener(name,update,options);
  mobile.addEventListener('change',update,options);
  doc.addEventListener('focusin',update,options);
  win.addEventListener('pagehide',event=>{if(!event.persisted)listeners.abort();});
}

function installCardWorkspace(doc,frame) {
  const title=doc.getElementById('title');
  const header=doc.querySelector('.topbar');
  const preview=doc.querySelector('.preview-panel');
  const back=doc.createElement('a');
  back.href='/mesa-unificada#montar';
  back.target='_top';
  back.className='mesa-back mesa-card-back';
  back.textContent='Criações';
  back.setAttribute('aria-label','Voltar a Criações');
  title.textContent='Cartão MATTAR';
  header.replaceChildren(back,title);
  const stage=doc.getElementById('previewStage');
  preview.querySelector('.format-tabs').after(stage,doc.getElementById('previewFooter'));
  const settings=doc.createElement('details');
  settings.className='mesa-card-settings';
  const summary=doc.createElement('summary');
  summary.textContent='Composição, símbolo e cores';
  settings.append(summary,doc.getElementById('compositionPicker'),doc.getElementById('symbolPicker'),preview.querySelector('.card-colors'));
  preview.append(settings);
  keepCardPreviewVisible(doc,frame,stage);
}

function styleTool(frame,screen) {
  const tool = tools[screen];
  const doc = frame.contentDocument;
  if (!doc?.body || new URL(doc.URL).origin !== location.origin) return;
  if (screen==='matriz') {
    if (!doc.getElementById('matrix-root')) return;
    const sheet = doc.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = '/mesa-unificada/mesa-matriz.css';
    doc.head.append(sheet);
    return;
  }
  doc.documentElement.dataset.mesaTheme = themeRoot.dataset.mesaTheme;
  if (doc.body.dataset.mesaControls!==undefined) return;
  if (tool.style) doc.body.dataset.mesaTool = tool.style;
  doc.body.dataset.mesaControls = '';
  if(screen==='cartao')installCardWorkspace(doc,frame);
  const area=screen==='obra'?'portfolio':chapterReviewTargets[screen]?'site':null;
  const styles=tool.style?['mesa-tools','mesa-controls']:['mesa-controls'];
  if(area){
    doc.body.dataset.mesaRefined='';
    doc.body.dataset.mesaArea=area;
    styles.push('mesa-areas');
    const focused=doc.activeElement;
    installEditorBar(doc,screen);
    if(focused?.isConnected&&doc.activeElement!==focused)focused.focus({preventScroll:true});
  }
  for (const name of styles) {
    const sheet = doc.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = '/mesa-unificada/'+name+'.css';
    doc.head.append(sheet);
  }
  const transientMenus = 'details:is(.montar-files,.montar-more,.editorMore,.insertion)[open]';
  doc.addEventListener('click',event=>{
    for(const menu of doc.querySelectorAll(transientMenus)){
      const action=event.target.closest('button:not(:disabled), a[href]');
      if(menu.contains(event.target)&&!menu.contains(action))continue;
      menu.open=false;
      if(menu.contains(doc.activeElement))menu.querySelector('summary').focus();
    }
  });
  doc.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented)return;
    const menu=event.target.closest(transientMenus)||doc.querySelector(transientMenus);
    if(!menu)return;
    event.preventDefault();
    menu.open=false;
    menu.querySelector('summary').focus();
  },true);
}

function frameFor(screen) {
  const existing=frames.get(screen);
  if(existing&&screen!=='acervo')return existing;
  const src=new URL(tools[screen].src,location.origin);
  const action=route().action;
  if(screen==='obra'&&action?.id)src.searchParams.set('obra',action.id);
  if(screen==='acervo'&&action?.group)src.searchParams.set('grupo',action.group);
  if(existing){
    if(existing.src!==src.href)existing.src=src.href;
    return existing;
  }
  const frame = document.createElement('iframe');
  frame.title = tools[screen].title;
  frame.src = src.href;
  frame.allow = screen==='cartao'?'clipboard-write':'fullscreen';
  frame.addEventListener('load', () => styleTool(frame,screen));
  frames.set(screen,frame);
  workspaces.append(frame);
  return frame;
}

async function showDrafts(screen,{sync=true}={}) {
  const homeRequest=screen==='inicio'?++homeDraftRequest:null;
  const [session,catalog,local]=await Promise.allSettled([
    requireMesaWorkspace(),libraryDraftCatalog(),libraryList({local:true}),
  ]);
  const {drafts:online=[],archived:archivedOnline=[],deleted=[]}=catalog.status==='fulfilled'?catalog.value:{};
  const onlineIds=new Set([...online,...archivedOnline].map(draft=>draft.id).concat(deleted));
  const fromBrowser=local.status==='fulfilled'?local.value.filter(draft=>
    draft.id.startsWith('project-')&&draft.document?.pages?.length&&!onlineIds.has(draft.id)):[];
  const localActive=fromBrowser.filter(draft=>!draft.archivedAt);
  const drafts=[...online,...localActive].sort((a,b)=>b.updatedAt-a.updatedAt);
  const archivedDrafts=[...archivedOnline,...fromBrowser.filter(draft=>draft.archivedAt)].sort((a,b)=>b.archivedAt-a.archivedAt);
  const unavailable=catalog.status==='rejected'&&!drafts.length?'Não foi possível carregar os rascunhos online.':undefined;
  const space=session.status==='fulfilled'?session.value:null;
  if(screen==='montar-inicio'){
    get('drafts-title').textContent=space?.preview?'Rascunhos da prévia':space?.spaceName?'Rascunhos do espaço':'Rascunhos';
    get('montar-workspace-name').textContent=space?.spaceName||'';
    fillDraftRows('montar-drafts',drafts,unavailable||'Nenhum rascunho salvo.');
    get('montar-archives').hidden=!archivedDrafts.length&&catalog.status==='fulfilled';
    get('montar-draft-tools').hidden=get('montar-archives').hidden;
    fillDraftRows('montar-archived-drafts',archivedDrafts,catalog.status==='fulfilled'?'Nenhum rascunho arquivado.':'Não foi possível carregar os arquivados.');
  }else if(screen==='chapter4'){
    showChapter4Drafts(drafts,unavailable);
  }else if(homeRequest===homeDraftRequest){
    showHomeDrafts(drafts,unavailable,space?.guest);
  }
  if(sync&&space?.preview&&catalog.status==='fulfilled'){
    try{
      if(await librarySyncPreviewDrafts(onlineIds,localActive)&&
        route().screen===screen)await showDrafts(screen,{sync:false});
    }catch{/* A lista atual segue disponível se a sincronização não completar. */}
  }
}

function showChapter4Drafts(drafts,error){
  const list=get('chapter-4-drafts');
  const projects=drafts.filter(draft=>draft.id===releasedCpcDraft||draft.id.startsWith(chapter4DraftPrefix));
  if(!projects.length){
    list.replaceChildren(node('p',error||'Nenhuma apresentação neste espaço.'));
    return;
  }
  list.replaceChildren(...projects.map(draft=>{
    const row=node('article','','chapter-4-draft');
    const label=node('div','','chapter-4-draft-name');
    label.append(node('strong',draft.name),node('small',draftCaption(draft)));
    const edit=node('a','Editar apresentação','index-action');
    edit.href='#montar/rascunho/'+draft.id;
    edit.setAttribute('aria-label','Editar '+draft.name);
    const actions=node('div','','mesa-index-actions');
    actions.append(edit);
    if(draft.id===releasedCpcDraft){
      const preview=node('a','Abrir apresentação ↗','index-action');
      preview.href='/capitulo-4/como-penso-como/';
      preview.target='_blank';
      preview.rel='noopener';
      preview.setAttribute('aria-label','Abrir '+draft.name+' na prévia');
      actions.append(preview);
    }
    row.append(label,actions);
    return row;
  }));
}

function node(tag,text,className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

window.confirmMontarExit=function confirmMontarExit(){
  const desk=openDesk();
  if(!desk?.ready)return Promise.resolve(true);
  if(exitDecision)return exitDecision;
  exitDecision=(async()=>{
    if(!await desk.prepareLeave())return true;
    const prompt=makeDialog('mesa-montar-exit-title','Salvar alterações?');
    prompt.dialog.classList.add('mesa-montar-exit');
    const actions=node('div','','mesa-montar-exit-actions');
    const stay=actionButton('Continuar editando',()=>prompt.dialog.close());
    const discard=actionButton('Sair sem salvar',()=>finish(false));
    const save=actionButton('Salvar e sair',()=>finish(true));
    save.classList.add('primary');
    const controls=[stay,discard,save,prompt.dialog.querySelector('header button')];
    let busy=false;
    async function finish(keep){
      if(busy)return;
      busy=true;
      for(const control of controls)control.disabled=true;
      prompt.status.textContent=keep?'Salvando alterações…':'Restaurando a versão salva…';
      try{
        if(keep)await desk.saveChanges();
        else await desk.discardChanges();
        prompt.dialog.close('exit');
      }catch(error){
        prompt.status.textContent=error.message;
        for(const control of controls)control.disabled=false;
        busy=false;
        stay.focus();
      }
    }
    actions.append(stay,discard,save);
    prompt.body.append(node('p',desk.snapshot().document.name),actions);
    prompt.dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    return await new Promise(resolve=>{
      prompt.dialog.addEventListener('close',()=>{
        const confirmed=prompt.dialog.returnValue==='exit';
        prompt.dialog.remove();
        resolve(confirmed);
      },{once:true});
      prompt.dialog.showModal();
      stay.focus();
    });
  })().finally(()=>{exitDecision=undefined;});
  return exitDecision;
};

function actionButton(label,handler){
  const action=node('button',label,'index-action');
  action.type='button';action.onclick=handler;
  return action;
}

function draftCaption(draft){
  const length=draft.count??draft.document.pages.length;
  return length+(length===1?' página':' páginas')+(draft.updatedBy?' · '+draft.updatedBy:'');
}

const draftPreviewRecords=new WeakMap();
const draftPreviewCache=new Map();
const draftFormatLabels={horizontal:'16:9 horizontal',vertical:'9:16 vertical',quadrado:'1:1 quadrado',editorial:'Editorial √2:1',a4:'A4 vertical'};

function describeDraftFormat(project) {
  const pages=project?.pages;
  const format=pages?.[0]?.composition?.pages?.[0]?.surface?.format;
  if(!Object.hasOwn(draftFormatLabels,format))return null;
  const mixed=pages.some(page=>page.composition?.pages?.[0]?.surface?.format!==format);
  return {format,mixed};
}

function showDraftFormat(visual,description) {
  const {formatCaption}=draftPreviewRecords.get(visual);
  if(!formatCaption||!description)return;
  const {format,mixed}=description;
  visual.dataset.format=format;
  formatCaption.style.setProperty('--draft-format-ratio',formatRatioFor(format).join(' / '));
  formatCaption.textContent=mixed?'Capa '+draftFormatLabels[format]+' · Formatos mistos':draftFormatLabels[format];
  formatCaption.hidden=false;
}

let draftEngine, draftPreviewQueue=Promise.resolve();
const draftPreviewObserver=new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) {
    if(!isIntersecting)continue;
    draftPreviewObserver.unobserve(target);
    draftPreviewQueue=draftPreviewQueue.then(async()=>{
      if(!target.isConnected||target.closest('[hidden]'))return;
      const {draft,featured,formatCaption}=draftPreviewRecords.get(target);
      const large=(featured||formatCaption)&&target.clientWidth>640;
      const version=draft.etag??draft.updatedAt;
      let cached=draftPreviewCache.get(draft.id);
      if(!cached||cached.version!==version||(large&&!cached.large)){
        const project=draft.document??(await libraryGet(draft.id,{trackVersion:false}))?.document;
        const first=project?.pages[0];
        if(!first)throw Error('Rascunho sem páginas.');
        const format=describeDraftFormat(project);
        showDraftFormat(target,format);
        draftEngine??=createThumbnailEngine('mesa-draft-engine').catch(error=>{
          draftEngine=null;
          throw error;
        });
        const engine=await draftEngine;
        await engine.load(project);
        cached={version,large,format,image:await engine.thumbnail(first.id,large)};
        draftPreviewCache.delete(draft.id);
        if(draftPreviewCache.size>=40)draftPreviewCache.delete(draftPreviewCache.keys().next().value);
        draftPreviewCache.set(draft.id,cached);
      }else showDraftFormat(target,cached.format);
      if(!target.isConnected)return;
      const image=node('img');
      image.alt='';
      image.src=cached.image;
      target.replaceChildren(image);
      target.dataset.previewState='ready';
    }).catch(()=>{
      target.dataset.previewState='unavailable';
      target.textContent='Prévia indisponível';
    });
  }
},{rootMargin:'180px 0px'});

function draftVisual(draft,{featured=false,formatCaption=null}={}) {
  const visual=node('span','Carregando prévia…','draft-visual');
  visual.setAttribute('aria-hidden','true');
  draftPreviewRecords.set(visual,{draft,featured,formatCaption});
  if(formatCaption)showDraftFormat(visual,describeDraftFormat(draft.document));
  draftPreviewObserver.observe(visual);
  return visual;
}

function showHomeDrafts(drafts,error,guest=false) {
  const featured=drafts.find(draft=>draft.source?.projectId==='aleteia')??drafts[0];
  const status=get('home-draft-status'), list=get('home-drafts'), empty=get('home-current-empty');
  get('home-current').hidden=!featured;
  get('home-reference').hidden=Boolean(featured);
  empty.textContent=error||'Nenhum trabalho em andamento. Comece em Montar ou escolha um modelo do Acervo.';
  if (featured) {
    get('home-aleteia-title').textContent=featured.name;
    get('home-aleteia-draft').textContent=draftCaption(featured);
    get('home-aleteia-resume').href='#montar/rascunho/'+featured.id;
    get('home-aleteia-action').textContent=featured.source?.projectId==='aleteia'?'Retomar apresentação':'Retomar edição';
    get('home-aleteia-meta').textContent=featured.shared?(guest?'Rascunho online':'Rascunho compartilhado'):'Rascunho deste navegador';
    get('home-current-image').replaceChildren(draftVisual(featured,{featured:true}));
    const work=get('home-current-work');
    work.hidden=!featured.source;
    if(featured.source)work.href='#portfolio/'+encodeURIComponent(featured.source.projectId);
  }
  const recent=drafts.filter(draft=>draft!==featured).slice(0,3);
  list.replaceChildren(...recent.map(draft=>{
    const row=node('li'), link=node('a','','home-row'), title=node('span'), visual=node('span','','home-draft-visual');
    link.href='#montar/rascunho/'+draft.id;
    title.append(node('strong',draft.name),node('small',draftCaption(draft)));
    const icon=node('span','','mesa-icon');
    icon.dataset.icon='next';
    icon.setAttribute('aria-hidden','true');
    visual.append(draftVisual(draft));
    link.append(visual,title,icon);
    row.append(link);
    return row;
  }));
  list.hidden=!recent.length;
  status.hidden=Boolean(recent.length);
  status.textContent=recent.length?'':error||(featured?'Nenhum outro rascunho.':'Os rascunhos salvos em Montar aparecem aqui.');
}

function fillDraftRows(id,records,empty){
  const rows=records.map(draft=>{
    const row=node('article','','mesa-draft-row');
    const name=node('strong',draft.name),caption=node('small',draftCaption(draft));
    if(draft.archivedAt){
      const title=node('div');
      title.append(name,caption);row.append(title);
    }else{
      const link=node('a','','draft-card');
      link.href='#montar/rascunho/'+draft.id;
      const preview=node('span','','draft-card-preview');
      const formatCaption=node('span','','draft-card-format');
      formatCaption.hidden=true;
      preview.append(draftVisual(draft,{formatCaption}));
      const copy=node('span','','draft-card-copy');
      const details=node('span','','draft-card-details');
      details.append(formatCaption,caption);
      const arrow=node('span','','mesa-icon');
      arrow.dataset.icon='next';
      arrow.setAttribute('aria-hidden','true');
      copy.append(name,details,arrow);
      link.append(preview,copy);row.append(link);
    }
    const actions=node('div','','draft-card-actions');
    actions.setAttribute('role','group');
    actions.setAttribute('aria-label','Ações de '+draft.name);
    const toggleLabel=draft.archivedAt?'Restaurar':'Arquivar';
    const toggle=actionButton(toggleLabel,()=>changeDraftFromCard(draft,draft.archivedAt?'unarchive':'archive',toggle));
    toggle.setAttribute('aria-label',toggleLabel+' '+draft.name);
    const remove=actionButton('Excluir',()=>confirmDraftDelete(draft));
    remove.classList.add('danger');
    remove.setAttribute('aria-label','Excluir '+draft.name);
    actions.append(toggle,remove);
    if(draft.shared){
      const manage=actionButton('Gerenciar',()=>openDraftManager(draft));
      manage.setAttribute('aria-label','Gerenciar '+draft.name);
      actions.append(manage);
    }
    row.append(actions);
    return row;
  });
  get(id).replaceChildren(...(rows.length?rows:[node('p',empty,'creation-empty')]));
}

const draftActionNotice={
  archive:'Rascunho arquivado. Você pode restaurá-lo em Arquivados.',
  unarchive:'Rascunho restaurado.',
  delete:'Rascunho excluído.',
};

function showDraftActionNotice(message,focus=false){
  const status=get('montar-draft-status');
  status.hidden=false;
  status.textContent=message;
  if(focus)status.focus({preventScroll:true});
}

get('montar-link-draft-videos').onclick=async event=>{
  const trigger=event.currentTarget;
  if(trigger.disabled||draftVideos.dialog.open)return;
  const close=draftVideos.dialog.querySelector('header button');
  const blockCancel=event=>event.preventDefault();
  close.disabled=trigger.disabled=true;
  draftVideos.dialog.addEventListener('cancel',blockCancel);
  draftVideos.body.replaceChildren(node('p','Rascunhos ativos, arquivados e deste navegador.'));
  draftVideos.status.textContent='Lendo os rascunhos…';
  draftVideos.dialog.showModal();
  try{
    const {updated,files,errors}=await linkDraftVideosInBulk(message=>{draftVideos.status.textContent=message;});
    const summary=updated
      ? (updated===1?'1 rascunho atualizado.':updated+' rascunhos atualizados.')+' '+(files===1?'1 vídeo vinculado ao Acervo.':files+' vídeos vinculados ao Acervo.')
      : errors.length?'O envio terminou com pendências.':'Nenhum vídeo local encontrado nos rascunhos.';
    if(errors.length){
      const list=node('ul');
      for(const {name,message} of errors)list.append(node('li',name+' — '+message));
      draftVideos.body.append(node('h3','Pendências'),list);
    }
    draftVideos.status.textContent=summary;
    if(updated&&route().screen==='montar-inicio'){
      await showDrafts('montar-inicio',{sync:false});
      showDraftActionNotice(summary);
    }
  }catch(error){draftVideos.status.textContent=error.message;}
  finally{
    draftVideos.dialog.removeEventListener('cancel',blockCancel);
    close.disabled=trigger.disabled=false;
    if(draftVideos.dialog.open)close.focus({preventScroll:true});
  }
};

async function changeDraftFromCard(draft,action,trigger){
  trigger.disabled=true;
  try{
    await libraryChangeCard(draft,action);
    showDraftActionNotice(draftActionNotice[action],true);
    await showDrafts('montar-inicio',{sync:false});
  }catch(error){
    showDraftActionNotice(error.message);
    trigger.disabled=false;
    if(error.status===409||error.status===410)await showDrafts('montar-inicio');
  }
}

function confirmDraftDelete(draft){
  const message=node('p','Excluir “'+draft.name+'” e seu histórico? Essa ação é definitiva.');
  const cancel=actionButton('Cancelar',()=>draftDelete.dialog.close());
  const confirm=actionButton('Excluir definitivamente',async()=>{
    confirm.disabled=cancel.disabled=true;
    draftDelete.status.textContent='Excluindo rascunho…';
    try{
      await libraryChangeCard(draft,'delete');
      draftDelete.dialog.close();
      showDraftActionNotice(draftActionNotice.delete,true);
      await showDrafts('montar-inicio',{sync:false});
    }catch(error){
      draftDelete.status.textContent=error.message;
      cancel.disabled=false;
      confirm.disabled=error.status===409||error.status===410;
      if(confirm.disabled)await showDrafts('montar-inicio');
    }
  });
  confirm.classList.add('danger');
  const actions=node('div','','mesa-team-actions');
  actions.append(cancel,confirm);
  draftDelete.status.textContent='';
  draftDelete.body.replaceChildren(message,actions);
  draftDelete.dialog.showModal();
  cancel.focus();
}

async function openDraftManager(draft){
  draftManager.heading.textContent=draft.name;
  draftManager.status.textContent='Abrindo histórico…';
  draftManager.body.replaceChildren();
  if(!draftManager.dialog.open)draftManager.dialog.showModal();
  try{drawDraftManager(await libraryHistory(draft.id));}
  catch(error){draftManager.status.textContent=error.message;}
}

function drawDraftManager({current,versions},message=''){
  draftManager.status.textContent=message;
  const change=async(action,version,trigger)=>{
    trigger.disabled=true;
    try{
      const data=await libraryChange(current.id,action,current.etag,version);
      drawDraftManager(data,{archive:'Rascunho arquivado.',unarchive:'Rascunho reativado.',restore:'Versão restaurada.'}[action]);
      await showDrafts('montar-inicio');
    }catch(error){draftManager.status.textContent=error.message;trigger.disabled=false;}
  };
  const active=node('section','','mesa-approval-section');
  active.append(node('h3',current.archivedAt?'Arquivado':'Versão atual'),node('p',draftCaption(current)+' · '+draftDate.format(current.updatedAt)));
  const toggle=actionButton(current.archivedAt?'Reativar rascunho':'Arquivar rascunho',()=>change(current.archivedAt?'unarchive':'archive',null,toggle));
  active.append(toggle);
  if(!current.archivedAt)requireMesaWorkspace().then(space=>{
    if(space.role!=='responsavel')return;
    const share=actionButton('Adicionar à grade da prévia',async()=>{
      share.disabled=true;
      try{
        await libraryCopyToPreview(current.id);
        draftManager.status.textContent='Rascunho disponível na grade da prévia.';
      }catch(error){
        draftManager.status.textContent=error.status===409?'Este rascunho já está na grade da prévia.':error.message;
        share.disabled=false;
      }
    });
    active.append(share);
  }).catch(()=>{});
  const history=node('section','','mesa-approval-section');
  history.append(node('h3','Versões anteriores'));
  if(!versions.length)history.append(node('p','O histórico começa com a próxima alteração salva.','mesa-team-muted'));
  for(const version of versions){
    const row=node('div','','mesa-team-row');
    row.append(node('span',draftCaption(version)+' · '+draftDate.format(version.updatedAt)));
    if(!current.archivedAt){
      const restore=actionButton('Restaurar versão',()=>change('restore',version.etag,restore));
      restore.setAttribute('aria-label','Restaurar versão '+version.etag+' · '+draftCaption(version));
      row.append(restore);
    }
    history.append(row);
  }
  draftManager.body.replaceChildren(active,history);
}

function portfolioRow(project) {
  const row = node('article','','portfolio-row');
  const cover = project.slides.find(slide => slide.file===project.cover);
  const visuals=new Map(project.slides.filter(slide=>slide.type==='image'&&!slide.missing&&!slide.sync_error)
    .map(slide=>[slide.file,slide]));
  const listed=[...visuals.values()].filter(slide=>slide.included!==false).map(slide=>slide.file);
  const configured=project.cover_mode==='sequence'?(project.cover_sequence??[]):[cover?.file];
  const files=new Set([...configured,...listed]);
  const sources=[];
  for (const file of files) {
    const image=visuals.get(file);
    if(!image)continue;
    try{
      sources.push(image.asset_key?assetURL(image.asset_key):
        '/mesa-media/'+[project.folder,...(image.thumbnail || image.display_file || image.file).split('/')].map(encodeURIComponent).join('/'));
    }catch{}
  }
  const preview=node('span','','portfolio-cover');
  const empty=node('span','Sem imagem de prévia','portfolio-cover-empty');
  const image=node('img');
  image.alt='';
  image.loading='lazy';
  const tryImage=()=>{
    const source=sources.shift();
    if(source)image.src=source;
    else preview.replaceChildren(empty);
  };
  image.addEventListener('error',tryImage);
  preview.append(image);
  tryImage();
  const details = node('div');
  details.className='portfolio-card-copy';
  details.append(node('h2',project.title),node('small',[project.category,project.year].filter(Boolean).join(' · ')));
  const edit = node('a','','portfolio-card');
  const action = node('span','Editar ficha','portfolio-card-action');
  const arrow=node('span','','mesa-icon');
  arrow.dataset.icon='next';
  arrow.setAttribute('aria-hidden','true');
  action.append(arrow);
  edit.append(preview,details,action);
  edit.href = '#portfolio/'+project.id;
  edit.setAttribute('aria-label','Editar '+project.title);
  row.append(edit);
  if(project.active===false)details.append(node('small','Oculta na prévia','index-state'));
  return row;
}

function searchText(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');
}

function drawCatalog() {
  const term=searchText(projectSearch.value.trim());
  const category=projectCategory.value;
  const list = portfolioProjects.filter(project => (!category||project.category===category) &&
    [project.title,project.category].some(value=>searchText(value).includes(term)));
  get('mesa-projects').replaceChildren(...list.map(portfolioRow));
  get('mesa-portfolio-status').textContent = list.length ? list.length+(list.length===1?' obra':' obras') : 'Nenhuma obra encontrada.';
}

function loadCatalog() {
  if (catalogLoad) return;
  get('mesa-portfolio-status').textContent = 'Abrindo obras…';
  catalogLoad = fetch('/mesa-api/portfolio/state').then(async response=>{
    if (!response.ok) throw Error();
    const {state}=await response.json();
    portfolioProjects=state.projects;
    const category=projectCategory.value;
    const available=[...new Set(portfolioProjects.map(project=>project.category))];
    projectCategory.replaceChildren(new Option('Todas as categorias',''),...available.map(name=>new Option(name,name)));
    if(available.includes(category))projectCategory.value=category;
    drawCatalog();
  }).catch(()=>{ get('mesa-portfolio-status').textContent = 'Não foi possível abrir as obras. Recarregue a página.'; })
    .finally(()=>{ catalogLoad = undefined; });
}
projectSearch.addEventListener('input',drawCatalog);
projectCategory.addEventListener('change',drawCatalog);

function post(screen,data) {
  frames.get(screen)?.contentWindow.postMessage(data,location.origin);
}

function forwardMatrixVideo(){
  get('mesa-matrix-ready').hidden=!pendingMatrixVideo;
  if(pendingMatrixVideo&&compositionReady&&route().screen==='montar')
    post('montar',{type:'mesa:matrix-video-ready',key:pendingMatrixVideo,ink:pendingMatrixInk});
}

async function receiveMatrixVideo({request,video,ink}){
  if(typeof request!=='string'||route().screen!=='matriz')return;
  const respond=error=>post('matriz',{type:'mesa:matrix-video-result',request,error});
  if(matrixUpload){respond('Aguarde o envio anterior terminar.');return;}
  if(!(video instanceof Blob)||video.type!=='video/mp4'||!video.size||video.size>8*1024*1024){
    respond('A animação precisa ser um MP4 de até 8 MB.');return;
  }
  matrixUpload=true;
  try{
    await requireMesaWorkspace();
    const signal=AbortSignal.timeout(50000);
    const session=await fetch('/mesa-api/acervo',{signal});
    if(!session.ok)throw Error('Não foi possível abrir o acervo da Mesa.');
    await session.body?.cancel();
    const response=await fetch('/mesa-api/acervo/upload?type=video',{
      method:'POST',signal,headers:{'Content-Type':'video/mp4','X-Mesa-File-Name':encodeURIComponent(matrixVideoName+'.mp4')},body:video,
    });
    const {key,error}=await response.json();
    if(!response.ok||!libraryVideoURL(key))throw Error(error||'Não foi possível guardar a animação na Mesa.');
    pendingMatrixVideo=key;
    pendingMatrixInk=ink===true;
    try{sessionStorage.setItem(matrixVideoKey,(pendingMatrixInk?'ink:':'')+key);}catch{/* O vídeo permanece disponível nesta aba. */}
    respond();
    if(route().screen==='matriz')location.hash='montar';
    else forwardMatrixVideo();
  }catch(error){respond(error.name==='TimeoutError'?'O envio demorou demais. Tente novamente.':error.message);}
  finally{matrixUpload=false;}
}

function forwardPortfolio() {
  if (!portfolioReady || !pendingPortfolio) return;
  post('obra',{type:'mesa:select-portfolio',...pendingPortfolio});
  pendingPortfolio = undefined;
}

function forwardCreation() {
  if (!compositionReady || !pendingCreation) return;
  post('montar',pendingCreation);
  pendingCreation = undefined;
}

function drawStarter() {
  const names=['Capa','Introdução'];
  get('starter-sequence').replaceChildren(...names.map((name,index)=>{
    const card=node('div','','starter-page');
    const title=node('strong',index?'Introdução':draftName.value.trim()||'Título do projeto');
    if(!index)title.id='starter-project-title';
    card.append(title,node('small',name));
    return card;
  }));
}
draftName.addEventListener('input',()=>{get('starter-project-title').textContent=draftName.value.trim()||'Título do projeto';});

function prepareDraftFrame() {
  const frame=frameFor('montar');
  frame.hidden=false;
  frame.inert=true;
  frame.classList.add('preloading');
}
function forwardDraft() {
  if(!compositionReady||!pendingDraft||pendingDraft.sent)return;
  pendingDraft.sent=true;
  clearTimeout(pendingDraft.timer);
  const {request,name,chapter4}=pendingDraft;
  post('montar',{type:'mesa:new-draft',request,name,chapter4});
}
function finishDraft(error,id) {
  if(!pendingDraft)return;
  clearTimeout(pendingDraft.timer);
  pendingDraft=undefined;
  get('start-draft').disabled=draftName.disabled=false;
  get('draft-feedback').textContent=error||'';
  const frame=frames.get('montar');
  if(frame){frame.inert=false;frame.classList.remove('preloading');frame.hidden=route().screen!=='montar';}
  if(!error){
    draftForm.reset();
    if(route().screen==='nova')location.hash='montar/rascunho/'+id;
    else if(route().screen==='montar-inicio')showDrafts('montar-inicio');
  }
}
draftForm.addEventListener('submit',event=>{
  event.preventDefault();
  const name=draftName.value.trim();
  if(!name||pendingDraft)return;
  pendingDraft={name,chapter4:route().action?.chapter4===true,request:crypto.randomUUID(),timer:setTimeout(()=>finishDraft('Montar demorou para abrir. Tente novamente.'),45_000)};
  draftName.disabled=get('start-draft').disabled=true;
  get('draft-feedback').textContent='Criando rascunho…';
  prepareDraftFrame();
  forwardDraft();
});

function setContext(screen,action) {
  const back = get('mesa-back'), label = get('mesa-back-label'), detail = get('mesa-detailbar');
  const review=get('mesa-context-review');
  const target=screen==='obra'&&action?.id?'work:'+action.id:chapterReviewTargets[screen];
  review.hidden=!target;
  review.dataset.mesaApprovals=screen==='obra'?'portfolio':'site';
  review.dataset.reviewTarget=target||'';
  const editorReview=frames.get(screen)?.contentDocument?.getElementById('mesa-editor-review');
  if(editorReview)editorReview.hidden=!target;
  detail.hidden=screen!=='nova';
  if (screen==='nova') {
    back.href=action?.chapter4?'#site/capitulo-4':'#montar';
    label.textContent=action?.chapter4?'Capítulo 4':'Montar';
    get('mesa-destination').textContent='Nova apresentação';
    return;
  }
}

function render(event) {
  renderScreen(event,route());
}

function renderScreen(event,{area,screen,action}) {
  draftPreviewObserver.disconnect();
  const previousFocus = document.activeElement;
  shownHash=location.hash;
  if (tools[screen]) {
    frameFor(screen);
    document.body.dataset.workspace = screen;
  } else delete document.body.dataset.workspace;
  for (const [name,section] of Object.entries(screens)) section.hidden = name!==screen;
  for (const [name,frame] of frames) frame.hidden = name!==screen;
  if ((pendingDraft||pendingWork) && screen!=='montar') prepareDraftFrame();
  if (screen==='nova') {
    get('creation-title').textContent=action?.chapter4?'Nova apresentação do Capítulo 4':'Nova apresentação';
    drawStarter();
  }
  for (const link of document.querySelectorAll('.mesa-nav a')) {
    if (link.hash==='#'+area) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  setContext(screen,action);
  document.title = (tools[screen]?.title || ({site:'Capítulos do site',chapter4:'Apresentações do Capítulo 4',portfolio:'Obras do Portfólio'})[screen] || 'Mesa Unificada')+' · LABMATTAR';
  window.scrollTo(0,0);
  if(event && previousFocus?.closest('[hidden]')){
    const heading=screens[screen]?.querySelector('h1');
    if(heading)heading.tabIndex=-1;
    (heading||frames.get(screen))?.focus({preventScroll:true});
  }
  pendingPortfolio = screen==='obra' ? action : undefined;
  pendingCreation = screen==='montar' ? action : undefined;
  forwardPortfolio();
  forwardCreation();
  forwardMatrixVideo();
  if (screen==='inicio'||screen==='montar-inicio'||screen==='chapter4') showDrafts(screen,{sync:screen!=='chapter4'});
  if (screen==='portfolio') loadCatalog();
}

function forwardImage() {
  if (!pendingImage || !compositionReady) return;
  post('montar',pendingImage);
  pendingImage = null;
}

function finishModel(error,id) {
  if (!pendingModel) return;
  const {request,timer} = pendingModel;
  pendingModel = undefined;
  clearTimeout(timer);
  post('acervo',{type:'mesa:model-result',request,error});
  if (location.hash!=='#montar/editar') return;
  if (error) location.hash = 'acervo';
  else if (/^project-[a-z0-9-]+$/i.test(id || '')) {
    shownHash='#montar/rascunho/'+id;
    history.replaceState(null,'',shownHash);
  }
}

function forwardModel() {
  if (!pendingModel || !compositionReady || pendingModel.sent) return;
  const {id,name,request} = pendingModel;
  clearTimeout(pendingModel.timer);
  pendingModel.sent = true;
  post('montar',{type:'mesa:create-from-model',id,name,request});
}

function forwardWork() {
  if (!compositionReady || !pendingWork || pendingWork.sent) return;
  pendingWork.sent=true;
  post('montar',{type:'mesa:create-from-work',request:pendingWork.request,payload:pendingWork.payload});
}

function finishWork(error,id) {
  const {request,timer,payload} = pendingWork;
  pendingWork=null;
  clearTimeout(timer);
  post('obra',{type:'mesa:work-result',request,error});
  const active=route();
  const frame=frames.get('montar');
  frame.inert=false;
  frame.classList.remove('preloading');
  frame.hidden=active.screen!=='montar';
  if (!error && active.screen==='obra' && active.action?.id===payload.project.id) {
    location.hash='montar/rascunho/'+id;
  } else if (!error && active.screen==='montar-inicio') showDrafts('montar-inicio');
}

window.addEventListener('message',event=>{
  if (event.origin!==location.origin) return;
  const data = event.data;
  if(event.source===frames.get('matriz')?.contentWindow&&data?.type==='mesa:matrix-video'){
    void receiveMatrixVideo(data);
    return;
  }
  if (event.source===frames.get('acervo')?.contentWindow && data?.type==='mesa:create-from-model') {
    const {id,name,request} = data;
    if (pendingModel || !findModel(id) || typeof name!=='string' || !name.trim() || name.length>120 || typeof request!=='string') return;
    pendingModel = {id,name:name.trim(),request,timer:setTimeout(()=>finishModel('Montar demorou para abrir. Tente novamente.'),45_000)};
    location.hash = 'montar/editar';
    forwardModel();
  }
  if (event.source===frames.get('obra')?.contentWindow) {
    if (data?.type==='mesa:portfolio-ready') {
      portfolioReady = true;
      forwardPortfolio();
    }
    if (data?.type==='mesa:portfolio-opened' && route().screen==='obra' && /^[a-z0-9][a-z0-9-]{0,110}$/.test(data.id)) {
      history.replaceState(null,'','#portfolio/'+data.id);
      setContext('obra',{id:data.id});
    }
    if (data?.type==='mesa:compose-image' && typeof data.url==='string' && data.url.startsWith('/mesa-media/')) {
      pendingImage = data;
      location.hash = 'montar/editar';
      forwardImage();
    }
    if (data?.type==='mesa:create-from-work' && !pendingWork && !pendingDraft && !pendingModel &&
      typeof data.request==='string' && route().action?.id===data.payload?.project?.id && route().screen==='obra') {
      pendingWork={request:data.request,payload:data.payload,timer:setTimeout(()=>finishWork('Montar demorou para abrir. Tente novamente.'),60_000)};
      prepareDraftFrame();
      forwardWork();
    }
  }
  if (event.source===frames.get('montar')?.contentWindow) {
    if (data?.type==='mesa:composition-ready') {
      compositionReady = true;
      forwardImage();
      forwardModel();
      forwardCreation();
      forwardDraft();
      forwardWork();
      forwardMatrixVideo();
    }
    if(data?.type==='mesa:matrix-video-used'&&data.key===pendingMatrixVideo){
      pendingMatrixVideo=undefined;
      try{sessionStorage.removeItem(matrixVideoKey);}catch{/* A transferência foi encerrada. */}
      forwardMatrixVideo();
    }
    if (data?.type==='mesa:model-result' && pendingModel?.request===data.request) finishModel(data.error,data.id);
    if (data?.type==='mesa:draft-result' && pendingDraft?.request===data.request) finishDraft(data.error,data.id);
    if (data?.type==='mesa:work-result' && pendingWork?.request===data.request) finishWork(data.error,data.id);
  }
});

function reportMontarExitError(error){
  const status=frames.get('montar')?.contentDocument?.getElementById('saveState');
  if(status)status.textContent=error.message;
}
document.addEventListener('click',event=>{
  if(document.body.dataset.workspace!=='montar'||event.defaultPrevented||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest('a[href]');
  if(!link||(link.target&&link.target!=='_self'))return;
  const url=new URL(link.href);
  if(url.origin!==location.origin||url.pathname!==location.pathname||url.search!==location.search||!url.hash||url.hash===location.hash)return;
  event.preventDefault();
  window.confirmMontarExit().then(allowed=>{if(allowed)location.hash=url.hash;}).catch(reportMontarExitError);
});
window.addEventListener('hashchange',async event=>{
  if(navigating)return;
  if(document.body.dataset.workspace==='montar'&&shownHash!==location.hash){
    navigating=true;
    try{
      if(!await window.confirmMontarExit()){
        history.replaceState(history.state,'',shownHash||location.pathname);
        return;
      }
    }catch(error){
      history.replaceState(history.state,'',shownHash||location.pathname);
      reportMontarExitError(error);
      return;
    }finally{navigating=false;}
  }
  render(event);
});
window.addEventListener('beforeunload',event=>{
  if(document.body.dataset.workspace==='montar'&&openDesk()?.hasUnsavedChanges()){
    event.preventDefault();event.returnValue='';
  }
});
installMesaTeam();
const top = document.querySelector('.mesa-top');
const topSize=new ResizeObserver(()=>document.documentElement.style.setProperty('--mesa-top-height',top.offsetHeight+'px'));
topSize.observe(top);
render();
