const get = id => document.getElementById(id);
const frame = get('chapter-frame'), stage = get('stage'), form = get('editor');
const language = get('lang'), status = get('status'), save = get('save'), toggle = get('toggle-editor');
const localizedFields = ['title','summary','contactName'], channels = ['email','phone'];
const editable = [...localizedFields,...channels];
let draft, version, ready = false, saving = false, dirty = false;
let refresh;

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
}

function edit(field) {
  if (!draft || saving) return;
  form.hidden = false;
  toggle.setAttribute('aria-expanded','true');
  const input = get(field);
  input.closest('details').open = true;
  input.focus();
}

function closeEditor() {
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
  const {type,field,language:active} = event.data || {};
  if (type === 'mesa:contact-ready') {
    ready = true;
    get('frame-status').hidden = true;
    if (!dirty) setLanguage(active);
    preview();
  }
  if (type === 'mesa:contact-edit' && editable.includes(field)) edit(field);
  if (type === 'mesa:contact-dismiss' && !form.hidden) closeEditor();
  if (type === 'mesa:contact-language') setLanguage(active);
});

language.addEventListener('change',()=>{renderFields();preview();});
toggle.onclick = () => { if(form.hidden) edit('title'); else closeEditor(); };
get('close-editor').onclick = closeEditor;
form.addEventListener('keydown',event=>{if(event.key==='Escape')closeEditor();});
form.addEventListener('input',event=>{
  const {id,value} = event.target;
  if (!draft || saving || !editable.includes(id)) return;
  const section = localizedFields.includes(id) ? draft.copy[language.value] : draft;
  section[id] = value;
  dirty = JSON.stringify(draft)!==JSON.stringify(version.state);
  setStatus();
  showError('');
  clearTimeout(refresh);
  refresh = setTimeout(preview,70);
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (save.disabled) return;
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
  draft = structuredClone(version.state);
  form.querySelector('fieldset').disabled = toggle.disabled = false;
  renderFields();
  preview();
  setStatus();
}).catch(error=>{
  showError(error.message);
  status.textContent = 'Sessão indisponível';
});
