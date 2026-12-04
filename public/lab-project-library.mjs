const name='labmattar-presentation-library-v1';
const versions=new Map(),writes=new Map();
let opening,session,workspaceSession;

function database(){
  if(!opening)opening=new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('projects',{keyPath:'id'});
    request.onerror=()=>reject(Error('Não foi possível abrir o acervo local.'));
    request.onsuccess=()=>resolve(request.result);
  });
  return opening;
}

async function localList(){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const request=db.transaction('projects','readonly').objectStore('projects').getAll();
    request.onsuccess=()=>resolve(request.result.filter(item=>!item.recoveryOf));
    request.onerror=()=>reject(request.error);
  });
}

async function storeLocal(record){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('projects','readwrite');
    tx.objectStore('projects').put(record);
    tx.oncomplete=()=>resolve(record);
    tx.onabort=tx.onerror=()=>reject(Error('O armazenamento local está indisponível. Baixe o projeto para guardar suas alterações.'));
  });
}

async function request(url,options){
  const response=await fetch(url,options);
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Object.assign(Error(result?.error||'O espaço compartilhado está indisponível.'),{status:response.status,shared:true});
  return result;
}

export function libraryAccount(){
  if(!session)session=fetch('/mesa-api/account',{cache:'no-store'}).then(async response=>{
    if(response.status===404||!response.headers.get('content-type')?.includes('application/json'))return null;
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Não foi possível verificar sua conta.');
    return data.account||null;
  }).catch(error=>{session=undefined;throw error;});
  return session;
}

export function requireMesaWorkspace(){
  if(!workspaceSession){
    const start=()=>request('/mesa-api/drafts/session',{method:'POST'}).then(data=>data.workspace);
    // Montar and its editor may start in separate frames or tabs.
    workspaceSession=(navigator.locks?navigator.locks.request('mesa-draft-session',start):start()).catch(error=>{
      workspaceSession=undefined;
      throw error;
    });
  }
  return workspaceSession;
}

export async function libraryList({local=false}={}){
  if(local)return localList();
  await requireMesaWorkspace();
  const {drafts}=await request('/mesa-api/drafts');
  return drafts;
}

export async function libraryArchived(){
  const {drafts}=await request('/mesa-api/drafts?status=archived');
  return drafts;
}

export function libraryHistory(id){
  return request('/mesa-api/drafts/'+encodeURIComponent(id)+'/history');
}

export function libraryChange(id,action,etag,version){
  return request('/mesa-api/drafts/'+encodeURIComponent(id)+'/history',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,etag,version}),
  });
}

export async function libraryImportLocal(id){
  await requireMesaWorkspace();
  const record=(await localList()).find(item=>item.id===id&&id.startsWith('project-'));
  if(!record)throw Error('Rascunho indisponível neste navegador.');
  const saved=await request('/mesa-api/drafts/'+encodeURIComponent(id)+'/import',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({record:{id,document:record.document,source:record.source}}),
  });
  const needsVideo=record.document.pages.some(page=>page.backgroundVideo?.provider==='local'||page.clips?.some(clip=>clip.provider==='local'));
  return {...saved,needsVideo};
}

export async function libraryGet(id,{local=false,trackVersion=true}={}){
  if(local)return (await localList()).find(record=>record.id===id);
  await requireMesaWorkspace();
  const draft=await request('/mesa-api/drafts/'+encodeURIComponent(id));
  if(trackVersion)versions.set(id,{record:draft,serialized:JSON.stringify(draft.document)});
  return draft;
}

export async function libraryRecovery(id){
  const account=await requireMesaWorkspace();
  const db=await database();
  return new Promise((resolve,reject)=>{
    const request=db.transaction('projects','readonly').objectStore('projects').get('recovery:'+account.space+':'+id);
    request.onsuccess=()=>resolve(request.result||null);
    request.onerror=()=>reject(request.error);
  });
}

export async function librarySave(record,{local=false}={}){
  if(local)return storeLocal(record);
  const account=await requireMesaWorkspace();
  const id=record.id,serialized=JSON.stringify(record.document);
  const job=(writes.get(id)||Promise.resolve()).catch(()=>{}).then(async()=>{
    const previous=versions.get(id);
    if(previous?.serialized===serialized)return previous.record;
    try{
      const saved=await request('/mesa-api/drafts/'+encodeURIComponent(id),{
        method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({etag:previous?.record.etag||'0',record:{id,document:record.document,source:record.source}}),
      });
      versions.set(id,{record:saved,serialized});
      return saved;
    }catch(error){
      await storeLocal({...record,id:'recovery:'+account.space+':'+id,recoveryOf:id}).catch(()=>{});
      throw error;
    }
  });
  writes.set(id,job);
  try{return await job;}
  finally{if(writes.get(id)===job)writes.delete(id);}
}
