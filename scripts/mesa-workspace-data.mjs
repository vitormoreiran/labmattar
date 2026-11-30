const groups={site:['gastro','chapter','invitation-copy','contact'],portfolio:['portfolio']};
const knownGroup=value=>Object.hasOwn(groups,value);
const draftId=/^project-[a-z0-9-]{1,110}$/;
const releaseId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const sharedDraftLimit=24*1024*1024;
const partSize=400_000;
const problem=(message,status=400)=>Object.assign(new Error(message),{status});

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
      CREATE TABLE IF NOT EXISTS active_approvals (kind TEXT PRIMARY KEY, approval TEXT NOT NULL);`);
  }

  drafts(){
    return this.sql.exec('SELECT meta, rev, stamp FROM drafts ORDER BY stamp DESC').toArray().map(row=>({...JSON.parse(row.meta),etag:String(row.rev),updatedAt:row.stamp,shared:true}));
  }

  draft(id){
    const row=this.sql.exec('SELECT meta, rev, stamp FROM drafts WHERE id=?',id).toArray()[0];
    if(!row)throw problem('Rascunho indisponível neste espaço.',404);
    const parts=this.sql.exec('SELECT body FROM draft_parts WHERE draft=? ORDER BY part',id).toArray();
    return {...JSON.parse(row.meta),document:JSON.parse(parts.map(part=>part.body).join('')),etag:String(row.rev),updatedAt:row.stamp,shared:true};
  }

  saveDraft(id,body,actor){
    const record=body?.record, document=record?.document;
    const name=typeof document?.name==='string'?document.name.trim():'';
    if(!draftId.test(id)||record?.id!==id||!name||name.length>120||document.kind!=='labmattar.presentation'||
      ![1,2].includes(document.schemaVersion)||!Array.isArray(document.pages)||!document.pages.length||document.pages.length>100||
      document.pages.some(page=>typeof page?.id!=='string'||!page.composition))throw problem('Abra uma apresentação válida para salvar o rascunho.');
    const source=record.source;
    const meta={id,name,count:document.pages.length,updatedBy:actor.name,
      ...(source&&/^[a-z0-9][a-z0-9-]{0,110}$/.test(source.projectId||'')&&typeof source.title==='string'?{source:{projectId:source.projectId,title:source.title.slice(0,120)}}:{})};
    const serialized=JSON.stringify(document);
    return this.ctx.storage.transactionSync(()=>{
      const prior=this.sql.exec('SELECT rev FROM drafts WHERE id=?',id).toArray()[0];
      const revision=prior?.rev||0;
      if(String(revision)!==body.etag)throw problem('Outra pessoa salvou uma versão mais recente. Guarde sua cópia ou abra a versão do espaço.',409);
      const updatedAt=Date.now(),rev=revision+1;
      this.sql.exec('INSERT OR REPLACE INTO drafts VALUES (?,?,?,?)',id,JSON.stringify(meta),rev,updatedAt);
      this.sql.exec('DELETE FROM draft_parts WHERE draft=?',id);
      for(let start=0,part=0;start<serialized.length;part++){
        let end=Math.min(start+partSize,serialized.length);
        if(end<serialized.length&&/^[\uDC00-\uDFFF]$/.test(serialized[end]))end--;
        this.sql.exec('INSERT INTO draft_parts VALUES (?,?,?)',id,part,serialized.slice(start,end));
        start=end;
      }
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
    if(requested&&!requestedEntry)throw problem('Versão indisponível neste espaço.',404);
    const id=requestedEntry?.kind===kind?requested:this.active(kind);
    const part=id?this.releasePart(id,scope):null;
    const release=id?this.sql.exec('SELECT decided,submitted FROM approvals WHERE id=?',id).toArray()[0]:null;
    return {state:part?JSON.parse(part.state):this.seed(scope),etag:part?.stamp||'0',savedAt:release?new Date(release.decided||release.submitted).toISOString():null};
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
