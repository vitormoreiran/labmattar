import { DurableObject } from 'cloudflare:workers';
import { examples } from './mesa-editor-fixtures.mjs';
import native from './mesa-native-seed.mjs';
import { chapterAssetPath } from './mesa-capitulo-3-runtime.mjs';
import { reviewLifetime, reviewMissing, reviewToken } from './mesa-review-store.mjs';
import { getMesaAccount, routeMesaAccount } from './mesa-account-worker.mjs';
import { MesaWorkspace, sharedDraftLimit } from './mesa-workspace-data.mjs';

const COOKIE = '__Host-labmattar-mesa';
const GUEST_COOKIE = '__Host-labmattar-guest';
const PREVIEW_DRAFTS = 'preview:montar';
const guestSession = request=>request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-labmattar-guest=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:;|$)/)?.[1];
const legacySession = request=>request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-labmattar-mesa=([0-9a-f-]{36})(?:;|$)/)?.[1];
const MAX_JSON = 900_000;
const MEDIA_LIMIT = 12 * 1024 * 1024;
const SESSION_LIMIT = 36 * 1024 * 1024;
const CHAPTER_SESSION_LIMIT = 72 * 1024 * 1024;
const chapterLimits = { image:8 * 1024 * 1024, video:24 * 1024 * 1024 };
const videoTypes = new Map([['video/mp4','mp4'],['video/webm','webm']]);
const DAY = 86_400;
const imageTypes = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['image/avif', 'avif']]);
const seedMedia = new Map(examples.project.gallery.map(img => [`01-aleteia/${img.file}`, img.path]));
const siteMedia = new Map(native.assets);
for (const [key,path] of native.assets) if(key.startsWith('aleteia/')) siteMedia.set(key.replace(/^aleteia\//,'01-aleteia/'),path);
const extMime={jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',png:'image/png',mp4:'video/mp4',webm:'video/webm'};
const editorialScopes=['chapter','contact','gastro','invitation-copy'];
const error = (message, status = 400) => Object.assign(new Error(message), { status });
const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const safeKey = key => typeof key === 'string' && /^[\w.-]+(?:\/[\w.-]+)*$/.test(key) && !key.split('/').some(part => part === '.' || part === '..');
const text = (value, max) => typeof value === 'string' && value.length <= max;
const chapterMediaKey = /^chapter\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif|mp4|webm)$/;
const libraryMediaKey = /^acervo\/[a-f0-9]{64}\.(?:jpg|png|webp|avif|mp4|webm)$/;
const blockId = /^bloco-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const chapterLanguages = ['pt','en','es'];
const gap = value => Number.isInteger(value) && value >= 0 && value <= 192;
const reviewProject = /^(?:project-[a-z0-9-]{1,110}|reference:[a-z0-9-]{1,110})$/;
const inviteCookie='__Host-labmattar-invite';

function inviteStore(env,id){return env.MESA_REVIEW.get(env.MESA_REVIEW.idFromName('invite:'+id));}
async function inviteId(code){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)));
  const hash=Array.from(bytes.subarray(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
  return hash.replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
}
async function inviteDetails(env,id){
  if(!env.MESA_REVIEW||!reviewToken.test(id))return null;
  const response=await inviteStore(env,id).fetch('https://review.invalid/invitation');
  return response.ok?response.json():null;
}

function matchesMedia(bytes,mime) {
  const start = (...signature) => signature.every((value,index) => bytes[index] === value);
  const tag = (at,name) => [...name].every((char,index) => bytes[at+index] === char.charCodeAt(0));
  if (mime === 'image/jpeg') return start(255,216,255);
  if (mime === 'image/png') return start(137,80,78,71,13,10,26,10);
  if (mime === 'image/webp') return tag(0,'RIFF') && tag(8,'WEBP');
  if (mime === 'image/avif') return tag(4,'ftyp') && Array.from({length:12},(_,index)=>8+index*4).some(at=>tag(at,'avif') || tag(at,'avis'));
  if (mime === 'video/mp4') return tag(4,'ftyp');
  return mime === 'video/webm' && start(26,69,223,163);
}

function byteRange(range,size) {
  if (!range) return { start:0,end:size-1 };
  const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!parts || (!parts[1] && !parts[2])) return null;
  if (!parts[1]) return Number(parts[2]) > 0 ? {start:Math.max(0,size-Number(parts[2])),end:size-1} : null;
  const start = Number(parts[1]), end = parts[2] ? Math.min(size-1,Number(parts[2])) : size-1;
  return start <= end ? {start,end} : null;
}

async function rangeVideo(response,request) {
  if(!response.ok||response.status===206)return response;
  const headers=new Headers(response.headers);
  headers.set('Accept-Ranges','bytes');
  const range=request.method==='GET'?request.headers.get('Range'):null;
  if(!range)return new Response(response.body,{status:response.status,headers});
  let size=Number(headers.get('Content-Length')),bytes;
  if(!Number.isSafeInteger(size)||size<1){
    bytes=new Uint8Array(await response.arrayBuffer());
    size=bytes.length;
  }
  const position=size?byteRange(range,size):null;
  if(!position){
    if(!bytes)await response.body?.cancel();
    headers.set('Content-Range','bytes */'+size);
    headers.set('Content-Length','0');
    return new Response(null,{status:416,headers});
  }
  const {start,end}=position;
  headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);
  headers.set('Content-Length',String(end-start+1));
  headers.delete('Content-Encoding');
  if(bytes)return new Response(bytes.subarray(start,end+1),{status:206,headers});
  const reader=response.body.getReader();
  let offset=0;
  const body=new ReadableStream({
    async pull(controller){
      for(;;){
        const {value,done}=await reader.read();
        if(done){controller.close();return;}
        const first=Math.max(0,start-offset),last=Math.min(value.length,end-offset+1);
        offset+=value.length;
        if(last<=first)continue;
        controller.enqueue(value.subarray(first,last));
        if(offset>end){
          controller.close();
          await reader.cancel().catch(()=>{});
        }
        return;
      }
    },
    cancel(reason){return reader.cancel(reason);},
  });
  return new Response(body,{status:206,headers});
}

function seed(scope) {
  if (scope === 'chapter') return structuredClone(examples.chapter);
  if (scope === 'contact') return structuredClone(examples.contact);
  if (scope==='gastro') return structuredClone(native.gastro);
  if (scope==='invitation-copy') return structuredClone(native.invitation);
  return {version:1,catalog:2,project_categories:native.categories.map(item=>item.name),site_categories:native.categories,projects:structuredClone(native.projects)};
}

function expandPortfolio(state) {
  if(state.catalog===2) {
    const current={...state,site_categories:native.categories};
    const restored=native.projects.find(project=>project.id==='cada-corpo-abre-um-mundo-7fd88076');
    if(!restored)return current;
    const position=state.projects.findIndex(project=>project.id===restored.id);
    if(position>=0){
      const project=state.projects[position];
      if(project.site_kicker!==undefined)return current;
      const projects=[...state.projects];
      projects[position]=restoreCadaCorpoComposition(project,restored);
      return {...current,projects};
    }
    const projects=[...state.projects];
    const anchor=projects.findIndex(project=>project.id==='poiesis');
    projects.splice(anchor<0?projects.length:anchor+1,0,structuredClone(restored));
    return {...current,projects,project_categories:[...new Set([...(state.project_categories||[]),restored.category])]};
  }
  const base=seed('portfolio');
  const projects=[...state.projects];
  for(const project of base.projects) {
    const old=projects.find(item=>item.id===project.id);
    if(!old) projects.push(project);
    else if(old.id==='aleteia') {
      const numbers=new Set(old.slides.map(item=>/^aleteia-(\d+)\.webp$/.exec(item.file)?.[1]).filter(Boolean));
      const extra=project.slides.filter(item=>!numbers.has(/\/(\d+)\.jpe?g$/.exec(siteMedia.get('aleteia/'+item.file)||'')?.[1]?.slice(-2)));
      const existing=new Set(old.slides.map(item=>item.id));
      old.slides.push(...extra.filter(item=>!existing.has(item.id)));
    }
  }
  return {...state,catalog:2,projects,site_categories:base.site_categories,project_categories:[...new Set([...(state.project_categories||[]),...base.project_categories])]};
}

function restoreCadaCorpoComposition(project,restored) {
  const updated={...project,site_kicker:restored.site_kicker};
  // Older offline builds offered the preserved photos in filename order.
  const photos=restored.slides.filter(slide=>slide.type==='image'&&slide.included)
    .map(slide=>[slide.file,siteMedia.get(restored.folder+'/'+slide.file)])
    .sort((a,b)=>a[1].localeCompare(b[1]));
  const hasFallbackOrder=photos.length>0&&project.slides.length===photos.length
    &&project.slides.every((slide,index)=>slide.file===photos[index][0]);
  if(!hasFallbackOrder)return updated;
  const previous=new Map(project.slides.map(slide=>[slide.file,slide]));
  updated.slides=restored.slides.map(slide=>previous.get(slide.file)||structuredClone(slide));
  if(project.cover===photos[0][0]&&project.cover_mode!=='sequence')updated.cover=restored.cover;
  if(!project.year)updated.year=restored.year;
  return updated;
}

function validateNativeCopy(state,scope) {
  const document=seed(scope);
  const invalid=()=>{throw error('Revise os campos em português, inglês e espanhol.');};
  function copy(target,input) {
    if(!input||typeof input!=='object')invalid();
    for(const [key,value] of Object.entries(target)){
      const next=input[key];
      if(Array.isArray(value)){
        if(!Array.isArray(next)||next.length>20||next.some(line=>!text(line,2600)))invalid();
        target[key]=next.map(line=>line.trim()).filter(Boolean);
      }else if(typeof value==='object')copy(value,next);
      else {
        const limit=['summary','intro','feedback'].includes(key)?900:220;
        if(!text(next,limit)||!next.trim())invalid();
        target[key]=next.trim();
      }
    }
  }
  copy(document,state);
  return document;
}

async function readJSON(request,limit=MAX_JSON) {
  const reader = request.body?.getReader();
  if (!reader) throw error('Conteúdo ausente.');
  const decoder = new TextDecoder();
  let buffer = '', length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw error('O documento excede o limite da prévia.', 413);
    }
    buffer += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(buffer + decoder.decode()); }
  catch { throw error('Conteúdo inválido.'); }
}

export async function routeMesa(request, env) {
  const url = new URL(request.url);
  const accountResponse=await routeMesaAccount(request,env);
  if(accountResponse)return accountResponse;
  const reviewRequest=()=>new Request('https://review.invalid/content',{
    method:request.method,headers:{'x-mesa-media-origin':url.origin},
  });
  if(url.pathname.startsWith('/convite/')){
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    const grant=request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-labmattar-invite=([0-9a-f-]{36})(?:;|$)/)?.[1];
    if(!grant)return reviewMissing(request.method);
    const invite=await inviteDetails(env,url.pathname.slice('/convite/'.length));
    if(!invite||invite.grant!==grant)return reviewMissing(request.method);
    const content=env.MESA_REVIEW.get(env.MESA_REVIEW.idFromName(invite.review));
    return content.fetch(reviewRequest());
  }
  if(url.pathname==='/mesa-api/invitations/open'){
    if(request.method!=='POST'||request.headers.get('origin')!==url.origin)return json({error:'Origem inválida.'},403);
    try{
      const {code}=await readJSON(request);
      const normalized=typeof code==='string'?code.trim().toLowerCase():'';
      if(!normalized.startsWith('mesa-')||!reviewToken.test(normalized.slice(5)))throw error('Confira o código do convite.',404);
      const id=await inviteId(normalized), invite=await inviteDetails(env,id);
      if(!invite)throw error('Convite indisponível. Peça um novo código.',404);
      const review=await env.MESA_REVIEW.get(env.MESA_REVIEW.idFromName(invite.review)).fetch('https://review.invalid/content',{method:'HEAD'});
      if(!review.ok)throw error('A apresentação deste convite está indisponível.',404);
      const response=json({href:'/convite/'+id});
      response.headers.set('Set-Cookie',inviteCookie+'='+invite.grant+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.max(0,Math.floor((invite.expires-Date.now())/1000)));
      return response;
    }catch(failure){return json({error:failure.status?failure.message:'Não foi possível abrir o convite.'},failure.status||500);}
  }
  if (url.pathname.startsWith('/mesa-review/')) {
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    const token = url.pathname.slice('/mesa-review/'.length);
    if (!reviewToken.test(token) || !env.MESA_REVIEW) return reviewMissing(request.method);
    const store = env.MESA_REVIEW.get(env.MESA_REVIEW.idFromName(token));
    return store.fetch(reviewRequest());
  }
  const readOnly = ['GET', 'HEAD'].includes(request.method);
  const portfolioVideo=url.pathname.startsWith('/mesa-video/');
  const mediaRoute=url.pathname.startsWith('/mesa-media/');
  if (!url.pathname.startsWith('/mesa-api/') && !mediaRoute&&!portfolioVideo) return null;
  if(portfolioVideo&&!readOnly)return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  if (readOnly && (mediaRoute||portfolioVideo)) {
    // These exact keys refer to public assets in the compiled site catalog.
    const source = siteMedia.get(url.pathname.slice((portfolioVideo?'/mesa-video/':'/mesa-media/').length));
    if (source&&(!portfolioVideo||source.endsWith('.mp4'))) {
      const headers = new Headers();
      const range = request.headers.get('Range');
      if (range) headers.set('Range', range);
      if(portfolioVideo)headers.set('Accept-Encoding','identity');
      const asset=await env.ASSETS.fetch(new Request(new URL(chapterAssetPath(source),url), {method:request.method,headers}));
      return portfolioVideo?rangeVideo(asset,request):asset;
    }
    if(portfolioVideo)return new Response(null,{status:404});
  }
  if (!env.MESA_EDITOR) return json({ error: 'Editor de prévia indisponível.' }, 503);
  if (!readOnly && request.headers.get('origin') !== url.origin) return json({ error: 'Origem inválida.' }, 403);
  let account;
  try{account=await getMesaAccount(request,env);}
  catch(failure){return json({error:failure.status?failure.message:'Contas indisponíveis na prévia.'},failure.status||503);}
  const guest=guestSession(request);
  if(url.pathname==='/mesa-api/drafts/session'){
    if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
    if(account)return json({workspace:account});
    const id=guest||legacySession(request)||crypto.randomUUID();
    const scope=env.MESA_EDITOR.idFromName(PREVIEW_DRAFTS).toString();
    const response=json({workspace:{id,space:scope,guest:true,preview:true}});
    response.headers.set('Set-Cookie',`${GUEST_COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${180 * DAY}`);
    return response;
  }
  const headers=new Headers(request.headers);
  headers.delete('x-mesa-workspace-actor');
  headers.delete('x-mesa-legacy-session');
  const legacy=legacySession(request);
  const draftRoute=/^\/mesa-api\/drafts(?:\/|$)/.test(url.pathname);
  const importRoute=/^\/mesa-api\/drafts\/project-[a-z0-9-]+\/import$/.test(url.pathname)&&request.method==='POST';
  const sharedMedia=/^\/mesa-api\/acervo(?:\/|$)/.test(url.pathname);
  const actor=value=>headers.set('x-mesa-workspace-actor',encodeURIComponent(JSON.stringify(value)));
  const editorFor=id=>env.MESA_EDITOR.get(env.MESA_EDITOR.idFromName(id));
  const fromEditor=id=>editorFor(id).fetch(new Request(request,{headers}));
  const transfer=/^\/mesa-api\/drafts\/(project-[a-z0-9-]+)\/copy-to-preview$/.exec(url.pathname);
  if(transfer&&request.method==='POST'&&(account||guest)){
    if(account&&account.role!=='responsavel')return json({error:'Somente o responsável pode copiar um rascunho deste espaço.'},403);
    const scope=account?'workspace:'+account.space:guest;
    actor({name:account?.name||'Visitante',role:account?.role||'guest'});
    const source=await editorFor(scope).fetch(new Request(new URL('/mesa-api/drafts/'+transfer[1],url),{headers}));
    if(!source.ok)return source;
    const record=await source.json();
    headers.set('x-mesa-legacy-session',scope);
    return editorFor(PREVIEW_DRAFTS).fetch(new Request(new URL('/mesa-api/drafts/'+transfer[1]+'/import',url),{
      method:'POST',headers,body:JSON.stringify({record:{id:record.id,document:record.document,source:record.source}}),
    }));
  }
  if(account){
    const id='workspace:'+account.space;
    actor({id:account.id,name:account.name,role:account.role});
    if(legacy&&importRoute)headers.set('x-mesa-legacy-session',legacy);
    const result=await fromEditor(id);
    if(!readOnly||!mediaRoute||result.status!==404||!legacy)return result;
    await result.body?.cancel();
    return fromEditor(legacy);
  }
  if(draftRoute){
    if(!guest||url.searchParams.has('mesa-versao')||url.searchParams.has('mesa-solicitacao'))return json({error:'Inicie o Montar para acessar a grade da prévia.'},401);
    actor({name:'Visitante',role:'guest'});
    if(importRoute)headers.set('x-mesa-legacy-session',guest);
    if(readOnly&&url.pathname==='/mesa-api/drafts'&&url.searchParams.get('previous')==='1')return fromEditor(guest);
    return fromEditor(PREVIEW_DRAFTS);
  }
  if(guest&&(sharedMedia||mediaRoute)){
    const result=await fromEditor(PREVIEW_DRAFTS);
    if(!readOnly||!mediaRoute||result.status!==404)return result;
    await result.body?.cancel();
  }
  if(/^\/mesa-api\/(approvals|approval-items)(\/|$)/.test(url.pathname)||url.searchParams.has('mesa-versao')||url.searchParams.has('mesa-solicitacao')||
    (!guest&&request.headers.get('cookie')?.includes('__Host-labmattar-account=')))return json({error:'Entre na sua conta para acessar este espaço.'},401);
  let id = guest||legacy;
  const fresh = !id;
  if (fresh && (!readOnly || ![...editorialScopes.map(scope=>'/mesa-api/'+scope), '/mesa-api/portfolio/state', '/mesa-api/acervo', '/mesa-api/reviews'].includes(url.pathname))) {
    return json({ error: 'Abra o Editor para iniciar a sessão de prévia.' }, 403);
  }
  if (fresh) id = crypto.randomUUID();
  const result = await fromEditor(id);
  if (!fresh || !result.ok) return result;
  const response = new Response(result.body, result);
  response.headers.set('set-cookie', `${COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${14 * DAY}`);
  return response;
}

export class MesaEditorSession extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS revisions (scope TEXT, rev INTEGER, body TEXT NOT NULL, saved_at TEXT NOT NULL, PRIMARY KEY(scope, rev));
      CREATE TABLE IF NOT EXISTS uploads (key TEXT PRIMARY KEY, mime TEXT, bytes INTEGER);
      CREATE TABLE IF NOT EXISTS media_chunks (key TEXT, part INTEGER, data BLOB, PRIMARY KEY(key, part));
      CREATE TABLE IF NOT EXISTS library_items (key TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS review_links (token TEXT PRIMARY KEY, project TEXT NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, ready INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS invitations (id TEXT PRIMARY KEY, code TEXT NOT NULL, review TEXT NOT NULL, title TEXT NOT NULL, expires INTEGER NOT NULL);`);
  }

  latest(scope) {
    const row = this.sql.exec('SELECT rev, body, saved_at FROM revisions WHERE scope=? ORDER BY rev DESC LIMIT 1', scope).toArray()[0];
    const state=row?JSON.parse(row.body):seed(scope);
    return {state:scope==='portfolio'?expandPortfolio(state):state,etag:row?String(row.rev):'0',savedAt:row?.saved_at??null};
  }

  knownMedia(folder, path) {
    return safeKey(path) && Boolean(this.mediaMime(folder+'/'+path));
  }

  mediaMime(key) {
    if (!safeKey(key)) return null;
    if(siteMedia.has(key)) return extMime[siteMedia.get(key).split('.').at(-1).toLowerCase()];
    return seedMedia.has(key) ? 'image/webp' : this.sql.exec('SELECT mime FROM uploads WHERE key=?',key).toArray()[0]?.mime;
  }

  listLibrary() {
    const items = new Map();
    const files = new Map(this.sql.exec('SELECT key, mime FROM uploads').toArray().map(row => [row.key,row.mime]));
    function item(key,name,source,alt = '') {
      const mime = siteMedia.has(key)?extMime[siteMedia.get(key).split('.').at(-1).toLowerCase()]:seedMedia.has(key)?'image/webp':files.get(key);
      if (!mime) return;
      items.set(key,{key,name,source,alt,type:imageTypes.has(mime) ? 'image' : 'video'});
    }
    for (const row of this.sql.exec('SELECT key, name, source FROM library_items ORDER BY rowid DESC LIMIT 500').toArray()) item(row.key,row.name,row.source);
    for (const img of examples.project.gallery) item('01-aleteia/'+img.file,img.file,'Aleteia',img.alt);
    for (const project of this.latest('portfolio').state.projects) {
      for (const slide of project.slides) {
        if (slide.type !== 'image' || slide.asset_key) continue;
        const key = project.folder+'/'+(slide.display_file || slide.file);
        item(key,slide.original_name || slide.file.split('/').at(-1),project.id === 'aleteia' ? 'Aleteia' : project.title,slide.alt || items.get(key)?.alt || '');
      }
    }
    for (const section of this.latest('chapter').state) {
      for (const block of section.blocks ?? []) {
        if (block.media && !items.has(block.media.key)) item(block.media.key,block.media.name,'Como trabalhamos',block.copy?.pt || '');
      }
    }
    return [...items.values()].sort((a,b) => (a.source === 'Aleteia' ? 0 : 1) - (b.source === 'Aleteia' ? 0 : 1));
  }

  validatePortfolio(state, previous, removedId) {
    if (state?.version !== 1 || !Array.isArray(state.projects) || state.projects.length < 1 || state.projects.length > 30) throw error('Catálogo inválido.');
    const ids = new Set(), slides = new Set();
    for (const p of state.projects) {
      if (!p || !/^[a-z0-9][a-z0-9-]{0,110}$/.test(p.id) || ids.has(p.id) || !safeKey(p.folder) || p.folder.includes('/') ||
          !text(p.title, 120) || !p.title.trim() || !text(p.category, 120) || !p.category.trim() || !text(p.summary, 5000) || !text(p.year, 40) ||
          !Array.isArray(p.body) || p.body.some(t => !text(t, 50_000)) || p.body.join('\n').length > 50_000 || !Array.isArray(p.slides) || p.slides.length > 200) throw error('Projeto inválido.');
      ids.add(p.id);
      const old = previous.projects.find(x => x.id === p.id);
      if (old && p.folder !== old.folder) throw error('Pasta de projeto inválida.');
      for (const slide of p.slides) {
        if (!slide || !text(slide.id, 256) || slides.has(slide.id) || !safeKey(slide.file) || !['image', 'youtube','video'].includes(slide.type) ||
            !text(slide.caption_official, 20_000) || typeof slide.included !== 'boolean') throw error('Slide inválido.');
        slides.add(slide.id);
        const prior = old?.slides.find(x => x.id === slide.id);
        if (prior && (prior.file !== slide.file || prior.type !== slide.type || prior.asset_key !== slide.asset_key)) throw error('Referência do slide foi alterada.');
        if (slide.asset_key !== undefined) {
          if (slide.type !== 'image' || slide.file !== 'acervo/'+slide.asset_key || !imageTypes.has(this.mediaMime(slide.asset_key)) ||
              slide.thumbnail || slide.display_file || slide.original_file) throw error('Imagem do acervo indisponível.');
          continue;
        }
        if (slide.type === 'youtube') {
          if (!/^[\w-]{11}$/.test(slide.youtube_id || '') || slide.file !== `youtube/${slide.youtube_id}` || slide.thumbnail || slide.display_file || slide.original_file) throw error('Vídeo inválido.');
        } else if(slide.type==='video') {
          if(!videoTypes.has(this.mediaMime(p.folder+'/'+slide.file)))throw error('Vídeo publicado indisponível.');
        } else if (['file', 'thumbnail', 'display_file', 'original_file'].some(k => slide[k] && !this.knownMedia(p.folder, slide[k]))) {
          throw error('Imagem não encontrada.');
        }
      }
      if (p.cover && !p.slides.some(slide => slide.file === p.cover)) throw error('Capa não encontrada na galeria.');
      if (p.cover_mode === 'sequence' && (!Array.isArray(p.cover_sequence) || new Set(p.cover_sequence).size !== p.cover_sequence.length || p.cover_sequence.length < 2 ||
          p.cover_sequence.some(file => !p.slides.some(s => s.type === 'image' && s.file === file)) || !Number.isInteger(p.cover_interval) || p.cover_interval < 2 || p.cover_interval > 30)) throw error('Sequência de capa inválida.');
    }
    if (!previous.projects.every(p => ids.has(p.id) && p.slides.every(s => s.id === removedId || slides.has(s.id)))) throw error('Use a ação de exclusão da galeria.');
  }

  validateContact(state) {
    const fields = [['title',100],['summary',300],['contactName',120]];
    const copy = {};
    for (const language of chapterLanguages) {
      const value = state?.copy?.[language];
      if (!value || fields.some(([field,limit]) => !text(value[field],limit)) || !value.title.trim()) {
        throw error('Revise o título, a frase e o nome do contato em cada idioma.');
      }
      copy[language] = Object.fromEntries(fields.map(([field]) => [field,value[field].trim()]));
    }
    const validPhone = value => /^\+?[0-9 ().-]+$/.test(value) && /^\d{8,15}$/.test(value.replace(/\D/g,''));
    function channels(record) {
      if (!text(record.email,254) || !text(record.phone,40)) throw error('Revise os canais de contato.');
      const email = record.email.trim(), phone = record.phone.trim();
      if (email && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) throw error('Informe um e-mail válido.');
      if (phone && !validPhone(phone)) throw error('Informe um telefone com 8 a 15 dígitos.');
      return { email, phone };
    }
    const records = state.entries ?? [];
    if (!Array.isArray(records) || records.length > 30) throw error('Use até 30 contatos e informações adicionais.');
    const ids = new Set();
    const entries = records.map(entry=>{
      if (!entry || !/^contato-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(entry.id) || ids.has(entry.id)
          || !['contact','info'].includes(entry.type)) throw error('Um dos itens do contato é inválido.');
      ids.add(entry.id);
      const entryCopy = Object.fromEntries(chapterLanguages.map(language=>{
        const value = entry.copy?.[language];
        if (!text(value?.label,120) || !text(value?.body,600)) throw error('Revise o título ou o texto das informações adicionais.');
        return [language,{label:value.label.trim(),body:value.body.trim()}];
      }));
      if (!Object.values(entryCopy).some(value=>value.label)) throw error('Dê um nome a cada contato ou informação adicionada.');
      const item = {id:entry.id,type:entry.type,copy:entryCopy};
      if (entry.type === 'contact') {
        if (!text(entry.whatsapp,40)) throw error('Revise o número do WhatsApp.');
        const whatsapp = entry.whatsapp.trim();
        if (whatsapp && (!whatsapp.startsWith('+') || !validPhone(whatsapp))) throw error('Informe o WhatsApp com +, código do país e número.');
        return {...item,...channels(entry),whatsapp};
      }
      if (!text(entry.url,1024)) throw error('Revise o link da informação.');
      const url = entry.url.trim();
      if (url) {
        const parsed = URL.parse(url);
        if (!parsed || !['http:','https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
          throw error('Use um link completo com https:// ou http://.');
        }
      }
      return {...item,url};
    });
    return { copy,...channels(state),entries };
  }

  validateChapter(state) {
    const original = examples.chapter.map(section => section.id);
    if (!Array.isArray(state) || state.length < original.length || state.length > 12 || state[0]?.id !== original[0]) throw error('Sequência do capítulo inválida.');
    const ids = new Set();
    for (const section of state) {
      const id = section?.id;
      const fixed = original.includes(id);
      if ((!fixed && !/^trecho-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) || ids.has(id)) throw error('Seção inválida.');
      ids.add(id);
      if (fixed && section.blocks !== undefined) throw error('A seção original usa a edição de parágrafos.');
      if (!fixed && section.blocks !== undefined) {
        this.validateComposedSection(section);
        continue;
      }
      let filled = false;
      for (const lang of chapterLanguages) {
        const entry = section[lang];
        if (!text(entry?.title, 140) || !Array.isArray(entry.body) || entry.body.length < 1 || entry.body.length > 12 || entry.body.some(p => !text(p, 4000))) throw error('Título ou parágrafo inválido.');
        if (!fixed && !entry.title.trim() && entry.body.every(p => !p.trim())) continue;
        if (!entry.title.trim() || entry.body.some(p => !p.trim())) throw error('Preencha o título e os parágrafos da seção.');
        filled = true;
      }
      if (!filled) throw error('Preencha uma versão da nova seção antes de salvar.');
    }
    if (original.some(id => !ids.has(id))) throw error('Sequência do capítulo inválida.');
  }

  validateComposedSection(section) {
    const { blocks, spacing } = section;
    if (!gap(spacing?.before) || !gap(spacing.after) || !Array.isArray(blocks) || !blocks.length || blocks.length > 12 ||
        chapterLanguages.some(code => !text(section[code]?.title,140) || !Array.isArray(section[code].body) || section[code].body.length !== 1 || section[code].body[0] !== '')) {
      throw error('Composição da seção inválida.');
    }
    const ids = new Set();
    for (const block of blocks) {
      if (!blockId.test(block?.id) || ids.has(block.id) || !gap(block.space) || !['text','image','video'].includes(block.type) ||
          chapterLanguages.some(code => !text(block.copy?.[code],block.type === 'text' ? 4000 : 240))) throw error('Bloco de conteúdo inválido.');
      ids.add(block.id);
      if (block.type !== 'video' && !chapterLanguages.some(code => block.copy[code].trim())) throw error('Preencha o texto do bloco.');
      if (block.type === 'text') {
        if (block.media !== undefined) throw error('Bloco de texto inválido.');
        continue;
      }
      const { key, name } = block.media ?? {};
      if (!safeKey(key) || !text(name,180) || !name.trim()) throw error('Envie ou selecione o arquivo do bloco.');
      const mime = this.mediaMime(key);
      const allowed = block.type === 'image' ? imageTypes : videoTypes;
      if (!allowed.has(mime)) throw error('Arquivo do bloco indisponível nesta sessão.');
    }
    if (!chapterLanguages.some(code => section[code].title.trim() && blocks.some(block => block.type !== 'text' || block.copy[code].trim()))) {
      throw error('Preencha o título e o conteúdo em pelo menos um idioma.');
    }
  }

  commit(scope, state, etag, removedId) {
    return this.ctx.storage.transactionSync(() => {
      const previous = this.latest(scope);
      if (previous.etag !== String(etag)) throw error('Uma versão mais recente já foi salva. Exporte suas alterações ou reabra o Editor.', 409);
      if (scope === 'portfolio') {
        this.validatePortfolio(state, previous.state, removedId);
        state={...state,catalog:2,site_categories:native.categories};
      }
      else if (scope === 'contact') state = this.validateContact(state);
      else if(scope==='chapter') this.validateChapter(state);
      else state=validateNativeCopy(state,scope);
      const rev = Number(etag) + 1, savedAt = new Date().toISOString();
      if (scope === 'portfolio') state = { ...state, revision: rev, updated_at: savedAt };
      if (rev === 1) this.sql.exec('INSERT INTO revisions VALUES (?,0,?,?)', scope, JSON.stringify(previous.state), savedAt);
      this.sql.exec('INSERT INTO revisions VALUES (?,?,?,?)', scope, rev, JSON.stringify(state), savedAt);
      this.sql.exec('DELETE FROM revisions WHERE scope=? AND rev<?', scope, rev - 20);
      return { state, etag: String(rev), savedAt };
    });
  }

  history(scope) {
    return this.sql.exec('SELECT rev AS revision, saved_at AS created_at FROM revisions WHERE scope=? AND rev<(SELECT MAX(rev) FROM revisions WHERE scope=?) ORDER BY rev DESC', scope, scope)
      .toArray().map(row => ({ ...row, created_by: 'Editor da prévia' }));
  }

  restore(scope, revision, etag) {
    const entry = this.sql.exec('SELECT body FROM revisions WHERE scope=? AND rev=?', scope, Number(revision)).toArray()[0];
    if (!entry) throw error('Versão não encontrada.', 404);
    const state = scope==='portfolio'?expandPortfolio(JSON.parse(entry.body)):JSON.parse(entry.body);
    if (scope === 'portfolio') {
      for (const liveProject of this.latest(scope).state.projects) {
        const project = state.projects.find(item => item.id === liveProject.id);
        if (!project) state.projects.push(liveProject);
        else for (const slide of liveProject.slides) if (!project.slides.some(s => s.id === slide.id)) project.slides.push(slide);
      }
    }
    return this.commit(scope, state, etag);
  }

  reviewStore(token) {
    if (!this.env.MESA_REVIEW) throw error('Revisão indisponível nesta prévia.',503);
    return this.env.MESA_REVIEW.get(this.env.MESA_REVIEW.idFromName(token));
  }

  listReviews(project) {
    if (!reviewProject.test(project)) throw error('Projeto de revisão inválido.');
    return this.sql.exec('SELECT token,title,created,expires FROM review_links WHERE project=? AND ready=1 AND expires>? ORDER BY created DESC',project,Date.now()).toArray();
  }

  async createReview(request,project) {
    if (!reviewProject.test(project) || !request.headers.get('content-type')?.startsWith('text/html')) throw error('Projeto ou versão de revisão inválidos.');
    let title;
    try { title = decodeURIComponent(request.headers.get('x-mesa-title')||'').trim(); }
    catch { throw error('Nome de revisão inválido.'); }
    if (!title || !text(title,120)) throw error('Informe o nome da versão de revisão.');
    const token = crypto.randomUUID(), created = Date.now(), expires = created + reviewLifetime;
    const store = this.reviewStore(token);
    this.ctx.storage.transactionSync(()=>{
      this.sql.exec('DELETE FROM review_links WHERE expires<=? OR (ready=0 AND created<?)',created,created-600_000);
      const [{count}] = this.sql.exec('SELECT COUNT(*) AS count FROM review_links').toArray();
      if (count >= 12) throw error('Há 12 links ativos nesta sessão. Revogue um link para criar outro.',409);
      this.sql.exec('INSERT INTO review_links VALUES (?,?,?,?,?,0)',token,project,title,created,expires);
    });
    try {
      const response = await store.fetch('https://review.invalid/content',{
        method:'POST',headers:{'x-mesa-expires':String(expires)},body:request.body,
      });
      if (!response.ok) throw error(await response.text(),response.status);
      this.sql.exec('UPDATE review_links SET ready=1 WHERE token=?',token);
      return json({token,title,created,expires},201);
    } catch (failure) {
      this.sql.exec('DELETE FROM review_links WHERE token=?',token);
      throw failure;
    }
  }

  async revokeReview(token) {
    if (!reviewToken.test(token) || !this.sql.exec('SELECT 1 FROM review_links WHERE token=? AND ready=1',token).toArray().length) throw error('Versão de revisão não encontrada.',404);
    const result = await this.reviewStore(token).fetch('https://review.invalid/content',{method:'DELETE'});
    if (!result.ok) throw error('Não foi possível revogar este link.',502);
    this.sql.exec('DELETE FROM review_links WHERE token=?',token);
    return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
  }

  listInvitations() {
    const now=Date.now();
    const reviews=this.sql.exec('SELECT token,title,expires FROM review_links WHERE ready=1 AND expires>? ORDER BY created DESC',now).toArray();
    const invitations=this.sql.exec('SELECT i.id,i.code,i.title,i.expires FROM invitations i JOIN review_links r ON i.review=r.token WHERE i.expires>? ORDER BY i.rowid DESC',now).toArray();
    return {reviews,invitations};
  }

  async createInvitation(body) {
    const title=typeof body?.title==='string'?body.title.trim():'';
    if(!title||title.length>120||!reviewToken.test(body?.review||''))throw error('Informe o nome e a versão de revisão do convite.');
    const review=this.sql.exec('SELECT expires FROM review_links WHERE token=? AND ready=1 AND expires>?',body.review,Date.now()).toArray()[0];
    if(!review)throw error('Versão de revisão indisponível.',404);
    const [{count}]=this.sql.exec('SELECT COUNT(*) AS count FROM invitations WHERE expires>?',Date.now()).toArray();
    if(count>=40)throw error('Revogue um convite ativo para criar outro.',409);
    const code='mesa-'+crypto.randomUUID(), id=await inviteId(code), grant=crypto.randomUUID();
    const result=await inviteStore(this.env,id).fetch('https://review.invalid/invitation',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expires:review.expires,grant,review:body.review}),
    });
    if(!result.ok)throw error('Não foi possível criar o convite.',502);
    this.sql.exec('DELETE FROM invitations WHERE expires<=?',Date.now());
    this.sql.exec('INSERT INTO invitations VALUES (?,?,?,?,?)',id,code,body.review,title,review.expires);
    return {id,code,title,expires:review.expires};
  }

  async revokeInvitation(id) {
    if(!reviewToken.test(id)||!this.sql.exec('SELECT 1 FROM invitations WHERE id=?',id).toArray().length)throw error('Convite indisponível.',404);
    const result=await inviteStore(this.env,id).fetch('https://review.invalid/invitation',{method:'DELETE'});
    if(!result.ok)throw error('Não foi possível revogar este convite.',502);
    this.sql.exec('DELETE FROM invitations WHERE id=?',id);
    return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
  }

  async upload(request, projectId) {
    const p = this.latest('portfolio').state.projects.find(project => project.id === projectId);
    const size = Number(request.headers.get('content-length'));
    if (!p || size < 1 || size > MEDIA_LIMIT + 65_536) throw error('Escolha um projeto e uma imagem de até 12 MB na prévia.', 413);
    const data = await request.formData();
    const original = data.get('original'), optimized = data.get('optimized'), thumbnail = data.get('thumbnail');
    if (!(original instanceof File) || !imageTypes.has(original.type) || !(optimized instanceof File) || optimized.type !== 'image/webp' ||
      !(thumbnail instanceof File) || thumbnail.type !== 'image/webp' || !original.size || !optimized.size || !thumbnail.size ||
      original.size + optimized.size + thumbnail.size > MEDIA_LIMIT) throw error('Envie uma imagem JPG, PNG, WebP ou AVIF de até 12 MB com as variantes.');
    const id = crypto.randomUUID();
    const file = `adicionadas/${id}.webp`, mini = `adicionadas/${id}-mini.webp`, source = `adicionadas/${id}.${imageTypes.get(original.type)}`;
    const files = [[file, optimized], [mini, thumbnail], [`originais/${source}`, original]];
    const buffers = await Promise.all(files.map(async ([path, blob]) => ({ path, mime: blob.type, bytes: await blob.arrayBuffer() })));
    this.storeMedia(buffers.map(item => ({...item,key:`${p.folder}/${item.path}`})),false,
      {key:p.folder+'/'+file,name:original.name.slice(0,180),source:p.title});
    return json({ slide: { id: `${p.id}/${file}`, type: 'image', file, thumbnail: mini, original_file: `originais/${source}`,
      original_name: original.name, width: Number(data.get('width')), height: Number(data.get('height')), bytes_original: original.size, bytes_optimized: optimized.size,
      caption_official: '', caption_initialized: true, included: true, alt: '' }, duplicate: false });
  }

  storeMedia(files,chapter,libraryItem) {
    return this.ctx.storage.transactionSync(()=>this.writeMedia(files,chapter,libraryItem));
  }

  writeMedia(files,chapter,libraryItem) {
    const limit = chapter ? CHAPTER_SESSION_LIMIT : SESSION_LIMIT;
    if (libraryItem && chapter && this.mediaMime(libraryItem.key)) return false;
    const used = this.sql.exec('SELECT coalesce(SUM(bytes),0) AS total FROM uploads WHERE (key LIKE ? OR key LIKE ?) = ?', 'chapter/%','acervo/%',Number(chapter)).toArray()[0].total;
    if (used + files.reduce((sum, file) => sum + file.bytes.byteLength,0) > limit) throw error(chapter ? 'Esta sessão atingiu o limite de mídia do capítulo (72 MB).' : 'Esta sessão atingiu o limite de imagens.',413);
    for (const { key, mime, bytes } of files) {
      this.sql.exec('INSERT INTO uploads VALUES (?,?,?)',key,mime,bytes.byteLength);
      for (let offset = 0; offset < bytes.byteLength; offset += 400_000) this.sql.exec('INSERT INTO media_chunks VALUES (?,?,?)',key,offset,bytes.slice(offset,offset+400_000));
    }
    if (libraryItem) this.sql.exec('INSERT INTO library_items VALUES (?,?,?)',libraryItem.key,libraryItem.name,libraryItem.source);
    return true;
  }

  async uploadLibrary(request,type,source) {
    const mime = request.headers.get('content-type');
    const extension = type === 'image' ? imageTypes.get(mime) : type === 'video' ? videoTypes.get(mime) : null;
    if (!extension) throw error('Formato de mídia inválido.',415);
    const limit = chapterLimits[type], size = Number(request.headers.get('content-length'));
    if (!Number.isSafeInteger(size) || size < 1 || size > limit) throw error('O arquivo está vazio ou excede o limite do bloco.',413);
    const reader = request.body?.getReader();
    if (!reader) throw error('Arquivo ausente.');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > bytes.length) {
        await reader.cancel();
        throw error('Tamanho do arquivo inválido.',413);
      }
      bytes.set(value,offset);
      offset += value.byteLength;
    }
    if (offset !== bytes.length || !matchesMedia(bytes,mime)) throw error('O arquivo não corresponde ao formato selecionado.',415);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const key = 'acervo/'+Array.from(hash,byte => byte.toString(16).padStart(2,'0')).join('')+'.'+extension;
    let name = 'Arquivo.'+extension;
    try { name = decodeURIComponent(request.headers.get('x-mesa-file-name') || '').trim().slice(0,180) || name; }
    catch { throw error('Nome do arquivo inválido.'); }
    const added = this.storeMedia([{key,mime,bytes:bytes.buffer}],true,{key,name,source});
    return json({key,duplicate:!added},added ? 201 : 200);
  }

  async media(request, key) {
    if (!safeKey(key)) throw error('Arquivo inválido.');
    const publicPath = seedMedia.get(key);
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    if (publicPath) {
      const response = await fetch(new URL(publicPath, 'https://labmattar.com'), { method: request.method, redirect: 'follow' });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw error('Imagem pública indisponível.', 404);
      headers.set('Content-Type', response.headers.get('content-type'));
      return new Response(response.body, { headers });
    }
    const item = this.sql.exec('SELECT mime, bytes FROM uploads WHERE key=?', key).toArray()[0];
    if (!item) throw error('Arquivo não encontrado.', 404);
    headers.set('Content-Type', item.mime);
    const seekable = chapterMediaKey.test(key) || libraryMediaKey.test(key);
    const range = seekable ? request.headers.get('range') : null;
    const position = byteRange(range,item.bytes);
    if (seekable) headers.set('Accept-Ranges','bytes');
    if (!position) {
      headers.set('Content-Range',`bytes */${item.bytes}`);
      return new Response(null,{status:416,headers});
    }
    if (range) headers.set('Content-Range',`bytes ${position.start}-${position.end}/${item.bytes}`);
    headers.set('Content-Length',String(position.end-position.start+1));
    const sql = this.sql;
    let offset = position.start;
    const body = request.method === 'HEAD' ? null : new ReadableStream({ pull(controller) {
      if (offset > position.end) { controller.close(); return; }
      const chunk = sql.exec('SELECT part, data FROM media_chunks WHERE key=? AND part<=? ORDER BY part DESC LIMIT 1',key,offset).toArray()[0];
      if (!chunk) { controller.close(); return; }
      const bytes = new Uint8Array(chunk.data).subarray(offset-chunk.part,position.end-chunk.part+1);
      controller.enqueue(bytes);
      offset += bytes.length;
    } });
    return new Response(body,{status:range ? 206 : 200,headers});
  }

  async importDraft(request,workspace,id,actor){
    const record=(await readJSON(request,sharedDraftLimit))?.record;
    const keys=new Map();
    for(const page of Array.isArray(record?.document?.pages)?record.document.pages.slice(0,100):[]){
      for(const asset of Array.isArray(page.composition?.assets)?page.composition.assets:[]){
        if(typeof asset?.uri==='string'&&asset.uri.startsWith('/mesa-media/'))keys.set(asset.uri.slice('/mesa-media/'.length),'image');
      }
      const videos=[...(Array.isArray(page.clips)?page.clips.slice(0,8):[]),page.backgroundVideo];
      for(const video of videos){
        if(video?.provider==='mesa-library'&&typeof video.fileId==='string'&&/^acervo\/[a-f0-9]{64}\.(?:mp4|webm)$/.test(video.fileId))keys.set(video.fileId,'video');
      }
    }
    const files=[];
    let size=0;
    const legacy=request.headers.get('x-mesa-legacy-session');
    for(const [key,type] of keys){
      if(this.mediaMime(key))continue;
      if(!legacy||!safeKey(key)||key.length>256)throw error('Uma mídia do rascunho precisa ser vinculada novamente na sessão de origem.',422);
      const source=this.env.MESA_EDITOR.get(this.env.MESA_EDITOR.idFromName(legacy));
      const response=await source.fetch('https://mesa-media.invalid/mesa-media/'+key);
      const length=Number(response.headers.get('content-length')),mime=response.headers.get('content-type');
      if(!response.ok||(type==='video'?!videoTypes.has(mime)||!key.endsWith('.'+videoTypes.get(mime)):!imageTypes.has(mime))||!Number.isSafeInteger(length)||length<1){
        await response.body?.cancel();
        throw error('Uma mídia do rascunho precisa ser vinculada novamente na sessão de origem.',422);
      }
      size+=length;
      if(size>SESSION_LIMIT){await response.body?.cancel();throw error('As mídias do rascunho excedem o limite da prévia.',413);}
      files.push({key,mime,bytes:await response.arrayBuffer()});
    }
    return workspace.saveDraft(id,{record,etag:'0'},actor,()=>{
      for(const chapter of [true,false]){
        const pending=files.filter(file=>/^(?:acervo|chapter)\//.test(file.key)===chapter&&!this.mediaMime(file.key));
        if(pending.length)this.writeMedia(pending,chapter);
      }
    });
  }

  async fetch(request) {
    const url = new URL(request.url), path = url.pathname, method = request.method;
    try {
      const encodedActor=request.headers.get('x-mesa-workspace-actor');
      const actor=encodedActor?JSON.parse(decodeURIComponent(encodedActor)):null;
      const top=/^\/mesa-api\/(drafts|approvals|approval-items)(?:\/([^/]+))?(?:\/(history|import|local-videos))?$/.exec(path);
      const view=method==='GET'&&(url.searchParams.has('mesa-versao')||url.searchParams.has('mesa-solicitacao'));
      if(top||view){
        if(!actor)throw error('Entre na sua conta para acessar este espaço.',401);
        const workspace=this.workspace??=new MesaWorkspace(this.ctx,scope=>this.latest(scope),seed);
        if(top?.[1]==='drafts'){
          const [, ,id,action]=top;
          if(!id&&method==='GET'){
            const drafts=workspace.drafts(url.searchParams.get('status')==='archived');
            if(url.searchParams.get('include')==='management')return json({
              drafts,archived:workspace.drafts(true),deleted:workspace.deletedDrafts(),
            });
            return json({drafts});
          }
          if(id&&action==='local-videos'&&method==='GET')return json(workspace.draftLocalVideos(id));
          if(id&&action==='local-videos'&&method==='POST')return json(workspace.linkDraftVideos(id,await readJSON(request,256*1024),actor,key=>this.mediaMime(key)));
          if(id&&action==='history'&&method==='GET')return json(workspace.draftHistory(id));
          if(id&&action==='history'&&method==='POST')return json(workspace.changeDraft(id,await readJSON(request,4096),actor));
          if(id&&action==='import'&&method==='POST')return json(await this.importDraft(request,workspace,id,actor),201);
          if(id&&!action&&method==='GET')return json(workspace.draft(id));
          if(id&&!action&&method==='PUT')return json(workspace.saveDraft(id,await readJSON(request,sharedDraftLimit),actor));
        }
        if(top?.[1]==='approval-items'&&!top[3]){
          if(method==='GET'&&!top[2])return json(workspace.reviewItems(url.searchParams.get('target'),url.searchParams.get('area')));
          if(method==='POST'&&!top[2])return json(workspace.submitItem(await readJSON(request,4096),actor),201);
          if(method==='POST'&&top[2])return json(workspace.decideItem(top[2],await readJSON(request,4096),actor));
        }
        if(top?.[1]==='approvals'&&!top[3]){
          if(method==='GET'&&!top[2])return json(workspace.approvals());
          if(method==='POST'&&!top[2])return json(workspace.submit(await readJSON(request),actor),201);
          if(method==='POST'&&top[2])return json(workspace.decide(top[2],await readJSON(request),actor));
        }
        if(view){
          const scope=path==='/mesa-api/portfolio/state'?'portfolio':path.slice('/mesa-api/'.length);
          if(scope==='portfolio'||editorialScopes.includes(scope))return json(workspace.view(scope,url.searchParams));
        }
        throw error('Rota do espaço indisponível.',404);
      }
      if (path.startsWith('/mesa-media/') && ['GET', 'HEAD'].includes(method)) return await this.media(request, decodeURIComponent(path.slice('/mesa-media/'.length)));
      if(path==='/mesa-api/invitations'&&method==='GET')return json(this.listInvitations());
      if(path==='/mesa-api/invitations'&&method==='POST')return json(await this.createInvitation(await readJSON(request)),201);
      if(path.startsWith('/mesa-api/invitations/')&&method==='DELETE')return await this.revokeInvitation(path.slice('/mesa-api/invitations/'.length));
      if (path === '/mesa-api/reviews' && method === 'GET') return json({versions:this.listReviews(url.searchParams.get('project')??'')});
      if (path === '/mesa-api/reviews' && method === 'POST') return await this.createReview(request,url.searchParams.get('project')??'');
      if (path.startsWith('/mesa-api/reviews/') && method === 'DELETE') return await this.revokeReview(path.slice('/mesa-api/reviews/'.length));
      const editorialHistory = /^\/mesa-api\/(chapter|contact|gastro|invitation-copy)\/history(\/restore)?$/.exec(path);
      if (editorialHistory?.[2] && method === 'POST') {
        const {revision,etag} = await readJSON(request);
        if (!Number.isSafeInteger(revision) || revision < 0) throw error('Versão inválida.');
        return json(this.restore(editorialHistory[1],revision,etag));
      }
      if (editorialHistory && !editorialHistory[2] && method === 'GET') return json({versions:this.history(editorialHistory[1])});
      if (['/mesa-api/gastro','/mesa-api/invitation-copy'].includes(path)) {
        const scope=path.slice('/mesa-api/'.length);
        if(method==='GET')return json(this.latest(scope));
        if(method==='POST'){
          const {state,etag}=await readJSON(request);
          return json(this.commit(scope,state,etag));
        }
      }
      if (path === '/mesa-api/chapter' && method === 'GET') return json(this.latest('chapter'));
      if (path === '/mesa-api/contact' && method === 'GET') return json(this.latest('contact'));
      if (path === '/mesa-api/contact' && method === 'POST') {
        const { state, etag } = await readJSON(request);
        return json(this.commit('contact',state,etag));
      }
      if (path === '/mesa-api/acervo' && method === 'GET') return json({items:this.listLibrary()});
      if (path === '/mesa-api/acervo/upload' && method === 'POST') return await this.uploadLibrary(request,url.searchParams.get('type'),'Enviado ao acervo');
      if (path === '/mesa-api/chapter/upload' && method === 'POST') return await this.uploadLibrary(request,url.searchParams.get('type'),'Como trabalhamos');
      if (path === '/mesa-api/chapter' && method === 'POST') {
        const { state, etag } = await readJSON(request);
        return json(this.commit('chapter', state, etag));
      }
      if (!path.startsWith('/mesa-api/portfolio/')) throw error('Rota não encontrada.', 404);
      const action = path.slice('/mesa-api/portfolio/'.length), scope = 'portfolio';
      if (action === 'state' && method === 'GET') return json(this.latest(scope));
      if (action === 'me' && method === 'GET') return json({ role: actor?.role||'editor', email: actor?.name||'Sessão de teste' });
      if (action === 'history' && method === 'GET') return json({ versions: this.history(scope) });
      if (action === 'backup' && method === 'GET') return json({ ...this.latest(scope), history: this.history(scope) });
      if (action === 'upload' && method === 'POST') return await this.upload(request, url.searchParams.get('project'));
      if (method !== 'POST') throw error('Rota não encontrada.', 404);
      const body = await readJSON(request);
      if (action === 'state') return json(this.commit(scope, body.state, body.etag));
      if (action === 'history/restore') return json(this.restore(scope, body.revision, body.etag));
      if (action === 'projects') {
        const title = String(body.title || '').trim(), category = String(body.category || '');
        if (!text(title, 120) || !title || !body.state?.projects?.some(p => p.category === category)) throw error('Informe o nome e a categoria.');
        if (body.state.projects.some(p => p.title.toLowerCase() === title.toLowerCase())) throw error('Já existe um projeto com esse nome.');
        const id = `projeto-${crypto.randomUUID()}`;
        const project = { id, title, category, folder: id, cover: '', summary: '', body: [], year: '', slides: [], active: true };
        body.state.projects.splice(body.state.projects.findLastIndex(p => p.category === category) + 1, 0, project);
        return json({ ...this.commit(scope, body.state, body.etag), project });
      }
      if (action === 'slides/delete') {
        const p = body.state?.projects?.find(project => project.id === body.projectId);
        const slide = p?.slides?.find(item => item.id === body.slideId);
        if (!slide) throw error('Item não encontrado.', 404);
        p.slides = p.slides.filter(item => item !== slide);
        if (p.cover === slide.file) p.cover = '';
        p.cover_sequence = p.cover_sequence?.filter(file => file !== slide.file);
        if (p.cover_mode === 'sequence' && p.cover_sequence?.length < 2) p.cover_mode = 'single';
        if (p.cover_mode === 'sequence') p.cover = p.cover_sequence[0];
        return json(this.commit(scope, body.state, body.etag, slide.id));
      }
      throw error('Rota não encontrada.', 404);
    } catch (exception) {
      return json({ error: exception.status ? exception.message : 'Não foi possível concluir a operação na prévia.' }, exception.status || 500);
    }
  }
}
