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
const work=target=>target.startsWith('work:');
const areaOf=target=>work(target)||target==='portfolio-layout'?'portfolio':'site';
const targetName=(target,titles={})=>titles[target]||scopeLinks[target]?.[0]||(target==='portfolio-layout'?'Ordem do catálogo':target.slice(5));

async function request(path,body){
  const response=await fetch('/mesa-api/'+path,body===undefined?{cache:'no-store'}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  if(response.status===204)return null;
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Error(result?.error||'Não foi possível acessar o espaço.');
  return result;
}

export function makeDialog(id,title){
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
  let account,issued,kind,selected,legacy,busy=false,overview,targetTitle;

  async function drawTeam(container){
    const data=await request('account/team');
    if(!container.isConnected)return;
    const result=element('div');
    const run=async(action,id,message)=>{
      try{
        const response=await request('account/team',{action,id});
        if(response.code){
          const help=response.expires?'Uso único. Válido até '+date.format(response.expires)+'. Use-o em Recuperar acesso.':
            'Guarde com segurança. Use este código uma vez em Recuperar acesso.';
          result.replaceChildren(credential('Código de recuperação',response.code,help,profile.status));
        }else if(action==='transfer')location.reload();
        else{
          if(action==='revoke-invite')profile.body.querySelector('[data-issued-invite="'+id+'"]')?.remove();
          await drawTeam(container);
        }
        profile.status.textContent=message;
      }catch(error){profile.status.textContent=error.message;}
    };
    const members=section('Equipe');
    for(const member of data.members){
      const row=element('article','',{class:'mesa-team-row'}),label=element('div');
      label.append(element('strong',member.name+(member.id===account.id?' (você)':'')),
        element('small',member.role==='responsavel'?'Responsável':'Editor',{class:'mesa-team-muted'}));
      row.append(label);
      if(member.id===account.id||account.role==='responsavel'){
        const options=element('details'),summary=element('summary','Gerenciar'),actions=element('div','',{class:'mesa-team-actions'}),generate=button('Gerar código de recuperação');
        generate.onclick=()=>run('recovery',member.id,'Código de recuperação gerado para '+member.name+'.');
        actions.append(generate);
        if(member.id!==account.id){
          for(const [action,label,question,message] of [
            ['remove','Revogar acesso','Revogar o acesso de '+member.name+' e encerrar as sessões dessa conta?','Acesso revogado.'],
            ['transfer','Transferir responsabilidade','Tornar '+member.name+' responsável pelo espaço? Sua conta passará a ser editora.','Responsabilidade transferida.'],
          ]){
            const trigger=button(label);
            trigger.onclick=()=>{
              const confirmation=element('div','',{class:'mesa-team-confirm'});
              const cancel=button('Cancelar'),accept=button('Confirmar',true);
              cancel.onclick=()=>confirmation.remove();
              accept.onclick=async()=>{accept.disabled=true;await run(action,member.id,message);accept.disabled=false;};
              confirmation.append(element('p',question),cancel,accept);
              row.querySelector('.mesa-team-confirm')?.remove();
              row.append(confirmation);
              accept.focus();
            };
            actions.append(trigger);
          }
        }
        options.append(summary,actions);
        row.append(options);
      }
      members.append(row);
    }
    container.replaceChildren(members,result);
    if(account.role!=='responsavel')return;
    const invites=section('Convites ativos');
    if(!data.invites.length)invites.append(element('p','Nenhum convite ativo.',{class:'mesa-team-muted'}));
    data.invites.forEach(({id,expires},index)=>{
      const row=element('div','',{class:'mesa-team-row'}),remove=button('Revogar convite');
      remove.setAttribute('aria-label','Revogar convite '+(index+1));
      remove.onclick=async()=>{remove.disabled=true;await run('revoke-invite',id,'Convite revogado.');remove.disabled=false;};
      row.append(element('span','Válido até '+date.format(expires)),remove);
      invites.append(row);
    });
    container.append(invites);
  }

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
      const team=element('div','',{class:'mesa-team-roster'});
      if(account.role==='responsavel'){
        const invite=button('Convidar editor',true),pass=element('div');
        invite.onclick=async()=>{
          invite.disabled=true;
          try{
            const result=await request('account/invite',{});
            const display=credential('Convite da equipe',result.invite,'Convite de uso único. Válido até '+date.format(result.expires)+'.',profile.status);
            display.dataset.issuedInvite=result.inviteId;
            pass.replaceChildren(display);
            await drawTeam(team);
          }catch(error){profile.status.textContent=error.message;}
          finally{invite.disabled=false;}
        };
        actions.append(invite);profile.body.append(actions,pass);
      }
      actions.append(signOut);
      if(!actions.isConnected)profile.body.append(actions);
      profile.body.append(team);
      drawTeam(team).catch(error=>{profile.status.textContent=error.message;});
      return;
    }
    const modes=element('div','',{class:'mesa-team-modes','aria-label':'Acesso à Mesa'});
    for(const [id,title] of [['login','Entrar'],['space','Criar espaço'],['join','Usar convite'],['recover','Recuperar acesso']]){
      const select=button(title);
      select.setAttribute('aria-pressed',String(id===mode));
      select.onclick=()=>setProfile(id);
      modes.append(select);
    }
    const form=element('form'),caption={login:'Entrar na conta',space:'Criar meu espaço',join:'Criar conta de editor',recover:'Recuperar minha conta'}[mode];
    const submit=element('button',caption,{type:'submit',class:'index-action primary'});
    if(mode==='login')form.append(field('Chave da conta','mesa-login-key',{type:'password',maxLength:70,autocomplete:'current-password'}).wrapper);
    else if(mode==='recover')form.append(field('Código de recuperação','mesa-recovery-code',{type:'password',maxLength:80}).wrapper,
      element('p','Use o código que você guardou ou peça um código ao responsável pelo espaço.',{class:'mesa-team-muted'}));
    else{
      form.append(field('Seu nome','mesa-person-name',{autocomplete:'name'}).wrapper);
      if(mode==='space')form.append(field('Nome do espaço','mesa-space-name',{autocomplete:'organization'}).wrapper);
      else form.append(field('Convite da equipe','mesa-join-code',{maxLength:60}).wrapper);
    }
    form.append(submit);
    form.onsubmit=async event=>{
      event.preventDefault();submit.disabled=true;profile.status.textContent='';
      const data=new FormData(form);
      const body=mode==='login'?{key:data.get('mesa-login-key')}:mode==='recover'?{code:data.get('mesa-recovery-code')}:
        {name:data.get('mesa-person-name'),spaceName:data.get('mesa-space-name'),invite:data.get('mesa-join-code')};
      try{
        const result=await request('account/'+(['login','recover'].includes(mode)?mode:'create'),body);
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

  function itemLink(target,query,label){
    const targetPath=scopeLinks[target]?.[1]||scopeLinks.portfolio[1];
    const hash=work(target)?'#'+encodeURIComponent(target.slice(5)):'';
    return element('a',label,{href:targetPath+'?'+query+hash,target:'_blank',rel:'noopener noreferrer'});
  }

  function changeList(changes){
    const list=element('ul','',{class:'mesa-changes'});
    for(const change of changes){
      const item=element('li');
      item.append(element('strong',change.field));
      if(change.before)item.append(element('del',change.before));
      if(change.after)item.append(element('ins',change.after));
      list.append(item);
    }
    return list;
  }

  function releaseCard(release,current){
    const card=element('article','',{class:'mesa-approval-card'});
    const label=release.status==='pending'?'Aguardando decisão':release.status==='changes'?'Ajustes solicitados':
      current?'Versão aprovada atual':release.restored_from?'Versão restaurada':'Aprovada';
    card.append(element('strong',label),element('p',release.author+' · '+date.format(release.submitted),{class:'mesa-team-muted'}));
    if(release.note)card.append(element('p',release.note));
    if(release.decided_by)card.append(element('p',release.decided_by+' · '+date.format(release.decided),{class:'mesa-team-muted'}));
    if(release.decision_note)card.append(element('p',release.decision_note));
    const query='mesa-solicitacao='+encodeURIComponent(release.id);
    card.append(release.target?itemLink(release.target,query,'Abrir versão enviada'):links(kind,query));
    if(release.changes?.length){
      const details=element('details','',{class:'mesa-review-changes'});
      details.append(element('summary','Ver o que mudou'),changeList(release.changes));
      card.append(details);
    }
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
    try{
      await request((legacy?'approvals/':'approval-items/')+id,{action,note});
      await loadApproval(message);
      refreshOverview();
    }
    catch(error){approval.status.textContent=error.message;}
    finally{busy=false;}
  }

  async function loadLegacy(message){
    const group=kind;
    approval.status.textContent=message||'Carregando versões…';
    const state=await request('approvals');
    if(group!==kind||!approval.dialog.open)return;
    approval.status.textContent=message;
    const related=state.releases.filter(item=>item.kind===kind),pending=related.find(item=>item.status==='pending');
    const active=state.active[kind];
    const current=section('Versão aprovada');
    current.append(links(kind,'mesa-versao=aprovada'));
    approval.body.replaceChildren(current);
    if(pending){const review=section('Solicitação em revisão');review.append(releaseCard(pending,false));approval.body.append(review);}
    const previous=related.filter(item=>item.status!=='pending');
    if(previous.length){const history=section('Histórico');history.append(...previous.map(item=>releaseCard(item,item.id===active)));approval.body.append(history);}
  }

  async function loadApproval(message=''){
    if(legacy)return loadLegacy(message);
    const target=selected;
    approval.status.textContent='Carregando versões…';
    if(!target){
      const data=await request('approval-items?area='+kind);
      if(target!==selected||!approval.dialog.open)return;
      overview=data;
      approval.status.textContent=message;
      const options=section(kind==='site'?'Capítulos':'Obras e catálogo'),picker=element('select','',{id:'mesa-approval-target'});
      options.append(element('label','Escolha o conteúdo',{for:picker.id}),picker);
      picker.append(element('option','Selecione…',{value:''}));
      data.items.forEach(item=>picker.append(element('option',targetName(item.id,data.labels)+(item.pending?' · Em revisão':''),{value:item.id})));
      picker.onchange=()=>{if(picker.value)openApprovals(kind,picker.value);};
      const history=button('Histórico de aprovações em conjunto');
      history.onclick=()=>openApprovals(kind,null,true);
      approval.body.replaceChildren(options,history);
      return;
    }
    const state=await request('approval-items?target='+encodeURIComponent(target));
    if(target!==selected||!approval.dialog.open)return;
    approval.heading.textContent='Aprovações · '+(state.title||targetTitle||targetName(target,overview?.labels));
    approval.status.textContent=message;
    const pending=state.releases.find(item=>item.status==='pending');
    const current=section('Versão aprovada'),draft=section('Alterações salvas');
    const back=button(kind==='site'?'Escolher outro capítulo':'Escolher outro conteúdo');
    back.onclick=()=>openApprovals(kind);
    current.append(itemLink(target,'mesa-versao=aprovada','Abrir versão aprovada'));
    if(state.changes.length){
      draft.append(changeList(state.changes));
      if(!pending){
        const note=field('Nota para a revisão','mesa-approval-note',{multiline:true,required:false,maxLength:800});
        const submit=button('Enviar para aprovação',true);
        submit.onclick=async()=>{
          if(busy)return;
          busy=true;submit.disabled=true;
          try{
            await request('approval-items',{target,note:note.input.value});
            await loadApproval('Versão enviada para aprovação.');
            refreshOverview();
          }catch(error){approval.status.textContent=error.message;submit.disabled=false;}
          finally{busy=false;}
        };
        draft.append(note.wrapper,submit);
      }
    }else draft.append(element('p','Nenhuma alteração em relação à versão aprovada.',{class:'mesa-team-muted'}));
    if(pending)draft.append(element('p','Há uma versão deste conteúdo aguardando decisão.',{class:'mesa-team-muted'}));
    approval.body.replaceChildren(back,current);
    if(pending){
      const review=section('Solicitação em revisão');
      review.append(releaseCard(pending,false));
      approval.body.append(review);
    }
    approval.body.append(draft);
    const previous=state.releases.filter(item=>item.status!=='pending');
    if(previous.length){
      const history=section('Histórico');
      history.append(...previous.map(item=>releaseCard(item,item.id===state.active)));
      approval.body.append(history);
    }
  }

  async function openApprovals(group,target=null,old=false,title){
    await ready;
    try{await syncAccount();}
    catch(error){profile.status.textContent=error.message;if(!profile.dialog.open)profile.dialog.showModal();return;}
    if(!account){
      setProfile();profile.status.textContent='Entre na sua conta para enviar ou decidir uma aprovação.';
      if(!profile.dialog.open)profile.dialog.showModal();
      return;
    }
    kind=group;selected=target;legacy=old;targetTitle=title;
    const areaLabel=group==='site'?'Site':'Portfólio';
    approval.heading.textContent='Aprovações · '+(target?(title||targetName(target,overview?.labels)):areaLabel);
    approval.body.replaceChildren();
    if(!approval.dialog.open)approval.dialog.showModal();
    try{await loadApproval();}catch(error){approval.status.textContent=error.message;}
  }

  async function refreshOverview(){
    if(!account)return;
    const queue=document.getElementById('mesa-approval-queue'),list=document.getElementById('mesa-pending-reviews');
    try{
      overview=await request('approval-items');
      const rows=[...overview.pending,...overview.legacy].map(release=>{
        const title=release.target?targetName(release.target,overview.labels):release.kind==='site'?'Site':'Portfólio';
        const row=element('div','',{class:'mesa-team-row'}),label=element('div'),open=button('Abrir revisão');
        label.append(element('strong',title),element('small',release.author+' · '+date.format(release.submitted),{class:'mesa-team-muted'}));
        open.onclick=()=>openApprovals(release.target?areaOf(release.target):release.kind,release.target||null,!release.target,title);
        row.append(label,open);
        return row;
      });
      list.replaceChildren(...(rows.length?rows:[element('p','Nenhuma solicitação aguardando decisão.',{class:'mesa-team-muted'})]));
      queue.hidden=false;
    }catch{
      list.textContent='Não foi possível carregar as solicitações.';
      queue.hidden=false;
    }
  }

  const ready=libraryAccount().then(value=>{
    updateAccount(value);
    refreshOverview();
  }).catch(error=>{profile.status.textContent=error.message;});
  function updateAccount(value){
    account=value;
    profileButton.textContent=account?.name||'Conta';
    profileButton.setAttribute('aria-label','Conta');
    profileButton.title=account?.spaceName||'';
  }
  async function syncAccount(){updateAccount((await request('account')).account);}
  async function openProfile(){
    await ready;
    try{await syncAccount();setProfile();}
    catch(error){profile.status.textContent=error.message;}
    if(!profile.dialog.open)profile.dialog.showModal();
  }
  profileButton.onclick=openProfile;
  document.getElementById('montar-enter-workspace').onclick=openProfile;
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-mesa-approvals]');
    if(trigger)openApprovals(trigger.dataset.mesaApprovals,trigger.dataset.reviewTarget||null,false,trigger.dataset.reviewTitle);
  });
  window.addEventListener('hashchange',()=>{if(location.hash==='#inicio')refreshOverview();});
  window.addEventListener('focus',()=>{if(location.hash==='#inicio'||!location.hash)refreshOverview();});
}
