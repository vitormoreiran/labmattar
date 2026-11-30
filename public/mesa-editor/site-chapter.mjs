import { installEditorialHistory } from './editor-history.mjs';

const get=id=>document.getElementById(id);
const gastro=new URLSearchParams(location.search).get('chapter')==='gastro';
const kind=gastro?'gastro':'invitation-copy';
const title=gastro?'Gastroperformance':'Apresentação por convite';
const path=gastro?'/capitulo-1':'/capitulo-4';
const scenes={abertura:'Manifesto',gastroperformance:'Gastroperformance','simone-mattar':'Simone Mattar',assinatura:'Assinatura'};
const labels={title:'Título',summary:'Texto de abertura',body:'Parágrafos',ctaLabel:'Texto do link para o Portfólio',kicker:'Identificação',subtitle:'Complemento do título',intro:'Orientação do convite',label:'Rótulo do código',placeholder:'Exemplo no campo',button:'Texto do botão',feedback:'Orientação abaixo do campo'};
const form=get('editor'),frame=get('chapter-frame'),toggle=get('toggle-editor'),scene=get('scene'),lang=get('lang'),save=get('save'),stage=get('stage');
let baseline,draft,ready=false,busy=false,dirty=false,timer;
get('chapter-number').textContent='Site / Capítulo '+(gastro?'01':'04');
get('chapter-name').textContent=title;
get('saved').href=path;
frame.src=path+'?mesa=1';
frame.title=title+' · capítulo completo';

async function request(url,options) {
  const response=await fetch(url,options);
  const data=response.status===204?null:await response.json();
  if(!response.ok)throw Error(data.error||'Não foi possível acessar a prévia.');
  return data;
}
const endpoint='/mesa-api/'+kind;
const write=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});

function preview(seek=false){
  clearTimeout(timer);
  if(draft&&ready)frame.contentWindow.postMessage({type:'mesa:site-draft',kind,state:draft,language:lang.value,scene:scene.value,seek},location.origin);
}
function error(text=''){get('error').textContent=text;get('error').hidden=!text;}
function state(){
  dirty=Boolean(draft&&JSON.stringify(draft)!==JSON.stringify(baseline.state));
  document.body.toggleAttribute('data-dirty',dirty);
  save.disabled=!dirty||busy;
  get('status').textContent=busy?'Salvando…':dirty?'Alterações pendentes':baseline.etag==='0'?'Sessão de teste':'Prévia salva';
}
function render(){
  const copy=gastro?draft[lang.value][scene.value]:draft[lang.value];
  get('editing-section').textContent=gastro?scenes[scene.value]:'Texto da entrada';
  get('native-fields').replaceChildren(...Object.entries(copy).map(([key,value])=>{
    const row=document.createElement('div'),label=document.createElement('label');
    const long=Array.isArray(value)||['summary','intro','feedback'].includes(key)||gastro&&key==='title';
    const input=document.createElement(long?'textarea':'input');
    input.id='native-'+key;
    label.htmlFor=input.id;
    label.textContent=labels[key];
    if(long){input.rows=key==='body'?10:3;}
    input.maxLength=key==='body'?52_000:['summary','intro','feedback'].includes(key)?900:220;
    input.required=key!=='body';
    input.value=Array.isArray(value)?value.join('\n\n'):value;
    input.oninput=()=>{
      copy[key]=Array.isArray(value)?input.value.split(/\n\s*\n/).filter(line=>line.trim()):input.value;
      error();
      state();
      clearTimeout(timer);
      timer=setTimeout(()=>preview(),140);
    };
    row.append(label,input);
    return row;
  }));
}
function edit(field){
  form.hidden=false;
  toggle.setAttribute('aria-expanded','true');
  (get('native-'+(field||'title'))||form.querySelector('input,textarea'))?.focus();
}
function close(){
  form.hidden=true;
  toggle.setAttribute('aria-expanded','false');
  toggle.focus();
}
window.addEventListener('message',event=>{
  if(event.source!==frame.contentWindow||event.origin!==location.origin||event.data?.kind!==kind)return;
  if(event.data.type==='mesa:site-ready'){ready=true;get('frame-status').hidden=true;preview();}
  if(event.data.type==='mesa:site-language'&&draft&&lang.value!==event.data.language){
    lang.value=event.data.language;
    render();
  }
  if(event.data.type!=='mesa:site-edit'||!draft||busy)return;
  if(gastro&&scenes[event.data.scene]&&scene.value!==event.data.scene){scene.value=event.data.scene;render();}
  edit(event.data.field);
});
scene.onchange=()=>{render();preview(true);};
lang.onchange=()=>{render();preview();};
toggle.onclick=()=>{if(form.hidden)edit();else close();};
get('close-editor').onclick=close;
form.onsubmit=async event=>{
  event.preventDefault();
  if(!dirty||busy)return;
  busy=true;
  form.querySelector('fieldset').disabled=true;
  state();
  try{
    baseline=await write(endpoint,{state:draft,etag:baseline.etag});
    draft=structuredClone(baseline.state);
    render();
    preview();
  }catch(failure){error(failure.message);}
  finally{busy=false;form.querySelector('fieldset').disabled=false;state();}
};
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
for(const button of document.querySelectorAll('[data-size][aria-pressed]'))button.onclick=()=>{
  stage.dataset.size=button.dataset.size;
  for(const peer of document.querySelectorAll('[data-size][aria-pressed]'))peer.setAttribute('aria-pressed',String(peer===button));
};
new ResizeObserver(()=>stage.style.setProperty('--device-scale',Math.min(1,stage.clientWidth/390,stage.clientHeight/844))).observe(stage);

function installInvitations(){
  const dialog=get('invitation-manager'), list=get('invite-list'), options=get('invite-review'), feedback=get('invite-feedback'), trigger=get('invites');
  const api='/mesa-api/invitations';
  async function refresh(message){
    const {reviews,invitations}=await request(api);
    options.replaceChildren(...reviews.map(item=>new Option(item.title,item.token)));
    get('create-invite').disabled=!reviews.length;
    feedback.textContent=message||(!reviews.length?'Crie um link de revisão em Montar para usar como destino.':!invitations.length?'Nenhum convite ativo.':'');
    list.replaceChildren(...invitations.map(item=>{
      const row=document.createElement('li'), data=document.createElement('div'), title=document.createElement('strong'), code=document.createElement('code');
      const actions=document.createElement('div'), copy=document.createElement('button'), revoke=document.createElement('button');
      title.textContent=item.title;code.textContent=item.code.toUpperCase();data.append(title,code);
      copy.textContent='Copiar código';copy.type='button';
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(code.textContent);feedback.textContent='Código copiado.';}catch{feedback.textContent='Selecione o código para copiar.';}};
      revoke.textContent='Revogar';revoke.type='button';
      revoke.onclick=async()=>{
        if(!confirm('Revogar este convite?'))return;
        try{await request(api+'/'+item.id,{method:'DELETE'});await refresh('Convite revogado.');}
        catch(failure){feedback.textContent=failure.message;}
      };
      actions.append(copy,revoke);row.append(data,actions);return row;
    }));
  }
  trigger.hidden=false;
  trigger.onclick=()=>{dialog.showModal();refresh().catch(failure=>feedback.textContent=failure.message);};
  get('close-invites').onclick=()=>dialog.close();
  get('invite-form').onsubmit=async event=>{
    event.preventDefault();
    const submit=get('create-invite');
    submit.disabled=true;
    try{
      await write(api,{title:get('invite-title').value,review:options.value});
      get('invite-title').value='';
      await refresh('Convite criado.');
    }catch(failure){feedback.textContent=failure.message;submit.disabled=false;}
  };
}

request(endpoint).then(result=>{
  baseline=result;
  draft=structuredClone(result.state);
  scene.hidden=!gastro;
  if(gastro)scene.replaceChildren(...Object.entries(scenes).map(([id,title])=>new Option(title,id)));
  else installInvitations();
  toggle.disabled=get('history').disabled=false;
  installEditorialHistory({control:get('history'),endpoint:endpoint+'/history',canRestore:()=>!dirty&&!busy,etag:()=>baseline.etag,onRestore(result){
    baseline=result;
    draft=structuredClone(result.state);
    render();
    preview();
    state();
  }});
  render();
  preview();
  state();
}).catch(failure=>{error(failure.message);get('status').textContent='Prévia indisponível';});
