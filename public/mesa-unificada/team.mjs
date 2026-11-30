import {libraryAccount} from '/lab-project-library.mjs';

const element=(tag,value='',attributes={})=>{
  const node=document.createElement(tag);
  node.textContent=value;
  for(const [key,data] of Object.entries(attributes))node.setAttribute(key,data);
  return node;
};
const button=(value,primary=false)=>element('button',value,{type:'button',class:primary?'index-action primary':'index-action'});
const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
const scopeLinks={
  gastro:['Gastroperformance','/capitulo-1'],
  portfolio:['Portfólio','/capitulo-2'],
  chapter:['Como trabalhamos','/capitulo-3'],
  'invitation-copy':['Apresentação por convite','/capitulo-4'],
  contact:['Contato','/capitulo-5'],
};
const sections={site:['gastro','chapter','invitation-copy','contact'],portfolio:['portfolio']};

async function request(path,body){
  const response=await fetch('/mesa-api/'+path,body===undefined?{cache:'no-store'}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  if(response.status===204)return null;
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Error(result?.error||'Não foi possível acessar o espaço.');
  return result;
}

function makeDialog(id,title){
  const dialog=element('dialog','',{class:'mesa-team-dialog','aria-labelledby':id});
  const heading=element('h2',title,{id}),header=element('header'),close=button('Fechar');
  close.setAttribute('aria-label','Fechar '+title.toLocaleLowerCase('pt-BR'));
  close.onclick=()=>dialog.close();
  header.append(heading,close);
  const body=element('div','',{class:'mesa-team-body'}),status=element('p','',{class:'mesa-team-status',role:'status'});
  dialog.append(header,body,status);
  document.body.append(dialog);
  return {dialog,heading,body,status};
}

function field(label,id,options={}){
  const wrapper=element('div','',{class:'mesa-team-field'}),input=element(options.multiline?'textarea':'input','',{id,name:id});
  wrapper.append(element('label',label,{for:id}),input);
  if(!options.multiline)input.type=options.type||'text';
  input.required=options.required!==false;
  input.maxLength=options.maxLength||80;
  if(options.autocomplete)input.autocomplete=options.autocomplete;
  return {wrapper,input};
}

function credential(label,value,help,status){
  const panel=element('div','',{class:'mesa-team-credential'});
  const item=field(label,'mesa-issued-credential');
  item.input.readOnly=true;item.input.value=value;
  const copy=button('Copiar');
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(value);status.textContent='Copiado.';}
    catch{item.input.focus();item.input.select();status.textContent='Copie o valor selecionado.';}
  };
  panel.append(element('p',help),item.wrapper,copy);
  return panel;
}

export function installMesaTeam(){
  const profileButton=document.getElementById('mesa-account');
  const profile=makeDialog('mesa-profile-heading','Conta');
  const approval=makeDialog('mesa-approval-heading','Aprovações');
  let account,issued,kind,busy=false;

  function setProfile(mode='login'){
    profile.status.textContent='';
    profile.body.replaceChildren();
    if(issued){
      const done=button('Abrir a Mesa',true);
      done.onclick=()=>location.reload();
      profile.body.append(credential('Chave da sua conta',issued,'Guarde esta chave para entrar em outro navegador.',profile.status),done);
      return;
    }
    if(account){
      profile.body.append(element('h3',account.spaceName),element('p',account.name+' · '+(account.role==='responsavel'?'Responsável':'Editor')));
      const actions=element('div','',{class:'mesa-team-actions'}),signOut=button('Sair da conta');
      signOut.onclick=async()=>{
        signOut.disabled=true;
        try{await request('account/logout',{});location.reload();}
        catch(error){profile.status.textContent=error.message;signOut.disabled=false;}
      };
      if(account.role==='responsavel'){
        const invite=button('Convidar editor',true),pass=element('div');
        invite.onclick=async()=>{
          invite.disabled=true;
          try{
            const result=await request('account/invite',{});
            pass.replaceChildren(credential('Convite da equipe',result.invite,'Convite de uso único. Válido até '+date.format(result.expires)+'.',profile.status));
          }catch(error){profile.status.textContent=error.message;}
          finally{invite.disabled=false;}
        };
        actions.append(invite);profile.body.append(pass);
      }
      actions.append(signOut);profile.body.append(actions);
      return;
    }
    const modes=element('div','',{class:'mesa-team-modes','aria-label':'Acesso à Mesa'});
    for(const [id,title] of [['login','Entrar'],['space','Criar espaço'],['join','Usar convite']]){
      const select=button(title);
      select.setAttribute('aria-pressed',String(id===mode));
      select.onclick=()=>setProfile(id);
      modes.append(select);
    }
    const form=element('form'),caption=mode==='login'?'Entrar na conta':mode==='space'?'Criar meu espaço':'Criar conta de editor';
    const submit=element('button',caption,{type:'submit',class:'index-action primary'});
    if(mode==='login')form.append(field('Chave da conta','mesa-login-key',{type:'password',maxLength:70,autocomplete:'current-password'}).wrapper);
    else{
      form.append(field('Seu nome','mesa-person-name',{autocomplete:'name'}).wrapper);
      if(mode==='space')form.append(field('Nome do espaço','mesa-space-name',{autocomplete:'organization'}).wrapper);
      else form.append(field('Convite da equipe','mesa-join-code',{maxLength:60}).wrapper);
    }
    form.append(submit);
    form.onsubmit=async event=>{
      event.preventDefault();submit.disabled=true;profile.status.textContent='';
      const data=new FormData(form);
      const body=mode==='login'?{key:data.get('mesa-login-key')}:{name:data.get('mesa-person-name'),spaceName:data.get('mesa-space-name'),invite:data.get('mesa-join-code')};
      try{
        const result=await request(mode==='login'?'account/login':'account/create',body);
        if(result.key){issued=result.key;setProfile();}
        else location.reload();
      }catch(error){profile.status.textContent=error.message;submit.disabled=false;}
    };
    profile.body.append(modes,form);
  }

  function links(group,query){
    const groupLinks=element('div','',{class:'mesa-version-links'});
    for(const scope of sections[group]){
      const [label,path]=scopeLinks[scope];
      groupLinks.append(element('a',label,{href:path+'?'+query,target:'_blank',rel:'noopener noreferrer'}));
    }
    return groupLinks;
  }

  function section(title){
    const box=element('section','',{class:'mesa-approval-section'});
    box.append(element('h3',title));
    return box;
  }

  function releaseCard(release,current){
    const card=element('article','',{class:'mesa-approval-card'});
    const label=release.status==='pending'?'Aguardando decisão':release.status==='changes'?'Ajustes solicitados':
      current?'Versão aprovada atual':release.restored_from?'Versão restaurada':'Aprovada';
    card.append(element('strong',label),element('p',release.author+' · '+date.format(release.submitted),{class:'mesa-team-muted'}));
    if(release.note)card.append(element('p',release.note));
    if(release.decided_by)card.append(element('p',release.decided_by+' · '+date.format(release.decided),{class:'mesa-team-muted'}));
    if(release.decision_note)card.append(element('p',release.decision_note));
    card.append(links(kind,'mesa-solicitacao='+encodeURIComponent(release.id)));
    if(account.role==='responsavel'&&release.status==='pending'){
      const comment=field('Observação da decisão','mesa-decision-'+release.id,{multiline:true,required:false,maxLength:800});
      const actions=element('div','',{class:'mesa-team-actions'}),approve=button('Aprovar na prévia',true),changes=button('Pedir ajustes');
      approve.onclick=()=>decision(release.id,'approve',comment.input.value,'Versão aprovada na prévia.');
      changes.onclick=()=>decision(release.id,'changes',comment.input.value,'Solicitação devolvida para ajustes.');
      actions.append(changes,approve);card.append(comment.wrapper,actions);
    }
    if(account.role==='responsavel'&&release.status==='approved'&&!current){
      const restore=button('Restaurar na prévia');
      restore.onclick=()=>decision(release.id,'restore','','Versão anterior restaurada na prévia.');
      card.append(restore);
    }
    return card;
  }

  async function decision(id,action,note,message){
    if(busy)return;
    busy=true;
    try{await request('approvals/'+id,{action,note});await loadApproval(message);}
    catch(error){approval.status.textContent=error.message;}
    finally{busy=false;}
  }

  async function loadApproval(message=''){
    const group=kind;
    approval.status.textContent=message||'Carregando versões…';
    const state=await request('approvals');
    if(group!==kind||!approval.dialog.open)return;
    approval.status.textContent=message;
    const related=state.releases.filter(item=>item.kind===kind),pending=related.find(item=>item.status==='pending');
    const active=state.active[kind],changed=state.changed[kind];
    const current=section('Versão aprovada'),draft=section('Alterações salvas');
    current.append(links(kind,'mesa-versao=aprovada'));
    if(!active)current.append(element('p','A prévia mostra a versão de base até a primeira aprovação.',{class:'mesa-team-muted'}));
    draft.append(element('p',changed.length?changed.map(scope=>scopeLinks[scope][0]).join(' · '):'Nenhuma alteração pendente.'));
    if(pending)draft.append(element('p','Há uma versão aguardando decisão.',{class:'mesa-team-muted'}));
    else if(changed.length){
      const note=field('Nota para a revisão','mesa-approval-note',{multiline:true,required:false,maxLength:800});
      const submit=button('Enviar para aprovação',true);
      submit.onclick=async()=>{
        if(busy)return;
        busy=true;submit.disabled=true;
        try{await request('approvals',{kind,note:note.input.value});await loadApproval('Versão enviada para aprovação.');}
        catch(error){approval.status.textContent=error.message;submit.disabled=false;}
        finally{busy=false;}
      };
      draft.append(note.wrapper,submit);
    }
    approval.body.replaceChildren(current,draft);
    if(pending){const review=section('Solicitação em revisão');review.append(releaseCard(pending,false));approval.body.append(review);}
    const previous=related.filter(item=>item.status!=='pending');
    if(previous.length){const history=section('Histórico');history.append(...previous.map(item=>releaseCard(item,item.id===active)));approval.body.append(history);}
  }

  const ready=libraryAccount().then(value=>{
    account=value;
    if(account){profileButton.textContent=account.name;profileButton.setAttribute('aria-label','Conta');profileButton.title=account.spaceName;}
  }).catch(error=>{profile.status.textContent=error.message;});
  profileButton.onclick=async()=>{await ready;setProfile();if(!profile.dialog.open)profile.dialog.showModal();};
  for(const trigger of document.querySelectorAll('[data-mesa-approvals]'))trigger.onclick=async()=>{
    await ready;
    if(!account){setProfile();profile.status.textContent='Entre na sua conta para enviar ou decidir uma aprovação.';profile.dialog.showModal();return;}
    kind=trigger.dataset.mesaApprovals;
    approval.heading.textContent='Aprovações · '+(kind==='site'?'Site':'Portfólio');
    approval.body.replaceChildren();approval.dialog.showModal();
    try{await loadApproval();}catch(error){approval.status.textContent=error.message;}
  };
}
