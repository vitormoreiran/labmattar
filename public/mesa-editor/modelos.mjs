import { models } from './modelos-data.mjs';
import { dimensionsFor } from '../composicao-document.mjs';

const get = id => document.getElementById(id);
const collection = get('model-collection');
const dialog = get('model-dialog');
const form = dialog.querySelector('form');
const projectName = get('project-name');
const status = get('model-status');
const cancel = get('cancel-model');
const submit = form.querySelector('[type="submit"]');
const preview = get('model-preview');
const previewImage = get('model-image');
const expandedPreview = get('model-preview-dialog');
const previous = get('model-prev'), next = get('model-next');
const options = new Map();
const groupFromRoute={documentos:'Documentos',composicoes:'Páginas'};
const group=groupFromRoute[new URLSearchParams(location.search).get('grupo')];
let selected = models.find(model=>model.group===group)??models[0], pageIndex = 0, pending;
const previewURL = (model,page) => '/mesa-editor/modelos/'+model.id+'-'+page+'.webp?format='+model.format+'&rev=20261202';

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showPage(index) {
  pageIndex = index;
  const page = selected.pages[index];
  previewImage.alt = page.title.replace(/\n/g,' ');
  const {width,height} = dimensionsFor(selected.format,1920);
  previewImage.width = width;
  previewImage.height = height;
  previewImage.src = previewURL(selected,index+1);
  get('model-page').textContent = page.name;
  get('model-page-count').textContent = (index+1)+' / '+selected.pages.length;
  previous.disabled = index === 0;
  next.disabled = index === selected.pages.length - 1;
}

function select(model) {
  selected = model;
  for (const [id,button] of options) button.setAttribute('aria-pressed',id === model.id);
  get('model-name').textContent = model.name;
  const length = model.pages.length;
  get('model-meta').textContent = model.formatLabel+' · '+(length === 1 ? '1 página' : length+' páginas');
  get('model-purpose').textContent = model.purpose;
  get('model-pager').hidden = length === 1;
  get('model-study').hidden = model.id !== 'proposta';
  showPage(0);
}

function openModel() {
  get('model-dialog-title').textContent = selected.name;
  projectName.value = selected.projectName;
  status.textContent = '';
  dialog.showModal();
  projectName.select();
}

function busy(value) {
  cancel.disabled = submit.disabled = projectName.disabled = value;
}

if (window.top === window) {
  location.replace('/mesa-unificada#acervo');
} else {
  for (const [group,id] of [['Páginas','model-pages'],['Documentos','model-documents']]) {
    const section = element('section','','model-group');
    const heading = element('h2',group);
    heading.id = id;
    section.setAttribute('aria-labelledby',id);
    section.append(heading);
    for (const model of models.filter(model => model.group === group)) {
      const button = element('button','','model-option');
      button.type = 'button';
      button.setAttribute('aria-controls','model-detail');
      button.setAttribute('aria-label',model.name);
      const visual=element('span','','model-option-visual');
      const sheets=Math.min(3,model.pages.length);
      visual.toggleAttribute('data-stack',sheets>1);
      for(let page=sheets;page>=1;page--){
        const image=element('img');
        image.src=previewURL(model,page);
        image.alt='';
        visual.append(image);
      }
      const name=element('span',model.name,'model-option-caption');
      const format=model.format==='a4'?'A4 vertical':model.formatLabel;
      name.append(element('small',format+' · '+(model.pages.length===1?'1 página':model.pages.length+' páginas')));
      button.append(visual,name);
      button.onclick = () => { if (selected !== model) select(model); };
      options.set(model.id,button);
      section.append(button);
    }
    collection.append(section);
  }
  select(selected);
}

previous.onclick = () => showPage(pageIndex-1);
next.onclick = () => showPage(pageIndex+1);
preview.onclick = () => {
  const {title,body,fields=[]} = selected.pages[pageIndex];
  get('model-preview-title').textContent = title.replace(/\n/g,' ');
  get('model-preview-image').src = previewImage.src;
  get('model-preview-copy').textContent = [
    ...fields.map(({label,value})=>label+' · '+value),
    body || '',
    ...(selected.footer?[selected.footer+' · '+String(pageIndex+1).padStart(2,'0')]:[]),
  ].filter(Boolean).join('\n');
  expandedPreview.showModal();
};
get('model-preview-close').onclick = () => expandedPreview.close();
get('use-model').onclick = openModel;
cancel.onclick = () => dialog.close();
dialog.addEventListener('cancel',event => { if (pending) event.preventDefault(); });
form.addEventListener('submit',event => {
  event.preventDefault();
  const name = projectName.value.trim();
  if (!name || pending) {
    if (!pending) { status.textContent = 'Informe o nome do projeto.'; projectName.focus(); }
    return;
  }
  pending = crypto.randomUUID();
  busy(true);
  status.textContent = 'Abrindo o modelo em Montar…';
  window.parent.postMessage({type:'mesa:create-from-model',request:pending,id:selected.id,name},location.origin);
});

window.addEventListener('message',event => {
  if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'mesa:model-result' || event.data.request !== pending) return;
  pending = undefined;
  busy(false);
  if (event.data.error) status.textContent = event.data.error;
  else dialog.close();
});
