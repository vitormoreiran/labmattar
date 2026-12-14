function localDb(){
  return new Promise((resolve,reject)=>{
    if(!("indexedDB" in window)){reject(Error("Este navegador não oferece armazenamento local de vídeos."));return;}
    const req=indexedDB.open("labmattar-midia-local",1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("videos"))
      req.result.createObjectStore("videos");};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(Error("Não foi possível abrir a biblioteca local deste navegador."));
  });
}
export async function saveLocalVideo(file,id){
  const db=await localDb();
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction("videos","readwrite");
      tx.objectStore("videos").put({blob:file,name:file.name,mime:file.type},id);
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(Error("Sem espaço para salvar o vídeo local. Libere armazenamento ou use outro arquivo."));
      tx.onabort=()=>reject(Error("Armazenamento do vídeo interrompido."));
    });
  }finally{db.close();}
}
export async function localVideoBlob(id){
  if(!/^local-[a-f0-9-]{36}$/.test(id||""))throw Error("Vídeo local inválido.");
  const db=await localDb();
  try{return await new Promise((resolve,reject)=>{
    const req=db.transaction("videos","readonly").objectStore("videos").get(id);
    req.onsuccess=()=>req.result?.blob?resolve(req.result.blob):reject(Error("Vídeo não encontrado neste navegador."));
    req.onerror=()=>reject(Error("Não foi possível ler o vídeo local."));
  });}finally{db.close();}
}
