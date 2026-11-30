const dates = new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const tokenPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function element(tag,text,attributes={}) {
  const node = document.createElement(tag);
  if (text) node.textContent=text;
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,value);
  return node;
}

export function installMesaReviews({getProject,render}) {
  const trigger = element('button','Revisão',{type:'button',id:'montar-reviews'});
  const dialog = element('dialog','',{class:'montar-review','aria-labelledby':'montar-review-heading'});
  const header = element('header'), close = element('button','×',{type:'button','aria-label':'Fechar revisão'});
  header.append(element('h2','Links de revisão',{id:'montar-review-heading'}),close);
  const body = element('div','',{class:'montar-review-body'});
  const title = element('p','',{class:'montar-review-name'});
  const feedback = element('p','',{role:'status',class:'montar-review-feedback'});
  const list = element('ol','',{class:'montar-review-list'});
  const create = element('button','Criar link desta versão',{type:'button',class:'primary'});
  const footer = element('footer');
  body.append(title,element('p','Quem tiver o link pode abrir esta versão por 7 dias.'),feedback,list);
  footer.append(create);
  dialog.append(header,body,footer);
  document.body.append(dialog);
  let current, busy=false, requestId=0;

  function setBusy(value) {
    busy=value;
    create.disabled=close.disabled=value;
    dialog.setAttribute('aria-busy',String(value));
  }
  async function request(url,init) {
    const response = await fetch(url,init);
    if (response.status===204) return null;
    const data = await response.json();
    if(!response.ok) throw Error(data.error||'Não foi possível acessar a revisão.');
    return data;
  }
  const endpoint = () => '/mesa-api/reviews?project='+encodeURIComponent(current.id);
  function row(version) {
    if (!tokenPattern.test(version.token)) return null;
    const href = new URL('/mesa-review/'+version.token,location.origin).href;
    const item = element('li'), meta = element('div','',{class:'montar-review-meta'});
    const actions = element('div','',{class:'montar-review-actions'});
    meta.append(element('strong','Criada em '+dates.format(version.created)),element('small','Disponível até '+dates.format(version.expires)));
    const visit = element('a','Abrir',{href,target:'_blank',rel:'noopener noreferrer'});
    const copy = element('button','Copiar link',{type:'button'});
    const revoke = element('button','Revogar',{type:'button',class:'danger'});
    copy.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(href);
        feedback.textContent='Link copiado.';
      } catch { feedback.textContent='Abra a revisão para copiar o endereço no navegador.'; }
    };
    revoke.onclick=async()=>{
      if (busy || !confirm('Revogar este link de revisão?')) return;
      setBusy(true);
      try {
        await request('/mesa-api/reviews/'+version.token,{method:'DELETE'});
        await load('Link revogado.');
      } catch(error) { feedback.textContent=error.message; }
      finally { setBusy(false); }
    };
    actions.append(visit,copy,revoke);
    item.append(meta,actions);
    return item;
  }
  async function load(message) {
    const id=++requestId;
    try {
      const {versions}=await request(endpoint());
      if (!dialog.open || id!==requestId) return;
      list.replaceChildren(...versions.map(row).filter(Boolean));
      feedback.textContent=message || (versions.length?'':'Nenhum link criado para este projeto.');
    } catch(error) {
      if(id===requestId) feedback.textContent=error.message;
    }
  }
  trigger.onclick=async()=>{
    if (dialog.open) return;
    current=getProject();
    if (!current) return;
    title.textContent=current.name;
    list.replaceChildren();
    feedback.textContent='Carregando links…';
    dialog.showModal();
    await load();
  };
  close.onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  create.onclick=async()=>{
    if (busy) return;
    setBusy(true);
    feedback.textContent='Preparando as páginas e mídias…';
    try {
      // GET also initializes an isolated preview session when Montar was opened directly.
      await request(endpoint());
      const html=await render();
      if (!html?.size) throw Error('Não foi possível gerar a apresentação para revisão.');
      if (html.size>24*1024*1024) throw Error('A revisão excede 24 MB. Reduza o tamanho das mídias ou a quantidade de páginas.');
      feedback.textContent='Salvando a versão para revisão…';
      await request(endpoint(),{
        method:'POST',headers:{'Content-Type':'text/html','X-Mesa-Title':encodeURIComponent(current.name)},body:html,
      });
      await load('Link criado. A versão de revisão foi guardada.');
      list.querySelector('button')?.focus();
    } catch(error) { feedback.textContent=error.message; }
    finally { setBusy(false); }
  };
  return trigger;
}
