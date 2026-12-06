import {storyTopic} from './lab-story-model.mjs';
import {updateStoryText,setStoryCaption,moveStoryPhoto,moveStoryTopic} from './lab-story-project.mjs';
import {relativeIndex} from './mesa-unificada/mesa-sort.mjs';
import {createProductionDocument,verifyRoundTrip} from './composicao-document.mjs';
import {privatePhotoCatalog,readSequence,MAX_SEQUENCE_PAGES} from './lab-sequence.mjs?v=20261118-apresentacoes';
const clone=value=>JSON.parse(JSON.stringify(value));
export function pageFingerprint(page,index=0){
  const parts=[page.composition,page.motions,page.clips,page.backgroundVideo,page.gallery];
  if(page.composition.pages[0].text.detail.signature?.folio)parts.push(index);
  const text=JSON.stringify(parts);let hash=2166136261;
  for(let n=0;n<text.length;n++){hash^=text.charCodeAt(n);hash=Math.imul(hash,16777619);}
  return (hash>>>0).toString(16);
}
export function pageRows(document,{fingerprints=true}={}){return document.pages.map((page,index)=>{const native=page.composition.pages[0],topic=document.story?.topics.find(t=>t.pageIds.includes(page.id)),section=document.sections?.find(s=>s.id===page.sectionId),view=topic?storyTopic(document,topic.id):null;return {id:page.id,index,name:page.name,topicId:topic?.id||section?.id||'',section:view?(view.role==='cover'?'Capa':view.role==='act'?'Ato '+view.act:view.title||'Seção'):section?.name||'Páginas',title:view?.title??native.text.title.value,body:view?.body??native.text.body.value,caption:topic?.captionPageIds.includes(page.id)?native.text.body.value:'',isPhoto:!topic||topic.photoPageIds.includes(page.id),format:native.surface.format,background:native.surface.background,m:native.m.content,motions:page.motions?.length||0,fingerprint:fingerprints?pageFingerprint(page,index):''};});}
export function fullCatalog(document,base={}){let catalog={...base};for(const page of document.pages)catalog=privatePhotoCatalog(page.composition,catalog);return catalog;}
export function changeContent(input,id,{title,body,caption},base){const catalog=fullCatalog(input,base),topic=input.story?.topics.find(t=>t.pageIds.includes(id));if(topic){let next=updateStoryText(input,topic.id,{title,body},catalog);if(caption!==undefined&&topic.photoPageIds.includes(id))next=setStoryCaption(next,topic.id,id,caption,catalog);return next;}const project=clone(input),page=project.pages.find(p=>p.id===id);if(!page)throw Error('Página não encontrada.');const state=verifyRoundTrip(page.composition,catalog);page.composition=createProductionDocument({state:{...state,title,titleFonts:state.title===title?state.titleFonts:[],body,bodyMode:state.bodyFields?.length?state.bodyMode:body?'visivel':'oculto'},photoCatalog:catalog,maxEdge:page.composition.output.maxEdge});readSequence(project,catalog,null);return project;}
export function duplicatePage(input,id,base){if(input.pages.length>=MAX_SEQUENCE_PAGES)throw Error(`A apresentação aceita até ${MAX_SEQUENCE_PAGES} páginas.`);const project=clone(input),catalog=fullCatalog(project,base),index=project.pages.findIndex(p=>p.id===id);if(index<0)throw Error('Página não encontrada.');const page=clone(project.pages[index]);page.id='page-'+crypto.randomUUID();page.name=(page.name+' / cópia').slice(0,120);for(const list of [page.motions||[],page.clips||[]])for(const item of list)item.id='item-'+crypto.randomUUID();const topic=project.story?.topics.find(t=>t.pageIds.includes(id));if(topic){if(!topic.photoPageIds.includes(id))throw Error('Duplique uma página de imagem; a leitura é organizada pela seção.');const state=verifyRoundTrip(page.composition,catalog),caption=topic.captionPageIds.includes(id)?state.body:'';page.composition=createProductionDocument({state:{...state,title:'',titleFonts:[],body:caption,bodyMode:caption?'visivel':'oculto'},photoCatalog:catalog,maxEdge:page.composition.output.maxEdge});topic.pageIds.splice(topic.pageIds.indexOf(id)+1,0,page.id);topic.photoPageIds.splice(topic.photoPageIds.indexOf(id)+1,0,page.id);if(caption)topic.captionPageIds.push(page.id);}
project.pages.splice(index+1,0,page);readSequence(project,catalog,null);return {document:project,id:page.id};}
export function moveSelected(input,id,delta,base){const topic=input.story?.topics.find(t=>t.pageIds.includes(id));if(topic){const index=topic.photoPageIds.indexOf(id),target=index+delta;if(index<0||target<0||target>=topic.photoPageIds.length)throw Error('Mova as imagens dentro da mesma seção.');return {document:moveStoryPhoto(input,topic.id,id,delta,fullCatalog(input,base)),id:topic.photoPageIds[target]};}const project=clone(input),index=project.pages.findIndex(p=>p.id===id),target=index+delta;if(index<0||target<0||target>=project.pages.length||project.pages[index].sectionId!==project.pages[target].sectionId)throw Error('Mova páginas dentro da mesma seção.');project.pages.splice(target,0,project.pages.splice(index,1)[0]);readSequence(project,fullCatalog(project,base),null);return {document:project,id};}

export function movePhotoTo(input,topicId,source,target,after,base){
  const ids=input.story.topics.find(topic=>topic.id===topicId)?.photoPageIds;
  const from=ids?.indexOf(source),to=ids?.indexOf(target);
  if(!(from>=0&&to>=0))throw Error('Mova as imagens dentro da mesma seção.');
  const destination=relativeIndex(from,to,after),step=Math.sign(destination-from);
  const catalog=fullCatalog(input,base);
  let document=input;
  for(let index=from;index!==destination;index+=step){
    document=moveStoryPhoto(document,topicId,ids[index],step,catalog);
  }
  return {document,id:ids[destination]};
}

export function movePageTo(input,source,target,after,base){
  const topic=input.story?.topics.find(topic=>topic.pageIds.includes(source));
  if(topic)return movePhotoTo(input,topic.id,source,target,after,base);
  const from=input.pages.findIndex(page=>page.id===source),to=input.pages.findIndex(page=>page.id===target);
  if(from<0||to<0||input.pages[from].sectionId!==input.pages[to].sectionId)throw Error('Mova páginas dentro da mesma seção.');
  return moveSelected(input,source,relativeIndex(from,to,after)-from,base);
}

export function moveSectionTo(input,source,target,after,base){
  const groups=input.story?.topics??input.sections;
  const from=groups?.findIndex(group=>group.id===source),to=groups?.findIndex(group=>group.id===target);
  if(!(from>=0&&to>=0))throw Error('Seção não encontrada.');
  const next=relativeIndex(from,to,after);
  if(input.story)return moveStoryTopic(input,source,next-from,fullCatalog(input,base));
  const project=clone(input);
  project.sections.splice(next,0,project.sections.splice(from,1)[0]);
  const order=new Map(project.sections.map((section,index)=>[section.id,index]));
  project.pages.sort((a,b)=>order.get(a.sectionId)-order.get(b.sectionId));
  readSequence(project,fullCatalog(project,base),null);
  return project;
}
