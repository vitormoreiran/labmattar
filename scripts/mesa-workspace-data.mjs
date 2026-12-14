import {localVideoSources,linkLocalVideos} from '../public/lab-local-video-model.mjs';

const groups={site:['gastro','chapter','invitation-copy','contact'],portfolio:['portfolio']};
const knownGroup=value=>Object.hasOwn(groups,value);
const draftId=/^project-[a-z0-9-]{1,110}$/;
const releaseId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const sharedDraftLimit=24*1024*1024;
const partSize=400_000;
const draftHistoryBytes=72*1024*1024;
const problem=(message,status=400)=>Object.assign(new Error(message),{status});
const workTarget=/^work:[a-z0-9][a-z0-9-]{0,110}$/;
const layoutTarget='portfolio-layout';
const targetScope=target=>target===layoutTarget||workTarget.test(target)?'portfolio':target;
const equal=(first,second)=>JSON.stringify(first)===JSON.stringify(second);
const itemFields='id,target,status,submitted,author,note,decided,decided_by,decision_note,restored_from,changes';
const projectFields={title:'Título',year:'Ano',summary:'Resumo',body:'Apresentação',active:'Visibilidade',category:'Categoria',cover:'Capa',cover_sequence:'Sequência da capa',cover_mode:'Tipo de capa',cover_interval:'Tempo da capa',slides:'Galeria'};
const siteFields={pt:'Português',en:'Inglês',es:'Espanhol',title:'Título',summary:'Texto de abertura',intro:'Texto de abertura',body:'Texto',sections:'Seções',items:'Itens',blocks:'Blocos',signature:'Assinatura',contact:'Contato',hero:'Abertura',opening:'Abertura',abertura:'Manifesto',gastroperformance:'Gastroperformance','simone-mattar':'Simone Mattar',assinatura:'Assinatura'};
const excerpt=value=>typeof value==='string'&&value.length>300?value.slice(0,297)+'…':value;

function describeChanges(target,before,after){
  if(before==null&&workTarget.test(target))return [{field:'Nova obra'}];
  if(target===layoutTarget){
    return [!equal(before.categories,after.categories)&&{field:'Ordem das categorias'},
      !equal(before.order,after.order)&&{field:'Ordem das obras'}].filter(Boolean);
  }
  const changes=[];
  const fields=workTarget.test(target)?projectFields:siteFields;
  function compare(a,b,path=[]){
    if(equal(a,b))return;
    if(b&&typeof b==='object'&&!Array.isArray(b)&&path.length<4){
      for(const key of new Set([...Object.keys(a||{}),...Object.keys(b)])){
        if(!path.length&&fields===projectFields&&!Object.hasOwn(fields,key))continue;
        compare(a?.[key],b[key],[...path,fields[key]||key.replaceAll('_',' ')]);
      }
      return;
    }
    const change={field:path.join(' · ')||'Conteúdo'};
    if([a,b].every(value=>value==null||typeof value==='string')){
      change.before=excerpt(a||'');
      change.after=excerpt(b||'');
    }
    changes.push(change);
  }
  compare(before,after);
  return changes.length?changes.slice(0,24):[{field:'Conteúdo'}];
}

export class MesaWorkspace {
  constructor(ctx,latest,seed){
    this.ctx=ctx;
    this.sql=ctx.storage.sql;
    this.latest=latest;
    this.seed=seed;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, meta TEXT NOT NULL, rev INTEGER NOT NULL, stamp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS draft_parts (draft TEXT NOT NULL, part INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (draft,part));
      CREATE TABLE IF NOT EXISTS approvals (id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL, submitted INTEGER NOT NULL, author TEXT NOT NULL, note TEXT NOT NULL, decided INTEGER, decided_by TEXT, decision_note TEXT, restored_from TEXT);
      CREATE INDEX IF NOT EXISTS approvals_by_kind ON approvals(kind,submitted);
      CREATE TABLE IF NOT EXISTS approval_parts (approval TEXT NOT NULL, scope TEXT NOT NULL, stamp TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (approval,scope));
      CREATE TABLE IF NOT EXISTS active_approvals (kind TEXT PRIMARY KEY, approval TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS draft_archives (draft TEXT PRIMARY KEY, stamp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS deleted_drafts (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS draft_versions (draft TEXT NOT NULL, rev INTEGER NOT NULL, stamp INTEGER NOT NULL, meta TEXT NOT NULL, size INTEGER NOT NULL, PRIMARY KEY(draft,rev));
      CREATE TABLE IF NOT EXISTS draft_version_parts (draft TEXT NOT NULL, rev INTEGER NOT NULL, part INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(draft,rev,part));
      CREATE TABLE IF NOT EXISTS item_approvals (id TEXT PRIMARY KEY, target TEXT NOT NULL, status TEXT NOT NULL, submitted INTEGER NOT NULL, author TEXT NOT NULL, note TEXT NOT NULL, decided INTEGER, decided_by TEXT, decision_note TEXT, restored_from TEXT, snapshot TEXT NOT NULL, changes TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS item_approvals_by_target ON item_approvals(target,submitted);
      CREATE TABLE IF NOT EXISTS active_item_approvals (target TEXT PRIMARY KEY, approval TEXT NOT NULL);`);
  }

  drafts(archived=false){
    return this.sql.exec(`SELECT d.meta,d.rev,d.stamp,a.stamp AS archivedAt FROM drafts d LEFT JOIN draft_archives a ON a.draft=d.id
      WHERE (a.draft IS NOT NULL)=? ORDER BY d.stamp DESC`,Number(archived)).toArray().map(row=>this.draftMeta(row));
  }

  deletedDrafts(){
    return this.sql.exec('SELECT id FROM deleted_drafts').toArray().map(row=>row.id);
  }

  checkDraftDeleted(id){
    if(this.sql.exec('SELECT 1 FROM deleted_drafts WHERE id=?',id).toArray().length)throw problem('Este rascunho foi excluído.',410);
  }

  draftMeta(row){
    return {...JSON.parse(row.meta),etag:String(row.rev),updatedAt:row.stamp,shared:true,...(row.archivedAt?{archivedAt:row.archivedAt}:{})};
  }

  draftRow(id){
    const row=this.sql.exec('SELECT d.meta,d.rev,d.stamp,a.stamp AS archivedAt FROM drafts d LEFT JOIN draft_archives a ON a.draft=d.id WHERE d.id=?',id).toArray()[0];
    if(!row){
      this.checkDraftDeleted(id);
      throw problem('Rascunho indisponível neste espaço.',404);
    }
    return row;
  }

  draft(id){
    const row=this.draftRow(id);
    if(row.archivedAt)throw problem('Este rascunho está arquivado. Reative-o em Montar.',409);
    return {...this.draftMeta(row),document:this.draftDocument(id)};
  }

  draftDocument(id){
    const parts=this.sql.exec('SELECT body FROM draft_parts WHERE draft=? ORDER BY part',id).toArray();
    return JSON.parse(parts.map(part=>part.body).join(''));
  }

  draftLocalVideos(id){
    const row=this.draftRow(id);
    const sources=localVideoSources(this.draftDocument(id)).map(({fileId,name,mimeType})=>({fileId,name,mimeType}));
    return {etag:String(row.rev),sources};
  }

  linkDraftVideos(id,body,actor,mediaMime){
    const row=this.draftRow(id),meta=this.draftMeta(row);
    if(meta.etag!==body?.etag)throw problem('Outra versão foi salva. Execute o envio em lote novamente.',409);
    const document=this.draftDocument(id),sources=new Set(localVideoSources(document).map(video=>video.fileId));
    if(!Array.isArray(body.links)||body.links.length>sources.size)throw problem('Os vídeos do rascunho mudaram.',409);
    const links=new Map();
    for(const entry of body.links){
      const {localId,fileId}=entry||{};
      if(!sources.has(localId)||links.has(localId)||typeof fileId!=='string'||!/^acervo\/[a-f0-9]{64}\.(?:mp4|webm)$/.test(fileId)){
        throw problem('Vínculo de vídeo inválido.');
      }
      const mimeType=fileId.endsWith('.webm')?'video/webm':'video/mp4';
      if(mediaMime(fileId)!==mimeType)throw problem('Vídeo indisponível no Acervo deste espaço.',422);
      links.set(localId,{fileId,mimeType});
    }
    const next=linkLocalVideos(document,links);
    if(next===document)return {...meta,linked:0};
    const saved=this.saveDraft(id,{etag:meta.etag,record:{id,document:next,source:meta.source}},actor,undefined,{allowArchived:true});
    return {...saved,...(meta.archivedAt?{archivedAt:meta.archivedAt}:{}),linked:links.size};
  }

  checkpoint(id,row){
    this.sql.exec('INSERT INTO draft_versions SELECT ?,?,?,?,COALESCE(SUM(length(CAST(body AS BLOB))),0) FROM draft_parts WHERE draft=?',id,row.rev,row.stamp,row.meta,id);
    this.sql.exec('INSERT INTO draft_version_parts SELECT draft,?,part,body FROM draft_parts WHERE draft=?',row.rev,id);
  }

  trimDraftHistory(id){
    let bytes=0;
    const versions=this.sql.exec('SELECT rev,size FROM draft_versions WHERE draft=? ORDER BY rev DESC',id).toArray();
    versions.forEach(({rev,size},index)=>{
      bytes+=size;
      if(index<12&&bytes<=draftHistoryBytes)return;
      this.sql.exec('DELETE FROM draft_versions WHERE draft=? AND rev=?',id,rev);
      this.sql.exec('DELETE FROM draft_version_parts WHERE draft=? AND rev=?',id,rev);
    });
  }

  draftHistory(id){
    const current=this.draftMeta(this.draftRow(id));
    const versions=this.sql.exec('SELECT meta,rev,stamp FROM draft_versions WHERE draft=? ORDER BY rev DESC',id).toArray().map(row=>this.draftMeta(row));
    return {current,versions};
  }

  changeDraft(id,body,actor){
    const {action,etag,version}=body||{};
    return this.ctx.storage.transactionSync(()=>{
      const current=this.draftRow(id);
      if(String(current.rev)!==etag)throw problem('O rascunho foi atualizado. Reabra o menu de gestão.',409);
      if(action==='delete'){
        this.sql.exec('INSERT INTO deleted_drafts VALUES (?)',id);
        this.sql.exec('DELETE FROM draft_version_parts WHERE draft=?',id);
        this.sql.exec('DELETE FROM draft_versions WHERE draft=?',id);
        this.sql.exec('DELETE FROM draft_parts WHERE draft=?',id);
        this.sql.exec('DELETE FROM draft_archives WHERE draft=?',id);
        this.sql.exec('DELETE FROM drafts WHERE id=?',id);
        return {deleted:true};
      }
      if(action==='archive'&&!current.archivedAt)this.sql.exec('INSERT INTO draft_archives VALUES (?,?)',id,Date.now());
      else if(action==='unarchive'&&current.archivedAt)this.sql.exec('DELETE FROM draft_archives WHERE draft=?',id);
      else if(action==='restore'&&!current.archivedAt&&/^\d+$/.test(version||'')){
        const previous=this.sql.exec('SELECT meta FROM draft_versions WHERE draft=? AND rev=?',id,version).toArray()[0];
        if(!previous)throw problem('Versão indisponível.',404);
        this.checkpoint(id,current);
        this.sql.exec('DELETE FROM draft_parts WHERE draft=?',id);
        this.sql.exec('INSERT INTO draft_parts SELECT draft,part,body FROM draft_version_parts WHERE draft=? AND rev=?',id,version);
        this.sql.exec('UPDATE drafts SET meta=?,stamp=? WHERE id=?',JSON.stringify({...JSON.parse(previous.meta),updatedBy:actor.name}),Date.now(),id);
        this.trimDraftHistory(id);
      }else throw problem('Ação indisponível para este rascunho.',409);
      this.sql.exec('UPDATE drafts SET rev=rev+1 WHERE id=?',id);
      return this.draftHistory(id);
    });
  }

  saveDraft(id,body,actor,writeAssets,{allowArchived=false}={}){
    const record=body?.record, document=record?.document;
    const name=typeof document?.name==='string'?document.name.trim():'';
    if(!draftId.test(id)||record?.id!==id||!name||name.length>120||document.kind!=='labmattar.presentation'||
      ![1,2].includes(document.schemaVersion)||!Array.isArray(document.pages)||!document.pages.length||document.pages.length>120||
      document.pages.some(page=>typeof page?.id!=='string'||!page.composition))throw problem('Abra uma apresentação válida para salvar o rascunho.');
    const source=record.source;
    const meta={id,name,count:document.pages.length,updatedBy:actor.name,
      ...(source&&/^[a-z0-9][a-z0-9-]{0,110}$/.test(source.projectId||'')&&typeof source.title==='string'?{source:{projectId:source.projectId,title:source.title.slice(0,120)}}:{})};
    const serialized=JSON.stringify(document);
    return this.ctx.storage.transactionSync(()=>{
      this.checkDraftDeleted(id);
      const prior=this.sql.exec('SELECT rev,meta,stamp FROM drafts WHERE id=?',id).toArray()[0];
      const revision=prior?.rev||0;
      if(String(revision)!==body.etag)throw problem('Outra pessoa salvou uma versão mais recente. Guarde sua cópia ou abra a versão do espaço.',409);
      if(!allowArchived&&this.sql.exec('SELECT 1 FROM draft_archives WHERE draft=?',id).toArray().length)throw problem('Este rascunho está arquivado.',409);
      const updatedAt=Date.now(),rev=revision+1;
      if(prior){this.checkpoint(id,prior);this.trimDraftHistory(id);}
      this.sql.exec('INSERT OR REPLACE INTO drafts VALUES (?,?,?,?)',id,JSON.stringify(meta),rev,updatedAt);
      this.sql.exec('DELETE FROM draft_parts WHERE draft=?',id);
      for(let start=0,part=0;start<serialized.length;part++){
        let end=Math.min(start+partSize,serialized.length);
        if(end<serialized.length&&/^[\uDC00-\uDFFF]$/.test(serialized[end]))end--;
        this.sql.exec('INSERT INTO draft_parts VALUES (?,?,?)',id,part,serialized.slice(start,end));
        start=end;
      }
      writeAssets?.();
      return {...meta,etag:String(rev),updatedAt,shared:true};
    });
  }

  active(kind){return this.sql.exec('SELECT approval FROM active_approvals WHERE kind=?',kind).toArray()[0]?.approval||null;}

  releasePart(approval,scope){
    return this.sql.exec('SELECT stamp,state FROM approval_parts WHERE approval=? AND scope=?',approval,scope).toArray()[0];
  }

  view(scope,options){
    const kind=scope==='portfolio'?'portfolio':'site';
    const requested=options.get('mesa-solicitacao');
    if(requested&&!releaseId.test(requested))throw problem('Versão de revisão inválida.',404);
    const requestedEntry=requested?this.sql.exec('SELECT kind FROM approvals WHERE id=?',requested).toArray()[0]:null;
    const item=requested&&!requestedEntry?this.sql.exec('SELECT * FROM item_approvals WHERE id=?',requested).toArray()[0]:null;
    if(requested&&!requestedEntry&&!item)throw problem('Versão indisponível neste espaço.',404);
    const id=requestedEntry?.kind===kind?requested:this.active(kind);
    const part=id?this.releasePart(id,scope):null;
    const release=id?this.sql.exec('SELECT decided,submitted FROM approvals WHERE id=?',id).toArray()[0]:null;
    const state=part?JSON.parse(part.state):this.seed(scope);
    if(requestedEntry?.kind===kind)return {state,etag:part?.stamp||'0',savedAt:release?new Date(release.decided||release.submitted).toISOString():null};
    const selection='SELECT r.* FROM active_item_approvals a JOIN item_approvals r ON r.id=a.approval WHERE ';
    const items=this.sql.exec(selection+(scope==='portfolio'?"a.target='portfolio-layout' OR a.target LIKE 'work:%'":'a.target=?'),
      ...(scope==='portfolio'?[]:[scope])).toArray().filter(row=>row.target!==item?.target);
    if(item&&targetScope(item.target)===scope)items.push(item);
    const time=items.length?Math.max(...items.map(row=>row.decided||row.submitted)):release?.decided||release?.submitted;
    return {state:this.mergeItems(scope,state,items),etag:part?.stamp||'0',savedAt:time?new Date(time).toISOString():null};
  }

  mergeItems(scope,state,items){
    if(!items.length)return state;
    if(scope!=='portfolio')return JSON.parse(items[0].snapshot);
    const projects=new Map(state.projects.map(project=>[project.id,project]));
    const layout=items.find(item=>item.target===layoutTarget);
    for(const item of items)if(workTarget.test(item.target)){
      const project=JSON.parse(item.snapshot);
      projects.set(project.id,project);
    }
    if(!layout)return {...state,projects:[...projects.values()]};
    const {categories,order}=JSON.parse(layout.snapshot);
    const ordered=order.map(id=>projects.get(id)).filter(Boolean);
    const seen=new Set(ordered.map(project=>project.id));
    return {...state,project_categories:categories,projects:[...ordered,...[...projects.values()].filter(project=>!seen.has(project.id))]};
  }

  targetValue(target,state){
    if(workTarget.test(target))return state.projects.find(project=>project.id===target.slice(5))||null;
    if(target===layoutTarget)return {categories:state.project_categories,order:state.projects.map(project=>project.id)};
    return state;
  }

  itemStatus(target){
    const scope=targetScope(target);
    if(!groups.site.includes(scope)&&scope!=='portfolio')throw problem('Escolha um capítulo ou uma obra.');
    if(target==='portfolio')throw problem('Escolha uma obra ou a ordem do catálogo.');
    const draft=this.targetValue(target,this.latest(scope).state);
    const base=this.targetValue(target,this.view(scope,new URLSearchParams()).state);
    if(!draft)throw problem('A obra não está disponível neste espaço.',404);
    // An unapproved new work belongs to the layout only after the work itself is approved.
    if(target===layoutTarget){
      const approved=new Set(base.order);
      draft.order=draft.order.filter(id=>approved.has(id));
    }
    return {draft,base,changes:equal(draft,base)?[]:describeChanges(target,base,draft)};
  }

  displayItem(row){return {...row,changes:JSON.parse(row.changes)};}

  reviewItems(target,area){
    const pending=this.sql.exec('SELECT '+itemFields+' FROM item_approvals WHERE status=? ORDER BY submitted DESC','pending').toArray();
    const legacy=this.sql.exec('SELECT * FROM approvals WHERE status=? ORDER BY submitted DESC','pending').toArray();
    if(target){
      const {draft,changes}=this.itemStatus(target);
      const active=this.sql.exec('SELECT approval FROM active_item_approvals WHERE target=?',target).toArray()[0]?.approval||null;
      const versions=this.sql.exec('SELECT '+itemFields+' FROM item_approvals WHERE target=? ORDER BY submitted DESC LIMIT 25',target).toArray();
      return {target,title:workTarget.test(target)?draft.title:null,active,changes,releases:versions.map(row=>this.displayItem(row))};
    }
    const titles=new Map(this.latest('portfolio').state.projects.map(project=>['work:'+project.id,project.title]));
    const targets=area==='site'?groups.site:area==='portfolio'?[layoutTarget,...titles.keys()]:[];
    const labels=Object.fromEntries(titles);
    const items=targets.map(id=>({id,title:labels[id]||null,pending:pending.some(item=>item.target===id)}));
    return {items,labels,pending:pending.map(row=>this.displayItem(row)),legacy};
  }

  submitItem(body,actor){
    const target=body?.target,note=this.note(body?.note,800);
    if(typeof target!=='string')throw problem('Escolha um capítulo ou uma obra.');
    return this.ctx.storage.transactionSync(()=>{
      if(this.sql.exec("SELECT 1 FROM item_approvals WHERE target=? AND status='pending'",target).toArray().length)throw problem('Este conteúdo já está em revisão.',409);
      const {draft,changes}=this.itemStatus(target);
      if(!changes.length)throw problem('Salve uma alteração neste conteúdo antes de enviá-lo.',409);
      const id=crypto.randomUUID();
      this.sql.exec("INSERT INTO item_approvals(id,target,status,submitted,author,note,snapshot,changes) VALUES (?,?,'pending',?,?,?,?,?)",
        id,target,Date.now(),actor.name,note,JSON.stringify(draft),JSON.stringify(changes));
      return {id};
    });
  }

  decideItem(id,body,actor){
    if(actor.role!=='responsavel')throw problem('Só o responsável pode decidir uma aprovação.',403);
    const action=body?.action,note=this.note(body?.note,800);
    if(!releaseId.test(id)||!['approve','changes','restore'].includes(action))throw problem('Decisão inválida.');
    if(action==='changes'&&!note)throw problem('Descreva os ajustes para a equipe.');
    return this.ctx.storage.transactionSync(()=>{
      const entry=this.sql.exec('SELECT * FROM item_approvals WHERE id=?',id).toArray()[0];
      if(!entry)throw problem('Solicitação indisponível.',404);
      let next=id;
      const now=Date.now();
      if(action==='restore'){
        const state=this.reviewItems(entry.target);
        if(entry.status!=='approved'||state.active===id||state.releases.some(row=>row.status==='pending'))throw problem('Escolha uma versão anterior sem revisão pendente.',409);
        next=crypto.randomUUID();
        this.sql.exec("INSERT INTO item_approvals VALUES (?,?,'approved',?,?,?,?,?,?,?,?,?)",next,entry.target,now,actor.name,'',now,actor.name,note,id,entry.snapshot,entry.changes);
      }else{
        if(entry.status!=='pending')throw problem('Esta solicitação já foi decidida.',409);
        this.sql.exec('UPDATE item_approvals SET status=?,decided=?,decided_by=?,decision_note=? WHERE id=?',action==='approve'?'approved':'changes',now,actor.name,note,id);
      }
      if(action!=='changes')this.sql.exec('INSERT OR REPLACE INTO active_item_approvals VALUES (?,?)',entry.target,next);
      return {id:next};
    });
  }

  approvals(){
    const active=Object.fromEntries(Object.keys(groups).map(kind=>[kind,this.active(kind)]));
    const pending=this.sql.exec(`SELECT * FROM approvals WHERE status='pending' ORDER BY submitted DESC`).toArray();
    const history=this.sql.exec(`SELECT * FROM approvals WHERE status!='pending' ORDER BY decided DESC LIMIT 30`).toArray();
    const changed=Object.fromEntries(Object.entries(groups).map(([kind,scopes])=>[kind,scopes.filter(scope=>this.latest(scope).etag!==(this.releasePart(active[kind],scope)?.stamp||'0'))]));
    return {active,changed,releases:[...pending,...history]};
  }

  submit(body,actor){
    const kind=body?.kind;
    const note=this.note(body?.note,800);
    if(!knownGroup(kind))throw problem('Escolha Site ou Portfólio.');
    return this.ctx.storage.transactionSync(()=>{
      if(this.sql.exec(`SELECT id FROM approvals WHERE kind=? AND status='pending'`,kind).toArray().length)throw problem('Este conjunto já está em aprovação.',409);
      const active=this.active(kind),parts=groups[kind].map(scope=>[scope,this.latest(scope)]);
      if(parts.every(([scope,part])=>part.etag===(this.releasePart(active,scope)?.stamp||'0')))throw problem('Salve uma alteração antes de solicitar aprovação.',409);
      const id=crypto.randomUUID(),submitted=Date.now();
      this.sql.exec(`INSERT INTO approvals(id,kind,status,submitted,author,note) VALUES (?,?,'pending',?,?,?)`,id,kind,submitted,actor.name,note);
      for(const [scope,part] of parts)this.sql.exec('INSERT INTO approval_parts VALUES (?,?,?,?)',id,scope,part.etag,JSON.stringify(part.state));
      return {id};
    });
  }

  note(value,limit){
    if(value===undefined)return '';
    if(typeof value!=='string'||value.length>limit)throw problem('A observação excede o limite.');
    return value.trim();
  }

  decide(id,body,actor){
    if(actor.role!=='responsavel')throw problem('Só o responsável do espaço pode decidir uma aprovação.',403);
    const action=body?.action,note=this.note(body?.note,800);
    if(!releaseId.test(id)||!['approve','changes','restore'].includes(action))throw problem('Decisão inválida.');
    return this.ctx.storage.transactionSync(()=>{
      const entry=this.sql.exec('SELECT * FROM approvals WHERE id=?',id).toArray()[0];
      if(!entry)throw problem('Solicitação indisponível.',404);
      if(action==='restore'){
        if(entry.status!=='approved'||this.active(entry.kind)===id)throw problem('Escolha uma aprovação anterior.',409);
        if(this.sql.exec(`SELECT id FROM approvals WHERE kind=? AND status='pending'`,entry.kind).toArray().length)throw problem('Decida a solicitação pendente antes de restaurar outra versão.',409);
        const next=crypto.randomUUID(),now=Date.now();
        this.sql.exec(`INSERT INTO approvals VALUES (?,?,'approved',?,?,?,?,?,?,?)`,next,entry.kind,now,actor.name,'',now,actor.name,note,id);
        this.sql.exec('INSERT INTO approval_parts SELECT ?,scope,stamp,state FROM approval_parts WHERE approval=?',next,id);
        this.sql.exec('INSERT OR REPLACE INTO active_approvals VALUES (?,?)',entry.kind,next);
        return {id:next};
      }
      if(entry.status!=='pending')throw problem('Esta solicitação já foi decidida.',409);
      const status=action==='approve'?'approved':'changes';
      this.sql.exec('UPDATE approvals SET status=?,decided=?,decided_by=?,decision_note=? WHERE id=?',status,Date.now(),actor.name,note,id);
      if(status==='approved')this.sql.exec('INSERT OR REPLACE INTO active_approvals VALUES (?,?)',entry.kind,id);
      return {id};
    });
  }
}
