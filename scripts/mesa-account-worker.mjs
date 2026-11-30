import { DurableObject } from 'cloudflare:workers';

const cookieName='__Host-labmattar-account';
const day=86_400_000;
const keyFormat=/^mesa_[0-9a-f]{64}$/;
const passFormat=/^equipe_[0-9a-f]{48}$/;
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
      CREATE TABLE IF NOT EXISTS attempts (address TEXT PRIMARY KEY, expires INTEGER NOT NULL, count INTEGER NOT NULL);`);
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

  async fetch(request){
    const path=new URL(request.url).pathname,method=request.method;
    try{
      if(method==='GET'&&path==='/session')return json({account:await this.session(request)});
      if(method==='POST'&&['/create','/login'].includes(path)){
        await this.limit(request);
        const body=await request.json().catch(()=>null);
        if(!body||typeof body!=='object')throw problem('Dados da conta inválidos.');
        if(path==='/create')return await this.create(body);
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
        this.sql.exec('DELETE FROM passes WHERE expires<=?',Date.now());
        if(this.sql.exec('SELECT COUNT(*) AS total FROM passes WHERE space=?',account.space).one().total>=20)throw problem('Use os convites ativos antes de gerar outro.',409);
        this.sql.exec('INSERT INTO passes VALUES (?,?,?)',hash,account.space,expires);
        return json({invite,expires},201);
      }
      throw problem('Rota da conta indisponível.',404);
    }catch(error){return json({error:error.status?error.message:'Não foi possível acessar a conta.'},error.status||500);}
  }
}
