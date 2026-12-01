import { DurableObject } from 'cloudflare:workers';

const cookieName='__Host-labmattar-account';
const day=86_400_000;
const keyFormat=/^mesa_[0-9a-f]{64}$/;
const passFormat=/^equipe_[0-9a-f]{48}$/;
const recoveryFormat=/^recuperar_[0-9a-f]{64}$/;
const identifier=/^[a-f0-9-]{36}$/;
const encoder=new TextEncoder();
const hex=bytes=>Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
const random=length=>hex(crypto.getRandomValues(new Uint8Array(length)));
const digest=async value=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const problem=(text,status=400)=>Object.assign(new Error(text),{status});
const token=request=>request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-labmattar-account=([0-9a-f]{64})(?:;|$)/)?.[1];
const cookie=(value,age)=>`${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;

function registry(env){return env.MESA_ACCOUNTS.get(env.MESA_ACCOUNTS.idFromName('preview-accounts'));}

export async function getMesaAccount(request,env){
  const session=token(request);
  if(!session)return null;
  if(!env.MESA_ACCOUNTS)throw problem('Contas indisponíveis na prévia.',503);
  const response=await registry(env).fetch('https://mesa-accounts.invalid/session',{headers:{'x-mesa-session':session}});
  if(!response.ok)throw problem('Não foi possível verificar a conta.',503);
  const {account}=await response.json();
  return account;
}

export async function routeMesaAccount(request,env){
  const url=new URL(request.url);
  if(url.pathname!=='/mesa-api/account'&&!url.pathname.startsWith('/mesa-api/account/'))return null;
  if(!env.MESA_ACCOUNTS)return json({error:'Contas indisponíveis na prévia.'},503);
  if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Origem inválida.'},403);
  const action=url.pathname.slice('/mesa-api/account'.length)||'/session';
  const headers=new Headers();
  const session=token(request);
  if(session)headers.set('x-mesa-session',session);
  headers.set('x-mesa-network',request.headers.get('CF-Connecting-IP')||'preview');
  const length=Number(request.headers.get('Content-Length'));
  if(length>4096)return json({error:'Dados da conta acima do limite.'},413);
  let body;
  try{
    if(request.body){
      const stream=request.body.getReader(),decoder=new TextDecoder();
      let size=0;
      body='';
      for(;;){
        const {value,done}=await stream.read();
        if(done)break;
        size+=value.byteLength;
        if(size>4096){await stream.cancel();return json({error:'Dados da conta acima do limite.'},413);}
        body+=decoder.decode(value,{stream:true});
      }
      body+=decoder.decode();
    }
  }catch{return json({error:'Dados da conta inválidos.'},400);}
  return registry(env).fetch(new Request('https://mesa-accounts.invalid'+action,{method:request.method,headers,body}));
}

export class MesaAccounts extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, space TEXT NOT NULL, role TEXT NOT NULL, access_hash TEXT NOT NULL UNIQUE);
      CREATE INDEX IF NOT EXISTS accounts_by_space ON accounts(space);
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS passes (token_hash TEXT PRIMARY KEY, space TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS attempts (address TEXT PRIMARY KEY, expires INTEGER NOT NULL, count INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS recovery_codes (account TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL);`);
  }

  async session(request){
    const value=request.headers.get('x-mesa-session');
    if(!/^[0-9a-f]{64}$/.test(value||''))return null;
    return this.sql.exec(`SELECT a.id, a.name, a.space, a.role, s.name AS spaceName FROM sessions t
      JOIN accounts a ON a.id=t.account JOIN spaces s ON s.id=a.space WHERE t.token_hash=? AND t.expires>?`,await digest(value),Date.now()).toArray()[0]||null;
  }

  async signIn(account,key){
    const session=random(32);
    this.sql.exec('DELETE FROM sessions WHERE expires<=?',Date.now());
    this.sql.exec('INSERT INTO sessions VALUES (?,?,?)',await digest(session),account.id,Date.now()+14*day);
    const response=json({account,...(key?{key}:{})},key?201:200);
    response.headers.set('Set-Cookie',cookie(session,14*86_400));
    return response;
  }

  async limit(request){
    const address=await digest(request.headers.get('x-mesa-network')||'preview'),now=Date.now();
    this.sql.exec('DELETE FROM attempts WHERE expires<=?',now);
    const attempts=this.sql.exec(`INSERT INTO attempts VALUES (?,?,1) ON CONFLICT(address) DO UPDATE SET count=count+1 RETURNING count`,address,now+600_000).one();
    if(attempts.count>32)throw problem('Muitas tentativas. Aguarde alguns minutos e tente novamente.',429);
  }

  async create(body){
    const name=typeof body.name==='string'?body.name.trim():'';
    const spaceName=typeof body.spaceName==='string'?body.spaceName.trim():'';
    const pass=typeof body.invite==='string'?body.invite.trim().toLowerCase():'';
    if(!name||name.length>80||(!pass&&(!spaceName||spaceName.length>80))||pass&&!passFormat.test(pass))throw problem('Informe seu nome e o espaço ou convite.');
    const passHash=pass?await digest(pass):null;
    const key='mesa_'+random(32), accessHash=await digest(key),id=crypto.randomUUID();
    const account=this.ctx.storage.transactionSync(()=>{
      const row=passHash?this.sql.exec(`SELECT p.space AS space, s.name AS name FROM passes p JOIN spaces s ON s.id=p.space WHERE p.token_hash=? AND p.expires>?`,passHash,Date.now()).toArray()[0]:null;
      if(passHash&&!row)throw problem('Convite inválido, usado ou vencido.',404);
      const space=row?.space||crypto.randomUUID(),role=row?'editor':'responsavel';
      if(row){
        if(this.sql.exec('SELECT COUNT(*) AS total FROM accounts WHERE space=?',space).one().total>=20)throw problem('Este espaço já tem 20 contas.',409);
        this.sql.exec('DELETE FROM passes WHERE token_hash=?',passHash);
      }else this.sql.exec('INSERT INTO spaces VALUES (?,?)',space,spaceName);
      this.sql.exec('INSERT INTO accounts VALUES (?,?,?,?,?)',id,name,space,role,accessHash);
      return {id,name,space,spaceName:row?.name||spaceName,role};
    });
    return this.signIn(account,key);
  }

  team(account){
    const members=this.sql.exec('SELECT id,name,role FROM accounts WHERE space=? ORDER BY role DESC,name COLLATE NOCASE',account.space).toArray();
    const invites=account.role==='responsavel'?this.sql.exec('SELECT token_hash AS id, expires FROM passes WHERE space=? AND expires>? ORDER BY expires DESC',account.space,Date.now()).toArray():[];
    return {members,invites};
  }

  async manage(account,body){
    const {action,id}=body||{};
    if(action==='revoke-invite'){
      const issuer=this.sql.exec('SELECT role FROM accounts WHERE id=? AND space=?',account.id,account.space).toArray()[0];
      if(issuer?.role!=='responsavel'||!keyFormat.test('mesa_'+id))throw problem('Convite indisponível.',403);
      this.sql.exec('DELETE FROM passes WHERE token_hash=? AND space=?',id,account.space);
      return json(this.team(account));
    }
    if(!identifier.test(id||''))throw problem('Escolha um membro da equipe.');
    const code=action==='recovery'?'recuperar_'+random(32):null;
    const hash=code?await digest(code):null;
    return this.ctx.storage.transactionSync(()=>{
      const issuer=this.sql.exec('SELECT role FROM accounts WHERE id=? AND space=?',account.id,account.space).toArray()[0];
      const member=this.sql.exec('SELECT id,role FROM accounts WHERE id=? AND space=?',id,account.space).toArray()[0];
      if(!issuer||!member)throw problem('O membro não faz parte deste espaço.',404);
      if(action==='recovery'&&(id===account.id||issuer.role==='responsavel')){
        const expires=id===account.id?null:Date.now()+2*day;
        this.sql.exec('INSERT OR REPLACE INTO recovery_codes VALUES (?,?,?)',id,hash,expires??253402300799000);
        return json({code,expires});
      }
      if(issuer.role!=='responsavel'||id===account.id||member.role!=='editor')throw problem('Só o responsável pode alterar o acesso de outro membro.',403);
      if(action==='remove'){
        this.sql.exec('DELETE FROM sessions WHERE account=?',id);
        this.sql.exec('DELETE FROM recovery_codes WHERE account=?',id);
        this.sql.exec('DELETE FROM accounts WHERE id=?',id);
      }else if(action==='transfer'){
        this.sql.exec(`UPDATE accounts SET role=CASE WHEN id=? THEN 'responsavel' ELSE 'editor' END WHERE id IN (?,?)`,id,id,account.id);
        return json(this.team({...account,role:'editor'}));
      }else throw problem('Ação da equipe inválida.');
      return json(this.team(account));
    });
  }

  async recover(body){
    const code=typeof body.code==='string'?body.code.trim().toLowerCase():'';
    if(!recoveryFormat.test(code))throw problem('Código de recuperação inválido ou vencido.',401);
    const key='mesa_'+random(32);
    const [hash,accessHash]=await Promise.all([digest(code),digest(key)]);
    const account=this.ctx.storage.transactionSync(()=>{
      const member=this.sql.exec(`SELECT a.id,a.name,a.space,a.role,s.name AS spaceName FROM recovery_codes r
        JOIN accounts a ON a.id=r.account JOIN spaces s ON s.id=a.space WHERE r.token_hash=? AND r.expires>?`,hash,Date.now()).toArray()[0];
      if(!member)throw problem('Código de recuperação inválido ou vencido.',401);
      this.sql.exec('DELETE FROM recovery_codes WHERE account=?',member.id);
      this.sql.exec('DELETE FROM sessions WHERE account=?',member.id);
      this.sql.exec('UPDATE accounts SET access_hash=? WHERE id=?',accessHash,member.id);
      return member;
    });
    return this.signIn(account,key);
  }

  async fetch(request){
    const path=new URL(request.url).pathname,method=request.method;
    try{
      if(method==='GET'&&path==='/session'){
        const account=await this.session(request),response=json({account});
        if(!account&&request.headers.has('x-mesa-session'))response.headers.set('Set-Cookie',cookie('',0));
        return response;
      }
      if(method==='POST'&&['/create','/login','/recover'].includes(path)){
        await this.limit(request);
        const body=await request.json().catch(()=>null);
        if(!body||typeof body!=='object')throw problem('Dados da conta inválidos.');
        if(path==='/create')return await this.create(body);
        if(path==='/recover')return await this.recover(body);
        const key=typeof body.key==='string'?body.key.trim().toLowerCase():'';
        const account=keyFormat.test(key)&&this.sql.exec(`SELECT a.id,a.name,a.space,a.role,s.name AS spaceName FROM accounts a JOIN spaces s ON s.id=a.space WHERE a.access_hash=?`,await digest(key)).toArray()[0];
        if(!account)throw problem('Chave da conta inválida.',401);
        return await this.signIn(account);
      }
      if(method==='POST'&&path==='/logout'){
        const session=request.headers.get('x-mesa-session');
        if(/^[0-9a-f]{64}$/.test(session||''))this.sql.exec('DELETE FROM sessions WHERE token_hash=?',await digest(session));
        return new Response(null,{status:204,headers:{'Cache-Control':'no-store','Set-Cookie':cookie('',0)}});
      }
      if(method==='POST'&&path==='/invite'){
        const account=await this.session(request);
        if(account?.role!=='responsavel')throw problem('Só quem responde pelo espaço pode convidar a equipe.',403);
        const invite='equipe_'+random(24), expires=Date.now()+2*day;
        const hash=await digest(invite);
        if(this.sql.exec('SELECT role FROM accounts WHERE id=?',account.id).toArray()[0]?.role!=='responsavel')throw problem('A responsabilidade pelo espaço mudou.',403);
        this.sql.exec('DELETE FROM passes WHERE expires<=?',Date.now());
        if(this.sql.exec('SELECT COUNT(*) AS total FROM passes WHERE space=?',account.space).one().total>=20)throw problem('Use os convites ativos antes de gerar outro.',409);
        this.sql.exec('INSERT INTO passes VALUES (?,?,?)',hash,account.space,expires);
        return json({invite,expires,inviteId:hash},201);
      }
      if(path==='/team'&&['GET','POST'].includes(method)){
        const account=await this.session(request);
        if(!account)throw problem('Entre na sua conta para gerenciar a equipe.',401);
        return method==='GET'?json(this.team(account)):await this.manage(account,await request.json().catch(()=>null));
      }
      throw problem('Rota da conta indisponível.',404);
    }catch(error){return json({error:error.status?error.message:'Não foi possível acessar a conta.'},error.status||500);}
  }
}
