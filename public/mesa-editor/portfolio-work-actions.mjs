import { portfolioSources } from './portfolio-creation.mjs';
import { assetURL, portfolioVideoURL } from './acervo-reference.mjs';
import { libraryList } from '/lab-project-library.mjs';

export function createWorkActions({getProject}) {
  if (window.parent===window) return;
  const get = id=>document.getElementById(id);
  const pageAction = get('create-from-work'), dialog = get('work-creation');
  const form = get('work-creation-form'), name = get('work-creation-name'), scope = get('work-materials');
  const feedback = get('work-feedback'), submit = get('work-create-submit'), formats = get('work-format');
  const prior = get('work-drafts');
  const cover=get('work-cover'), coverPreview=get('work-cover-preview'), copyMode=get('work-copy-mode'), captions=get('work-captions');
  let pending, snapshot, sources, autoName;
  pageAction.hidden=false;

  function title() {
    const prefix = formats.value==='editorial' ? 'Dossiê · ' : '';
    return (prefix+snapshot.title).slice(0,120);
  }
  function row(entry,kind,index,selected=false) {
    const label = document.createElement('label'), check = document.createElement('input');
    check.type='checkbox';
    check.name=kind;
    check.value=String(index);
    check.checked=selected;
    const text = document.createElement('span');
    text.textContent=(kind==='video'?(entry.key?'Vídeo MP4 · ':'YouTube · '):entry.cover?'Capa · ':'')+(entry.label||'Vídeo '+(index+1));
    label.append(check,text);
    return label;
  }
  const selectedPhotos=()=>[...scope.querySelectorAll('input[name="photo"]:checked')].map(check=>Number(check.value));
  function renderCover(){
    const photo=cover.value==='none'?null:sources.photos[Number(cover.value)];
    coverPreview.hidden=!photo;
    if(photo)coverPreview.src=assetURL(photo.key);
    else coverPreview.removeAttribute('src');
  }
  function updateMaterials(preserve=true){
    const selection=selectedPhotos(), previous=cover.value;
    cover.replaceChildren(...selection.map(index=>{
      const photo=sources.photos[index];
      return new Option((photo.cover?'Capa da obra':'Imagem '+(index+1))+' · '+photo.label.slice(0,64),String(index));
    }),new Option('Sem fotografia','none'));
    cover.value=preserve&&[...cover.options].some(option=>option.value===previous)?previous:
      String(selection.find(index=>sources.photos[index].cover)??selection[0]??'none');
    get('work-cover-field').hidden=formats.value==='editorial'||!sources.photos.length;
    renderCover();
    const mp4=sources.videos.filter(video=>video.key).length;
    get('work-materials-label').textContent='Mídias selecionadas · '+scope.querySelectorAll('input:checked').length+(mp4?' · MP4 disponível':'');
  }
  cover.addEventListener('change',renderCover);
  coverPreview.addEventListener('error',()=>{coverPreview.hidden=true;});

  async function checkPhotos(photos){
    for(let start=0;start<photos.length;start+=8){
      await Promise.all(photos.slice(start,start+8).map(async photo=>{
        const image=new Image();
        image.src=assetURL(photo.key);
        let timer;
        try{
          await Promise.race([image.decode(),new Promise((_,reject)=>{timer=setTimeout(reject,15000);})]);
        }catch{throw Error('Confira ou substitua esta imagem na ficha: '+photo.label.slice(0,88));}
        finally{clearTimeout(timer);}
      }));
    }
  }
  function fillDrafts(records,id) {
    if (snapshot?.id!==id || !dialog.open) return;
    const drafts = records.filter(record=>record.source?.projectId===id).sort((a,b)=>b.updatedAt-a.updatedAt);
    prior.replaceChildren(...drafts.map(record=>{
      const link = document.createElement('a');
      link.href='/mesa-unificada#montar/rascunho/'+encodeURIComponent(record.id);
      link.target='_top';
      link.textContent=record.name;
      return link;
    }));
    get('work-drafts-group').hidden=!drafts.length;
  }
  function open(preselectedVideo){
    const selected = getProject();
    if (!selected || pending || dialog.open) return;
    snapshot=structuredClone(selected);
    sources=portfolioSources(snapshot);
    formats.value='presentation';
    name.value=autoName=title();
    const chief=sources.photos.findIndex(photo=>photo.cover);
    const order=Array.from(sources.photos.keys()).sort((a,b)=>(b===chief)-(a===chief));
    const defaultPhotos=new Set(order.slice(0,4));
    scope.replaceChildren(...[
      ...sources.videos.map((entry,index)=>row(entry,'video',index,entry.id===preselectedVideo)),
      ...sources.photos.map((entry,index)=>row(entry,'photo',index,defaultPhotos.has(index))),
    ]);
    get('work-materials-group').hidden=!sources.photos.length&&!sources.videos.length;
    get('work-materials-group').open=Boolean(preselectedVideo);
    updateMaterials(false);
    const note=get('work-video-note');
    note.hidden=!sources.videos.length;
    note.textContent=[
      sources.videos.some(video=>video.key)&&'O MP4 ganha uma página com controles de reprodução.',
      sources.videos.some(video=>video.url)&&'O YouTube entra como referência com o endereço do vídeo.',
    ].filter(Boolean).join(' ');
    get('work-drafts-group').hidden=true;
    get('work-drafts-group').open=false;
    copyMode.value='summary';
    captions.checked=false;
    feedback.textContent='';
    dialog.showModal();
    name.focus();
    libraryList().then(records=>fillDrafts(records,selected.id)).catch(()=>{});
  }
  pageAction.onclick=()=>open();
  formats.onchange = ()=>{
    if(name.value===autoName)name.value=title();
    autoName=title();
    copyMode.value=formats.value==='editorial'?'full':'summary';
    captions.checked=formats.value==='editorial';
    updateMaterials();
  };
  get('work-creation-close').onclick = ()=>{if (!pending) dialog.close();};
  dialog.addEventListener('cancel',event=>{if(pending)event.preventDefault();});
  form.onsubmit = async event=>{
    event.preventDefault();
    if (pending || !name.value.trim()) return;
    const selected = new FormData(form);
    const {id,title,category,year,summary,body} = snapshot;
    const photos=selected.getAll('photo').map(index=>sources.photos[Number(index)]);
    const videos=selected.getAll('video').map(index=>sources.videos[Number(index)]);
    const coverId=cover.value==='none'?null:sources.photos[Number(cover.value)]?.id;
    const payload={project:{id,title,category,year,summary,body},name:name.value.trim(),format:formats.value,copyMode:copyMode.value,includeCaptions:captions.checked,photos,videos,coverId};
    pending=crypto.randomUUID();
    form.querySelector('fieldset').disabled=true;
    submit.disabled=true;
    feedback.textContent='Conferindo as mídias…';
    try{
      if(photos.length+videos.length>99)throw Error('Escolha até 99 mídias para a apresentação.');
      await Promise.all([checkPhotos(photos),...videos.filter(video=>video.key).map(async video=>{
        const response=await fetch(portfolioVideoURL(video.key),{method:'HEAD'});
        if(!response.ok||!response.headers.get('content-type')?.startsWith('video/mp4'))
          throw Error('O MP4 da ficha está indisponível na prévia.');
      })]);
      feedback.textContent='Montando o rascunho…';
      window.parent.postMessage({type:'mesa:create-from-work',request:pending,payload},location.origin);
    }catch(error){
      pending=null;
      form.querySelector('fieldset').disabled=false;
      submit.disabled=false;
      feedback.textContent=error.message;
    }
  };
  scope.addEventListener('change',()=>updateMaterials());
  window.addEventListener('message',event=>{
    if (event.origin!==location.origin || event.source!==window.parent || event.data?.type!=='mesa:work-result' || event.data.request!==pending) return;
    pending=null;
    form.querySelector('fieldset').disabled=false;
    submit.disabled=false;
    feedback.textContent=event.data.error||'';
    if (!event.data.error) dialog.close();
  });
  return open;
}
