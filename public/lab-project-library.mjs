const name='labmattar-presentation-library-v1';
const versions=new Map(),writes=new Map();
let opening,session;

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
  });
  return session;
}

export async function libraryList({local=false}={}){
  const account=local?null:await libraryAccount();
  if(!account)return localList();
  const {drafts}=await request('/mesa-api/drafts');
  const references=(await localList()).filter(record=>record.id.startsWith('reference:'));
  return [...drafts,...references];
}

export async function libraryGet(id,{local=false}={}){
  const account=local?null:await libraryAccount();
  if(!account||!id.startsWith('project-'))return (await localList()).find(record=>record.id===id);
  const draft=await request('/mesa-api/drafts/'+encodeURIComponent(id));
  versions.set(id,{record:draft,serialized:JSON.stringify(draft.document)});
  return draft;
}

export async function libraryRecovery(id){
  const account=await libraryAccount();
  if(!account)return null;
  const db=await database();
  return new Promise((resolve,reject)=>{
    const request=db.transaction('projects','readonly').objectStore('projects').get('recovery:'+account.space+':'+id);
    request.onsuccess=()=>resolve(request.result||null);
    request.onerror=()=>reject(request.error);
  });
}

export async function librarySave(record,{local=false}={}){
  const account=local?null:await libraryAccount();
  if(!account||!record.id.startsWith('project-'))return storeLocal(record);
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
