import {libraryDraftCatalog,libraryList,libraryDraftLocalVideos,libraryLinkDraftVideos,withPreviewDraftLock} from './lab-project-library.mjs';
import {localVideoBlob} from './lab-local-video-store.mjs';
import {uploadLocalVideos} from './lab-local-video-links.mjs';

export function linkDraftVideosInBulk(progress){
  return withPreviewDraftLock(async()=>{
    const [catalog,local]=await Promise.allSettled([libraryDraftCatalog(),libraryList({local:true})]);
    if(catalog.status==='rejected')throw catalog.reason;
    const {drafts,archived,deleted}=catalog.value;
    const online=[...drafts,...archived],known=new Set([...online.map(draft=>draft.id),...deleted]);
    const localOnly=local.status==='fulfilled'?local.value.filter(draft=>
      draft.id.startsWith('project-')&&draft.document?.pages?.length&&!known.has(draft.id)):[];
    const records=[...online,...localOnly],selected=[],allSources=new Map();
    const errors=local.status==='rejected'?[{name:'Rascunhos deste navegador',message:'Não foi possível abrir a lista local.'}]:[];
    for(const [index,draft] of records.entries()){
      progress('Verificando rascunho '+(index+1)+' de '+records.length+'…');
      try{
        const {etag,sources}=await libraryDraftLocalVideos(draft);
        if(!sources.length)continue;
        selected.push({draft,etag,sources});
        for(const source of sources)if(!allSources.has(source.fileId))allSources.set(source.fileId,source);
      }catch(error){errors.push({name:draft.name,message:error.message});}
    }
    const result=await uploadLocalVideos([...allSources.values()],localVideoBlob,(index,total,name)=>{
      progress('Enviando vídeo '+index+' de '+total+' · '+name);
    });
    errors.push(...result.errors);
    let updated=0;
    const linkedFiles=new Set();
    for(const {draft,etag,sources} of selected){
      const links=sources.flatMap(({fileId:localId})=>{
        const uploaded=result.uploaded.get(localId);
        return uploaded?[{localId,...uploaded}]:[];
      });
      if(!links.length)continue;
      progress('Atualizando '+draft.name+'…');
      try{
        if(await libraryLinkDraftVideos(draft,etag,links)){
          updated++;
          for(const link of links)linkedFiles.add(link.fileId);
        }
      }catch(error){errors.push({name:draft.name,message:error.message});}
    }
    return {updated,files:linkedFiles.size,errors};
  });
}
