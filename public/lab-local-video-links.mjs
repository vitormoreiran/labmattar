import {libraryVideoURL} from './mesa-editor/acervo-reference.mjs';
import {uploadMesaMedia} from './mesa-editor/acervo.mjs';

export function localVideoSources(document){
  const sources=new Map();
  function add(video){
    if(video?.provider==='local'&&!sources.has(video.fileId))sources.set(video.fileId,video);
  }
  for(const page of document?.pages||[]){
    for(const clip of page.clips||[])add(clip);
    add(page.backgroundVideo);
  }
  for(const section of document?.sections||[])add(section.background.video);
  return [...sources.values()];
}

export async function uploadLocalVideos(sources,readBlob,progress){
  const uploaded=new Map(),errors=[];
  for(const [index,source] of sources.entries()){
    progress(index+1,sources.length,source.name);
    try{
      const blob=await readBlob(source.fileId);
      if(!blob)throw Error('Vídeo não encontrado neste navegador.');
      const file=new File([blob],source.name,{type:blob.type||source.mimeType});
      const {key}=await uploadMesaMedia(file);
      if(!libraryVideoURL(key)||!key.endsWith(file.type==='video/webm'?'.webm':'.mp4'))
        throw Error('O Acervo respondeu com uma referência inválida.');
      uploaded.set(source.fileId,{fileId:key,mimeType:file.type});
    }catch(error){errors.push({name:source.name,message:error.message});}
  }
  return {uploaded,errors};
}

export function linkLocalVideos(document,uploaded){
  function link(video,positioned=false){
    const source=video?.provider==='local'&&uploaded.get(video.fileId);
    if(!source)return video;
    return {...video,provider:'mesa-library',...source,
      // Old clips played muted in a loop with no on-page controls.
      ...(positioned&&!video.playback?{playback:{blend:'normal',autoplay:true,controls:false,loop:true}}:{})};
  }
  let changed=false;
  const pages=document.pages.map(page=>{
    const clips=page.clips?.map(clip=>link(clip,true)),backgroundVideo=link(page.backgroundVideo);
    if(backgroundVideo===page.backgroundVideo&&!clips?.some((clip,index)=>clip!==page.clips[index]))return page;
    changed=true;
    return {...page,...(clips?{clips}:{}),...(backgroundVideo?{backgroundVideo}:{})};
  });
  const sections=document.sections?.map(section=>{
    const background=section.background,video=link(background.video);
    if(video===background.video)return section;
    changed=true;
    return {...section,background:{...background,video}};
  });
  return changed?{...document,pages,...(sections?{sections}:{})}:document;
}
