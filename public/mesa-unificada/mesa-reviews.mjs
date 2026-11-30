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
  const inviteResult=element('div','',{class:'montar-review-invite',hidden:''});
  const prepare=element('button','Conferir como convidado',{type:'button',class:'primary'});
  const back=element('button','Voltar aos links',{type:'button',hidden:''});
  const create = element('button','Criar link desta versão',{type:'button',class:'primary'});
  create.hidden=true;
  const frame=element('iframe','',{class:'montar-review-preview',title:'Prévia como convidado',sandbox:'allow-scripts',allow:'autoplay',hidden:''});
  const publishStatus=element('p','',{role:'status',class:'montar-review-publish',hidden:''});
  const footer = element('footer');
  body.append(title,element('p','As versões de revisão ficam disponíveis por 7 dias.'),feedback,inviteResult,list);
  footer.append(publishStatus,back,prepare,create);
  dialog.append(header,body,frame,footer);
  document.body.append(dialog);
  let current, prepared, previewURL, busy=false, requestId=0;

  function setBusy(value) {
    busy=value;
    prepare.disabled=back.disabled=close.disabled=value;
    create.disabled=value||!prepared;
    dialog.setAttribute('aria-busy',String(value));
  }
  function showLinks(){
    dialog.removeAttribute('data-preview');
    body.hidden=prepare.hidden=false;
    frame.hidden=back.hidden=create.hidden=publishStatus.hidden=true;
    publishStatus.textContent='';
    frame.removeAttribute('src');
    if(previewURL)URL.revokeObjectURL(previewURL);
    prepared=previewURL=undefined;
  }
  function showPreview(url){
    dialog.setAttribute('data-preview','');
    body.hidden=prepare.hidden=true;
    frame.hidden=back.hidden=create.hidden=publishStatus.hidden=false;
    return new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer);frame.removeEventListener('load',loaded);};
      const loaded=()=>{cleanup();resolve();};
      const timer=setTimeout(()=>{cleanup();reject(Error('A prévia demorou para abrir. Tente novamente.'));},20000);
      frame.addEventListener('load',loaded,{once:true});
      frame.src=url;
    });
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
    const invite=element('button','Gerar convite',{type:'button'});
    const revoke = element('button','Revogar',{type:'button',class:'danger'});
    copy.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(href);
        feedback.textContent='Link copiado.';
      } catch { feedback.textContent='Abra a revisão para copiar o endereço no navegador.'; }
    };
    invite.onclick=async()=>{
      if(busy||invite.disabled)return;
      setBusy(true);
      try{
        const result=await request('/mesa-api/invitations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:current.name,review:version.token})});
        const code=result.code.toUpperCase();
        const output=element('code',code);
        const copyCode=element('button','Copiar código',{type:'button'});
        const entry=element('a','Abrir entrada',{href:'/capitulo-4',target:'_blank',rel:'noopener noreferrer'});
        copyCode.onclick=async()=>{
          try{await navigator.clipboard.writeText(code);feedback.textContent='Código copiado.';}
          catch{feedback.textContent='Selecione o código para copiar.';}
        };
        inviteResult.replaceChildren(output,copyCode,entry);
        inviteResult.hidden=false;
        invite.disabled=true;
        feedback.textContent='Convite criado para esta versão.';
      }catch(error){feedback.textContent=error.message;}
      finally{setBusy(false);}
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
    actions.append(visit,copy,invite,revoke);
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
    inviteResult.hidden=true;
    list.replaceChildren();
    feedback.textContent='Carregando links…';
    dialog.showModal();
    await load();
  };
  close.onclick=()=>dialog.close();
  back.onclick=()=>{showLinks();setBusy(false);prepare.focus();};
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',showLinks);
  prepare.onclick=async()=>{
    if (busy) return;
    setBusy(true);
    feedback.textContent='Preparando as páginas e mídias…';
    try {
      await request(endpoint());
      const html=await render();
      if (!html?.size) throw Error('Não foi possível gerar a apresentação para revisão.');
      if (html.size>24*1024*1024) throw Error('A revisão excede 24 MB. Reduza o tamanho das mídias ou a quantidade de páginas.');
      previewURL=URL.createObjectURL(html);
      await showPreview(previewURL);
      prepared=html;
      back.focus();
    }catch(error){showLinks();feedback.textContent=error.message;}
    finally{setBusy(false);}
  };
  create.onclick=async()=>{
    if (busy||!prepared) return;
    setBusy(true);
    publishStatus.textContent='Salvando a versão para revisão…';
    try {
      await request(endpoint(),{
        method:'POST',headers:{'Content-Type':'text/html','X-Mesa-Title':encodeURIComponent(current.name)},body:prepared,
      });
      showLinks();
      await load('Revisão criada. O convite usa esta versão.');
      list.querySelector('button')?.focus();
    } catch(error) { publishStatus.textContent=error.message; }
    finally { setBusy(false); }
  };
  return trigger;
}
