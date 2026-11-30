import { findModel } from '/mesa-editor/modelos-data.mjs';
import { libraryAccount, libraryList } from '/lab-project-library.mjs';
import { installMesaTeam } from './team.mjs';
import { assetURL } from '/mesa-editor/acervo-reference.mjs';

const get = id => document.getElementById(id);
const workspaces = get('mesa-workspaces');
const screens = {inicio:get('mesa-inicio'),site:get('mesa-site'),portfolio:get('mesa-portfolio'),
  'montar-inicio':get('mesa-montar'),nova:get('mesa-nova')};
const tools = {
  acervo:{src:'/mesa-editor/acervo.html',title:'Acervo de modelos'},
  obra:{src:'/mesa-editor/portfolio.html',title:'Editor do Portfólio',style:'aleteia'},
  montar:{src:'/montar.html?modelo=aleteia&mesa=1#laboratorio',title:'Laboratório de Composição',style:'apresentacao'},
  capitulo:{src:'/mesa-editor/chapter.html',title:'Editor de Como trabalhamos'},
  contato:{src:'/mesa-editor/contact.html',title:'Editor de Contato'},
  gastro:{src:'/mesa-editor/site-chapter.html?chapter=gastro',title:'Editor de Gastroperformance'},
  convite:{src:'/mesa-editor/site-chapter.html?chapter=convite',title:'Editor de Apresentação por convite'},
};
const frames = new Map();
let compositionReady = false, portfolioReady = false;
let pendingImage, pendingModel, pendingCreation, pendingDraft, pendingPortfolio, pendingWork;
let portfolioProjects = [], catalogLoad;
const projectSearch = get('mesa-project-search');
const draftForm = get('mesa-create-draft'), draftName = get('draft-name');
const references = new Set(['aleteia','poiesis','cada-corpo-abre-um-mundo']);
let starterKind;

function route() {
  const [place,arg,id] = location.hash.slice(1).split('/');
  switch (place) {
    case 'acervo': return {area:'acervo',screen:'acervo'};
    case 'montar':
      if(arg==='nova')return {area:'montar',screen:'nova',kind:id==='pagina'?'page':'presentation'};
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
    case 'site': return {area:'site',screen:({'como-trabalhamos':'capitulo',contato:'contato',gastroperformance:'gastro','apresentacao-por-convite':'convite'})[arg]||'site'};
    default: return {area:'inicio',screen:'inicio'};
  }
}

function styleTool(frame,screen) {
  const tool = tools[screen];
  const doc = frame.contentDocument;
  if (!doc?.body || new URL(doc.URL).origin !== location.origin || doc.body.dataset.mesaControls!==undefined) return;
  if (tool.style) doc.body.dataset.mesaTool = tool.style;
  doc.body.dataset.mesaControls = '';
  for (const name of tool.style ? ['mesa-tools','mesa-controls'] : ['mesa-controls']) {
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
  if (frames.has(screen)) return frames.get(screen);
  const frame = document.createElement('iframe');
  frame.title = tools[screen].title;
  frame.src = tools[screen].src;
  frame.allow = 'fullscreen';
  frame.addEventListener('load', () => styleTool(frame,screen));
  frames.set(screen,frame);
  workspaces.append(frame);
  return frame;
}

async function showDrafts(screen) {
  try {
    const records = await libraryList();
    const account=await libraryAccount();
    const drafts = records.filter(record => /^project-[a-z0-9-]+$/i.test(record.id)).sort((a,b) => b.updatedAt-a.updatedAt);
    if(screen==='montar-inicio'){
      const entries = drafts.map(draft=>{
        const link=node('a','','creation-row'), title=node('div');
        const length=draft.count??draft.document.pages.length;
        title.append(node('strong',draft.name),node('small',length+(length===1?' página':' páginas')+(draft.updatedBy?' · '+draft.updatedBy:'')));
        link.href='#montar/rascunho/'+draft.id;
        const arrow=node('span','','mesa-icon');
        arrow.dataset.icon='next';
        arrow.setAttribute('aria-hidden','true');
        link.append(title,arrow);
        return link;
      });
      get('drafts-title').textContent=account?'Rascunhos do espaço':'Rascunhos';
      get('montar-drafts').replaceChildren(...(entries.length?entries:[node('p',account?'Nenhum rascunho no espaço.':'Nenhum rascunho neste navegador.','creation-empty')]));
      return;
    }
    const latest = drafts[0];
    if (!latest) return;
    get('resume-project-name').textContent = latest.name;
    get('resume-project-meta').textContent = latest.shared?'Montar · Rascunho compartilhado':'Montar · Rascunho neste navegador';
    get('resume-montar').href = '#montar/rascunho/'+latest.id;
  } catch {}
}

function node(tag,text,className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function portfolioRow(project) {
  const row = node('article','','portfolio-row');
  const cover = project.slides.find(slide => slide.file===project.cover);
  let preview = node('span','','portfolio-cover');
  if (cover?.type==='image') {
    try {
      const src = cover.asset_key ? assetURL(cover.asset_key) :
        '/mesa-media/'+[project.folder,...(cover.thumbnail || cover.display_file || cover.file).split('/')].map(encodeURIComponent).join('/');
      preview = node('img','','portfolio-cover');
      preview.src = src;
      preview.alt = '';
      preview.loading = 'lazy';
    } catch {}
  }
  const details = node('div');
  details.append(node('strong',project.title),node('small',[project.category,project.year].filter(Boolean).join(' · ')));
  const edit = node('a','Editar obra','index-action');
  edit.href = '#portfolio/'+project.id;
  edit.setAttribute('aria-label','Editar '+project.title);
  row.append(preview,details,node('span',project.active===false?'Oculta na prévia':'Visível na prévia','index-state'),edit);
  return row;
}

function drawCatalog() {
  const term = projectSearch.value.trim().toLocaleLowerCase('pt-BR');
  const list = portfolioProjects.filter(project => [project.title,project.category].some(value=>value.toLocaleLowerCase('pt-BR').includes(term)));
  get('mesa-projects').replaceChildren(...list.map(portfolioRow));
  get('mesa-portfolio-status').textContent = list.length ? list.length+(list.length===1?' obra':' obras') : 'Nenhuma obra encontrada.';
}

function loadCatalog() {
  if (catalogLoad) return;
  get('mesa-portfolio-status').textContent = 'Abrindo obras…';
  catalogLoad = fetch('/mesa-api/portfolio/state').then(async response=>{
    if (!response.ok) throw Error();
    portfolioProjects = (await response.json()).state.projects;
    drawCatalog();
  }).catch(()=>{ get('mesa-portfolio-status').textContent = 'Não foi possível abrir as obras. Recarregue a página.'; })
    .finally(()=>{ catalogLoad = undefined; });
}
projectSearch.addEventListener('input',drawCatalog);

function post(screen,data) {
  frames.get(screen)?.contentWindow.postMessage(data,location.origin);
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

function drawStarter(kind) {
  if(starterKind!==kind){draftForm.reset();get('draft-feedback').textContent='';}
  starterKind=kind;
  get('creation-title').textContent=kind==='page'?'Nova página':'Nova apresentação';
  const names=kind==='page'?['Página']:['Capa','Introdução'];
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
  const {request,name,kind}=pendingDraft;
  post('montar',{type:'mesa:new-draft',request,name,kind});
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
  pendingDraft={name,kind:starterKind,request:crypto.randomUUID(),timer:setTimeout(()=>finishDraft('Montar demorou para abrir. Tente novamente.'),45_000)};
  draftName.disabled=get('start-draft').disabled=true;
  get('draft-feedback').textContent='Criando rascunho…';
  prepareDraftFrame();
  forwardDraft();
});

function setContext(screen) {
  const back = get('mesa-back'), label = get('mesa-back-label'), detail = get('mesa-detailbar');
  detail.hidden = !['obra','capitulo','contato','gastro','convite','montar','nova'].includes(screen);
  if (detail.hidden) return;
  if (screen==='montar'||screen==='nova') {
    back.href='#montar';label.textContent='Criações';get('mesa-destination').textContent=screen==='montar'?'Edição':'Nova criação';
    return;
  }
  const portfolio = screen==='obra';
  back.href = portfolio?'#portfolio':'#site';
  label.textContent = portfolio?'Obras do Portfólio':'Capítulos do site';
  get('mesa-destination').textContent = portfolio?'Ficha e galeria':({gastro:'Capítulo 01',capitulo:'Capítulo 03',convite:'Capítulo 04',contato:'Capítulo 05'})[screen]||'';
}

function render(event) {
  const previousFocus = document.activeElement;
  const {area,screen,action,kind} = route();
  if (tools[screen]) {
    frameFor(screen);
    document.body.dataset.workspace = screen;
  } else delete document.body.dataset.workspace;
  for (const [name,section] of Object.entries(screens)) section.hidden = name!==screen;
  for (const [name,frame] of frames) frame.hidden = name!==screen;
  if ((pendingDraft||pendingWork) && screen!=='montar') prepareDraftFrame();
  if (screen==='nova') drawStarter(kind);
  for (const link of document.querySelectorAll('.mesa-nav a')) {
    if (link.hash==='#'+area) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  setContext(screen);
  document.title = (tools[screen]?.title || ({site:'Capítulos do site',portfolio:'Obras do Portfólio'})[screen] || 'Mesa Unificada')+' · LABMATTAR';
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
  if (screen==='inicio'||screen==='montar-inicio') showDrafts(screen);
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
  else if (/^project-[a-z0-9-]+$/i.test(id || '')) history.replaceState(null,'','#montar/rascunho/'+id);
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
    }
    if (data?.type==='mesa:model-result' && pendingModel?.request===data.request) finishModel(data.error,data.id);
    if (data?.type==='mesa:draft-result' && pendingDraft?.request===data.request) finishDraft(data.error,data.id);
    if (data?.type==='mesa:work-result' && pendingWork?.request===data.request) finishWork(data.error,data.id);
  }
});

window.addEventListener('hashchange',render);
installMesaTeam();
const top = document.querySelector('.mesa-top');
new ResizeObserver(()=>document.documentElement.style.setProperty('--mesa-top-height',top.offsetHeight+'px')).observe(top);
render();
