const get = id => document.getElementById(id);
const frame = get('chapter-frame'), stage = get('stage'), form = get('editor');
const language = get('lang'), status = get('status'), save = get('save'), toggle = get('toggle-editor');
const localizedFields = ['title','summary','contactName'], channels = ['email','phone'];
const editable = [...localizedFields,...channels];
const entries = get('entries'), insertion = get('add-entry');
const entryTypes = {
  contact:{name:'Contato',label:'Nome ou equipe',body:'Função ou área (opcional)',fields:['email','phone','whatsapp']},
  info:{name:'Informação',label:'Título da informação',body:'Texto',fields:['url']},
};
const entryLimit = 30;
let draft, version, ready = false, saving = false, dirty = false;
let refresh, drag;

async function request(init) {
  const response = await fetch('/mesa-api/contact',init);
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Não foi possível acessar o contato.');
  return result;
}

function preview() {
  clearTimeout(refresh);
  if (draft && ready) frame.contentWindow.postMessage({type:'mesa:contact-draft',state:draft,language:language.value},location.origin);
}

function setStatus() {
  document.body.toggleAttribute('data-dirty',dirty);
  save.disabled = !dirty || saving;
  insertion.inert = saving || draft.entries.length >= entryLimit;
  status.textContent = saving ? 'Salvando…' : dirty ? 'Alterações pendentes' : version.etag === '0' ? 'Sessão de teste' : 'Prévia salva';
}

function showError(message) {
  const error = get('error');
  error.textContent = message;
  error.hidden = !message;
}

function renderFields() {
  if (!draft) return;
  for (const field of localizedFields) get(field).value = draft.copy[language.value][field];
  for (const field of channels) get(field).value = draft[field];
  for (const entry of draft.entries) renderEntryFields(get(entry.id),entry);
}

function entryCaption(row,entry) {
  const copy = entry.copy[language.value];
  row.querySelector('.entry-label').textContent = copy.label.trim()
    || Object.values(entry.copy).find(value=>value.label.trim())?.label
    || (entry.type === 'contact' ? 'Novo contato' : 'Nova informação');
}

function renderEntryFields(row,entry) {
  for (const input of row.querySelectorAll('[data-field]')) {
    input.value = entry.copy[language.value][input.dataset.field] ?? entry[input.dataset.field];
  }
  entryCaption(row,entry);
}

function renderEntries(openId) {
  cancelDrag();
  const template = get('entry-template');
  entries.replaceChildren(...draft.entries.map((entry,index)=>{
    const row = template.content.firstElementChild.cloneNode(true);
    const config = entryTypes[entry.type];
    row.id = entry.id;
    row.dataset.entry = entry.id;
    row.open = entry.id === openId;
    row.querySelector('.entry-type').textContent = config.name;
    for (const input of row.querySelectorAll('[data-field]')) {
      const key = input.dataset.field;
      const label = row.querySelector(`[data-label="${key}"]`);
      if (key !== 'label' && key !== 'body' && !config.fields.includes(key)) {
        label.remove();
        input.remove();
        continue;
      }
      input.id = entry.id+'-'+key;
      label.htmlFor = input.id;
      if (config[key]) label.textContent = config[key];
    }
    row.querySelector('[data-action="up"]').disabled = index === 0;
    row.querySelector('[data-action="down"]').disabled = index === draft.entries.length-1;
    renderEntryFields(row,entry);
    return row;
  }));
  get('entries-empty').hidden = draft.entries.length > 0;
}

function edit(field,entryId) {
  if (!draft || saving) return;
  const input = get(entryId ? entryId+'-'+field : field);
  if (!input || !form.contains(input)) return;
  form.hidden = false;
  toggle.setAttribute('aria-expanded','true');
  for (const group of form.querySelectorAll('details')) {
    if (group.contains(input)) group.open = true;
  }
  input.focus();
}

function closeEditor() {
  cancelDrag();
  form.hidden = true;
  toggle.setAttribute('aria-expanded','false');
  toggle.focus({preventScroll:true});
}

function setLanguage(value) {
  if (![...language.options].some(option=>option.value===value) || value===language.value) return;
  language.value = value;
  renderFields();
}

window.addEventListener('message',event=>{
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  const {type,field,entryId,language:active} = event.data || {};
  if (type === 'mesa:contact-ready') {
    ready = true;
    get('frame-status').hidden = true;
    if (!dirty) setLanguage(active);
    preview();
  }
  if (type === 'mesa:contact-edit' && (editable.includes(field) || draft?.entries.some(entry=>entry.id===entryId))) edit(field,entryId);
  if (type === 'mesa:contact-dismiss' && !form.hidden) closeEditor();
  if (type === 'mesa:contact-language') setLanguage(active);
});

language.addEventListener('change',()=>{renderFields();preview();});
toggle.onclick = () => { if(form.hidden) edit('title'); else closeEditor(); };
get('close-editor').onclick = closeEditor;
form.addEventListener('keydown',event=>{if(event.key==='Escape')closeEditor();});
form.addEventListener('invalid',event=>{
  const input = event.target;
  if (input.id) edit(input.dataset.field ?? input.id,input.closest('[data-entry]')?.dataset.entry);
},true);

function changed() {
  dirty = JSON.stringify(draft)!==JSON.stringify(version.state);
  setStatus();
  showError('');
  clearTimeout(refresh);
  refresh = setTimeout(preview,70);
}

function moveEntry(index,next) {
  const openId = entries.querySelector('.contact-entry[open]')?.id;
  const [entry] = draft.entries.splice(index,1);
  draft.entries.splice(next,0,entry);
  renderEntries(openId);
  changed();
}

function cancelDrag() {
  if (!drag) return;
  const {handle,pointer,row,target,frame:pending} = drag;
  drag = null;
  cancelAnimationFrame(pending);
  delete row.dataset.dragging;
  if (target) delete target.dataset.drop;
  if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
}

function updateDrop(autoscroll) {
  const {x,y,rows,target} = drag;
  const pane = form.getBoundingClientRect();
  if (target) delete target.dataset.drop;
  if (x < pane.left || x > pane.right || y < pane.top || y > pane.bottom) {
    drag.next = -1;
    drag.target = null;
    return false;
  }
  const previous = form.scrollTop;
  if (autoscroll) {
    const top = form.querySelector('.pane-bar').getBoundingClientRect().bottom;
    const zone = Math.min(50,(pane.bottom-top)/3);
    const edge = y < top+zone ? y-top-zone : Math.max(0,y-pane.bottom+zone);
    if (edge) form.scrollTop += Math.sign(edge)*Math.min(18,Math.ceil(Math.abs(edge)/3));
  }
  const before = rows.findIndex(row=>{
    const rect = row.getBoundingClientRect();
    return y < rect.top+rect.height/2;
  });
  drag.next = before < 0 ? rows.length : before;
  drag.target = before < 0 ? rows.at(-1) : rows[before];
  drag.target.dataset.drop = before < 0 ? 'after' : 'before';
  return form.scrollTop !== previous;
}

function scheduleDrop() {
  if (drag.frame) return;
  drag.frame = requestAnimationFrame(()=>{
    drag.frame = 0;
    if (updateDrop(true)) scheduleDrop();
  });
}

entries.addEventListener('pointerdown',event=>{
  const handle = event.target.closest('.entry-grip');
  if (!handle || saving || drag || !event.isPrimary || event.button !== 0) return;
  const row = handle.closest('.contact-entry');
  const rows = [...entries.children];
  if (rows.length < 2) return;
  const index = rows.indexOf(row);
  rows.splice(index,1);
  drag = {handle,row,rows,index,pointer:event.pointerId,start:event.clientY,active:false,next:index};
  handle.setPointerCapture(event.pointerId);
  event.preventDefault();
});
entries.addEventListener('pointermove',event=>{
  if (drag?.pointer !== event.pointerId) return;
  if (!drag.active && Math.abs(event.clientY-drag.start) < 5) return;
  drag.active = true;
  drag.row.dataset.dragging = '';
  drag.x = event.clientX;
  drag.y = event.clientY;
  scheduleDrop();
});
entries.addEventListener('pointerup',event=>{
  if (drag?.pointer !== event.pointerId) return;
  const {row,index,active} = drag;
  drag.x = event.clientX;
  drag.y = event.clientY;
  if (active) updateDrop(false);
  const next = drag.next;
  cancelDrag();
  if (!active || next < 0 || next === index) return;
  moveEntry(index,next);
  get(row.id).querySelector('summary').scrollIntoView({block:'nearest'});
});
for (const type of ['pointercancel','lostpointercapture']) {
  entries.addEventListener(type,event=>{if (drag?.pointer === event.pointerId) cancelDrag();});
}
document.addEventListener('keydown',event=>{
  if (event.key !== 'Escape' || !drag) return;
  event.stopPropagation();
  cancelDrag();
},true);

insertion.addEventListener('click',event=>{
  const type = event.target.dataset.add;
  if (!entryTypes[type] || insertion.inert) return;
  const entry = {
    id:'contato-'+crypto.randomUUID(),
    type,
    copy:Object.fromEntries([...language.options].map(option=>[option.value,{label:'',body:''}])),
    ...Object.fromEntries(entryTypes[type].fields.map(field=>[field,''])),
  };
  draft.entries.push(entry);
  insertion.open = false;
  renderEntries(entry.id);
  edit('label',entry.id);
  changed();
});
insertion.addEventListener('keydown',event=>{
  if (event.key === 'Escape' && insertion.open) {
    insertion.open = false;
    insertion.querySelector('summary').focus();
  }
});
document.addEventListener('click',event=>{
  if (!insertion.contains(event.target)) insertion.open = false;
});

entries.addEventListener('click',event=>{
  if (event.target.closest('.entry-grip')) {
    event.preventDefault();
    return;
  }
  const action = event.target.dataset.action;
  if (!action || saving) return;
  const id = event.target.closest('[data-entry]').dataset.entry;
  const index = draft.entries.findIndex(entry=>entry.id===id);
  if (action === 'remove') {
    draft.entries.splice(index,1);
    renderEntries();
    const neighbor = draft.entries[index] ?? draft.entries[index-1];
    const follow = neighbor ? get(neighbor.id) : get('entries-group');
    follow.querySelector('summary').focus();
    changed();
  } else {
    const next = index + (action === 'up' ? -1 : 1);
    moveEntry(index,next);
    const button = get(id).querySelector(`[data-action="${action}"]`);
    (button.disabled ? get(id).querySelector('summary') : button).focus();
  }
});

form.addEventListener('input',event=>{
  if (!draft || saving) return;
  const {id,value,dataset} = event.target;
  const row = event.target.closest('[data-entry]');
  if (row) {
    const entry = draft.entries.find(entry=>entry.id===row.dataset.entry);
    const field = dataset.field;
    const copy = entry.copy[language.value];
    (Object.hasOwn(copy,field) ? copy : entry)[field] = value;
    entryCaption(row,entry);
  } else {
    if (!editable.includes(id)) return;
    const section = localizedFields.includes(id) ? draft.copy[language.value] : draft;
    section[id] = value;
  }
  changed();
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (save.disabled) return;
  const unnamed = draft.entries.find(entry=>!Object.values(entry.copy).some(value=>value.label.trim()));
  if (unnamed) {
    edit('label',unnamed.id);
    showError('Dê um nome ao contato ou à informação antes de salvar.');
    return;
  }
  cancelDrag();
  saving = true;
  form.querySelector('fieldset').disabled = true;
  setStatus();
  try {
    version = await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:draft,etag:version.etag})});
    draft = structuredClone(version.state);
    dirty = false;
    renderFields();
    preview();
    showError('');
  } catch (error) {
    showError(error.message);
  } finally {
    saving = false;
    form.querySelector('fieldset').disabled = false;
    setStatus();
  }
});
window.addEventListener('beforeunload',event=>{
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
});

const sizes = [...document.querySelectorAll('.viewport-switch [data-size]')];
for (const button of sizes) button.onclick = () => {
  stage.dataset.size = button.dataset.size;
  for (const option of sizes) option.setAttribute('aria-pressed',String(option===button));
};
new ResizeObserver(()=>{
  const scale = Math.min(1,Math.max(.1,(stage.clientWidth-24)/390),Math.max(.1,(stage.clientHeight-24)/844));
  stage.style.setProperty('--device-scale',String(scale));
}).observe(stage);

request().then(value=>{
  version = value;
  version.state.entries ??= [];
  draft = structuredClone(version.state);
  form.querySelector('fieldset').disabled = toggle.disabled = false;
  renderEntries();
  renderFields();
  preview();
  setStatus();
}).catch(error=>{
  showError(error.message);
  status.textContent = 'Sessão indisponível';
});
