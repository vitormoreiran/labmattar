import {libraryVideoURL} from './mesa-editor/acervo-reference.mjs';
import {uploadMesaMedia,mesaVideoUploadLimit} from './mesa-editor/acervo.mjs';

export {localVideoSources,linkLocalVideos} from './lab-local-video-model.mjs';

export async function uploadLocalVideos(sources,readBlob,progress){
  const uploaded=new Map(),errors=[],byContent=new Map();
  for(const [index,source] of sources.entries()){
    progress(index+1,sources.length,source.name);
    try{
      const blob=await readBlob(source.fileId);
      if(!blob)throw Error('Vídeo não encontrado neste navegador.');
      const file=new File([blob],source.name,{type:blob.type||source.mimeType});
      const fingerprint=file.size<=mesaVideoUploadLimit&&crypto.subtle
        ? file.type+':'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),
          byte=>byte.toString(16).padStart(2,'0')).join('')
        : null;
      let link=byContent.get(fingerprint);
      if(!link){
        const {key}=await uploadMesaMedia(file);
        if(!libraryVideoURL(key)||!key.endsWith(file.type==='video/webm'?'.webm':'.mp4'))
          throw Error('O Acervo respondeu com uma referência inválida.');
        link={fileId:key,mimeType:file.type};
        if(fingerprint)byContent.set(fingerprint,link);
      }
      uploaded.set(source.fileId,link);
    }catch(error){errors.push({name:source.name,message:error.message});}
  }
  return {uploaded,errors};
}
