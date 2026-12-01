import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {setTimeout} from 'node:timers/promises';

const require=createRequire(import.meta.url);
const {Miniflare}=process.env.MESA_MINIFLARE?
  await import(process.env.MESA_MINIFLARE):
  createRequire(require.resolve('wrangler/package.json'))('miniflare');

const runtime=resolve(process.env.MESA_EXPIRY_RUNTIME||'dist/server');
const origin='https://mesa-expiry.test';
const mf=new Miniflare({
  modulesRoot:runtime,
  modules:[
    {type:'ESModule',path:runtime+'/mesa-expiry-entry.mjs',contents:
      "import { routeMesa } from './mesa-editor-worker.mjs'; export { MesaReview } from './mesa-review-store.mjs'; export default {fetch:routeMesa};"},
    ...['mesa-editor-worker','mesa-editor-fixtures','mesa-account-worker','mesa-workspace-data','mesa-review-store',
      'mesa-capitulo-3-runtime','mesa-native-seed','lab-guest-reader'].map(name=>({type:'ESModule',path:runtime+'/'+name+'.mjs'})),
  ],
  compatibilityDate:'2026-05-22',
  durableObjects:{MESA_REVIEW:{className:'MesaReview',useSQLite:true}},
});
try{
  const storage=await mf.getDurableObjectNamespace('MESA_REVIEW');
  const review=randomUUID(),code='mesa-'+randomUUID(),grant=randomUUID();
  const hash=createHash('sha256').update(code).digest('hex');
  const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
  const snapshot=storage.get(storage.idFromName(review));
  const invitation=storage.get(storage.idFromName('invite:'+id));
  const expires=Date.now()+5000;
  const stored=await snapshot.fetch('https://review.invalid/content',{
    method:'POST',headers:{'x-mesa-expires':String(expires+60000)},
    body:'<!doctype html><html><head><title>Aleteia</title></head><body><h1>Aleteia por convite</h1></body></html>',
  });
  assert.equal(stored.status,201);
  const prepared=await invitation.fetch('https://review.invalid/invitation',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expires,review,grant}),
  });
  assert.equal(prepared.status,201);
  const enter=()=>mf.dispatchFetch(origin+'/mesa-api/invitations/open',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({code}),
  });
  const valid=await enter();
  assert.equal(valid.status,200);
  const {href}=await valid.json();
  assert.equal(href,'/convite/'+id);
  const activeCookie=valid.headers.get('Set-Cookie').split(';')[0];
  const open=()=>mf.dispatchFetch(origin+href,{headers:{Cookie:activeCookie}});
  const first=await open();
  assert.equal(first.status,200);
  assert.match(await first.text(),/Aleteia por convite/);
  await setTimeout(Math.max(0,expires-Date.now())+50);
  const denied=await enter();
  assert.equal(denied.status,404);
  assert.equal((await denied.json()).error,'Convite indisponível. Peça um novo código.');
  assert.equal(denied.headers.has('Set-Cookie'),false);
  const reopened=await open();
  assert.equal(reopened.status,404);
  assert.match(await reopened.text(),/Revisão indisponível/);
  assert.equal((await snapshot.fetch('https://review.invalid/content',{method:'HEAD'})).status,200);
  console.log('Convite vencido: o código e a sessão antiga foram recusados enquanto a apresentação ainda estava disponível à revisão.');
}finally{await mf.dispose();}
