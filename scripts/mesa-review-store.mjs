import { DurableObject } from 'cloudflare:workers';
import { guestReaderHead } from './lab-guest-reader.mjs';

export const reviewToken = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const reviewLifetime = 7 * 86_400_000;
const reviewLimit = 24 * 1024 * 1024;
const partSize = 512 * 1024;
const policy = [
  "sandbox allow-scripts", "default-src 'none'", "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data:', 'media-src data: blob:',
  "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');
const headers = {
  'Content-Type':'text/html; charset=utf-8', 'Content-Security-Policy':policy,
  'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow, noarchive', 'X-Content-Type-Options':'nosniff',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
};

function readerHeaders(request) {
  const value=request.headers.get('x-mesa-media-origin');
  if(!value)return headers;
  const origin=URL.parse(value);
  if(!origin||origin.origin!==value||!['http:','https:'].includes(origin.protocol))return headers;
  return {...headers,'Content-Security-Policy':policy.replace('media-src data: blob:','media-src data: blob: '+origin.origin+'/mesa-video/')};
}

export function reviewMissing(method) {
  const page = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisão indisponível · LABMATTAR</title><style>body{margin:12vh auto;padding:0 24px;max-width:32rem;background:#f7f6f2;color:#24211d;font:16px system-ui}h1{font:2.2rem Georgia,serif}</style><h1>Revisão indisponível</h1><p>Peça um novo link a quem criou esta revisão.</p></html>';
  return new Response(method === 'HEAD' ? null : page,{status:404,headers});
}

export class MesaReview extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS manifest (expires INTEGER NOT NULL, bytes INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS parts (part INTEGER PRIMARY KEY, bytes BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS invitation (expires INTEGER NOT NULL, review TEXT NOT NULL, grant TEXT NOT NULL);`);
  }

  async store(request) {
    const expires = Number(request.headers.get('x-mesa-expires'));
    if (!request.body || !Number.isSafeInteger(expires) || expires <= Date.now() || expires > Date.now()+reviewLifetime) {
      return new Response('Versão de revisão inválida.',{status:400});
    }
    const parts = [];
    let length = 0, count = 0, part = new Uint8Array(partSize);
    for await (const bytes of request.body) {
      length += bytes.byteLength;
      if (length > reviewLimit) return new Response('O arquivo de revisão excede 24 MB. Reduza o tamanho das mídias.',{status:413});
      for (let offset=0; offset<bytes.byteLength;) {
        const copied = Math.min(partSize-count,bytes.byteLength-offset);
        part.set(bytes.subarray(offset,offset+copied),count);
        count += copied;
        offset += copied;
        if (count === partSize) {
          parts.push(part);
          part = new Uint8Array(partSize);
          count = 0;
        }
      }
    }
    if (count) parts.push(part.slice(0,count));
    const start = parts[0] && new TextDecoder().decode(parts[0].subarray(0,256));
    if (!start || !/^<!doctype html>/i.test(start)) return new Response('Gere o arquivo usando a apresentação da Mesa.',{status:400});
    await this.ctx.storage.setAlarm(expires);
    this.ctx.storage.transactionSync(()=>{
      this.sql.exec('DELETE FROM manifest; DELETE FROM parts;');
      parts.forEach((bytes,index)=>this.sql.exec('INSERT INTO parts VALUES (?,?)',index,bytes));
      this.sql.exec('INSERT INTO manifest VALUES (?,?)',expires,length);
    });
    return new Response(null,{status:201});
  }

  async alarm() {
    this.sql.exec('DELETE FROM manifest; DELETE FROM parts; DELETE FROM invitation;');
  }

  async fetch(request) {
    if(new URL(request.url).pathname==='/invitation'){
      if(request.method==='POST'){
        const {expires,review,grant}=await request.json();
        if(!reviewToken.test(review)||!reviewToken.test(grant)||!Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+reviewLifetime)return new Response(null,{status:400});
        await this.ctx.storage.setAlarm(expires);
        this.sql.exec('INSERT INTO invitation VALUES (?,?,?)',expires,review,grant);
        return new Response(null,{status:201});
      }
      if(request.method==='GET'){
        const row=this.sql.exec('SELECT expires,review,grant FROM invitation WHERE expires>?',Date.now()).toArray()[0];
        return row?Response.json(row):new Response(null,{status:404});
      }
    }
    if (request.method === 'POST') return this.store(request);
    if (request.method === 'DELETE') {
      await this.alarm();
      await this.ctx.storage.deleteAlarm();
      return new Response(null,{status:204});
    }
    const entry = this.sql.exec('SELECT expires,bytes FROM manifest').toArray()[0];
    if (!entry || entry.expires <= Date.now()) return reviewMissing(request.method);
    const responseHeaders=readerHeaders(request);
    if (request.method === 'HEAD') return new Response(null,{headers:responseHeaders});
    const list = this.sql;
    let index = 0;
    const stream = new ReadableStream({pull(controller) {
      const part = list.exec('SELECT bytes FROM parts WHERE part=?',index++).toArray()[0];
      if (part) controller.enqueue(new Uint8Array(part.bytes));
      else controller.close();
    }});
    // Older review snapshots gain the same reader while keeping their authored pages.
    let readerIncluded=false;
    return new HTMLRewriter()
      .on('style[data-mesa-guest-reader]',{element(){readerIncluded=true;}})
      .on('head',{element(head){head.onEndTag(end=>{if(!readerIncluded)end.before(guestReaderHead,{html:true});});}})
      .transform(new Response(stream,{headers:responseHeaders}));
  }
}
