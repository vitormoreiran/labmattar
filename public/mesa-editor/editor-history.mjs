const dates = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});

function element(tag,text,attributes={}) {
  const node = document.createElement(tag);
  if (text) node.textContent=text;
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,value);
  return node;
}

export function installEditorialHistory({control,endpoint,canRestore,etag,onRestore}) {
  const dialog = element('dialog','',{class:'editor-history','aria-labelledby':'editor-history-title'});
  const heading = element('h2','Histórico de versões',{id:'editor-history-title'});
  const header = element('header'), close = element('button','×',{type:'button','aria-label':'Fechar histórico'});
  const feedback = element('p','',{role:'status',class:'editor-history-feedback'});
  const list = element('ol','',{class:'editor-history-list'});
  header.append(heading,close);
  dialog.append(header,feedback,list);
  document.body.append(dialog);
  let busy=false, selection;

  async function request(path,init) {
    const response = await fetch(endpoint+path,init);
    const data = await response.json();
    if (!response.ok) throw Error(data.error||'Histórico indisponível.');
    return data;
  }
  function restoreButton(entry,row) {
    const button=element('button','Restaurar',{type:'button'});
    if (!canRestore()) button.disabled=true;
    button.onclick=()=>{
      if (busy || !canRestore()) return;
      selection=row;
      for(const other of list.querySelectorAll('li > button')) other.disabled=true;
      const confirm=element('button','Restaurar esta versão',{type:'button',class:'primary'});
      const cancel=element('button','Cancelar',{type:'button'});
      const actions=element('div','',{class:'editor-history-actions'});
      actions.append(cancel,confirm);
      row.append(actions);
      cancel.onclick=()=>{
        actions.remove();
        selection=undefined;
        for(const other of list.querySelectorAll('li > button')) other.disabled=!canRestore();
        button.focus();
      };
      confirm.onclick=async()=>{
        if (busy || selection!==row || !canRestore()) return;
        busy=true;
        confirm.disabled=cancel.disabled=close.disabled=true;
        feedback.textContent='Restaurando…';
        try {
          const result = await request('/restore',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({revision:entry.revision,etag:etag()}),
          });
          onRestore(result);
          busy=false;
          await load('Versão restaurada. A revisão anterior foi guardada no histórico.');
        } catch(error) {
          feedback.textContent=error.message;
        } finally {
          busy=false;
          confirm.disabled=cancel.disabled=close.disabled=false;
        }
      };
      confirm.focus();
    };
    return button;
  }
  async function load(message) {
    list.replaceChildren();
    selection=undefined;
    feedback.textContent='Carregando versões…';
    try {
      const {versions}=await request('');
      if (!dialog.open) return;
      feedback.textContent=message || (!canRestore()?'Salve as alterações para restaurar uma versão.':!versions.length?'O histórico aparece após o primeiro salvamento.':'');
      list.replaceChildren(...versions.map(entry=>{
        const row=element('li'), meta=element('div');
        const label=entry.revision===0?'Versão inicial':'Versão '+entry.revision;
        meta.append(element('strong',label));
        if(entry.revision>0)meta.append(element('small',dates.format(new Date(entry.created_at))));
        row.append(meta,restoreButton(entry,row));
        return row;
      }));
      if (message) close.focus();
    } catch(error) { feedback.textContent=error.message; }
  }
  control.onclick=()=>{if(!dialog.open){dialog.showModal();load();}};
  close.onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
}
