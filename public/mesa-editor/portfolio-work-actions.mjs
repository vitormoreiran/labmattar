import { portfolioSources } from './portfolio-creation.mjs';
import { libraryList } from '/lab-project-library.mjs';

export function createWorkActions({getProject}) {
  if (window.parent===window) return;
  const get = id=>document.getElementById(id);
  const pageAction = get('create-from-work'), dialog = get('work-creation');
  const form = get('work-creation-form'), name = get('work-creation-name'), scope = get('work-materials');
  const feedback = get('work-feedback'), submit = get('work-create-submit'), formats = get('work-format');
  const prior = get('work-drafts');
  let pending, snapshot, sources;
  pageAction.hidden=false;

  function title() {
    const prefix = formats.value==='editorial' ? 'Dossiê / ' : 'Apresentação / ';
    return (prefix+snapshot.title).slice(0,120);
  }
  function row(entry,kind,index) {
    const label = document.createElement('label'), check = document.createElement('input');
    check.type='checkbox';
    check.name=kind;
    check.value=String(index);
    check.checked=true;
    const text = document.createElement('span');
    text.textContent=(entry.cover?'Capa · ':'')+(entry.label||'Vídeo '+(index+1));
    label.append(check,text);
    return label;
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
  pageAction.onclick = ()=>{
    const selected = getProject();
    if (!selected || pending || dialog.open) return;
    snapshot=structuredClone(selected);
    sources=portfolioSources(snapshot);
    formats.value='presentation';
    name.value=title();
    scope.replaceChildren(...[
      ...sources.photos.map((entry,index)=>row(entry,'photo',index)),
      ...sources.videos.map((entry,index)=>row(entry,'video',index)),
    ]);
    get('work-materials-group').hidden=!sources.photos.length&&!sources.videos.length;
    get('work-materials-group').open=false;
    get('work-materials-label').textContent='Mídias selecionadas · '+(sources.photos.length+sources.videos.length);
    get('work-video-note').hidden=!sources.videos.length;
    get('work-drafts-group').hidden=true;
    get('work-drafts-group').open=false;
    get('work-include-copy').checked=true;
    feedback.textContent='';
    dialog.showModal();
    name.focus();
    libraryList().then(records=>fillDrafts(records,selected.id)).catch(()=>{});
  };
  formats.onchange = ()=>{name.value=title();};
  get('work-creation-close').onclick = ()=>{if (!pending) dialog.close();};
  dialog.addEventListener('cancel',event=>{if(pending)event.preventDefault();});
  form.onsubmit = event=>{
    event.preventDefault();
    if (pending || !name.value.trim()) return;
    const selected = new FormData(form);
    const {id,title,category,year,summary,body} = snapshot;
    pending=crypto.randomUUID();
    form.querySelector('fieldset').disabled=true;
    submit.disabled=true;
    feedback.textContent='Montando o rascunho…';
    window.parent.postMessage({
      type:'mesa:create-from-work',request:pending,payload:{
        project:{id,title,category,year,summary,body},
        name:name.value.trim(),format:formats.value,useCopy:get('work-include-copy').checked,
        photos:selected.getAll('photo').map(index=>sources.photos[Number(index)]),
        videos:selected.getAll('video').map(index=>sources.videos[Number(index)]),
      },
    },location.origin);
  };
  scope.addEventListener('change',()=>{
    const selected = scope.querySelectorAll('input:checked').length;
    get('work-materials-label').textContent='Mídias selecionadas · '+selected;
  });
  window.addEventListener('message',event=>{
    if (event.origin!==location.origin || event.source!==window.parent || event.data?.type!=='mesa:work-result' || event.data.request!==pending) return;
    pending=null;
    form.querySelector('fieldset').disabled=false;
    submit.disabled=false;
    feedback.textContent=event.data.error||'';
    if (!event.data.error) dialog.close();
  });
}
