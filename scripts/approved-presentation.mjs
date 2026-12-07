import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {cutPresentationHTML} from './cpc-editorial-cut.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const origins=['https://labmattar.com','https://labmattar-mesa-previa.vitormoreiran.workers.dev'];

export function publicPresentationHTML(html,route){
  return html
    .replace(/<meta name="labmattar-preview-(?:revision|source)" content="[a-f0-9]+">/g,'')
    .replace('<meta name="robots" content="noindex, nofollow">','')
    .replace('</head>',`<link rel="canonical" href="https://labmattar.com${route}"></head>`);
}

export async function installApprovedPresentation(manifest,target){
  const snapshot=manifest.approvedSnapshot;
  if(!/^\d+$/.test(snapshot.revision)||!/^([a-f0-9]{64})$/.test(snapshot.sourceHtmlSha256)||
     !/^([a-f0-9]{64})$/.test(snapshot.documentSha256))throw Error('Revisão de origem inválida');
  async function read(origin,file){
    const response=await fetch(origin+manifest.route+file,{redirect:'follow',cache:'no-store',signal:AbortSignal.timeout(22_000)});
    if(!response.ok||!response.url.startsWith(origin+'/'))throw Error('Origem indisponível para '+file+' ('+response.status+')');
    return Buffer.from(await response.arrayBuffer());
  }

  let origin,html;
  const problems=[];
  for(const candidate of origins){
    try{
      const bytes=await read(candidate,'');
      const digest=hash(bytes);
      if(digest===manifest.htmlSha256){origin=candidate;html=bytes;break;}
      const raw=bytes.toString('utf8');
      if(candidate===origins[1]&&digest===snapshot.sourceHtmlSha256&&
         raw.includes(`<meta name="labmattar-preview-revision" content="${snapshot.revision}">`)&&
         raw.includes(`<meta name="labmattar-preview-source" content="${snapshot.documentSha256}">`)){
        const selection=snapshot.editorialCut==='only-cpc'?cutPresentationHTML(raw):raw;
        const normalized=Buffer.from(publicPresentationHTML(selection,manifest.route));
        if(hash(normalized)===manifest.htmlSha256){origin=candidate;html=normalized;break;}
      }
      problems.push(candidate+' contém outra revisão');
    }catch(error){problems.push(candidate+' — '+error.message);}
  }
  if(!html)throw Error('A publicação aprovada está indisponível. '+problems.join(' / '));

  for(const asset of manifest.assets){
    if(!/^assets\/[a-f0-9]{64}\.[a-z0-9]+$/.test(asset.path)||asset.sha256!==asset.path.slice(7,71)||
       !Number.isSafeInteger(asset.bytes)||asset.bytes<1)throw Error('Referência de mídia fora do manifesto');
  }
  await mkdir(path.join(target,'assets'),{recursive:true});
  await writeFile(path.join(target,'index.html'),html);
  for(let start=0;start<manifest.assets.length;start+=10)await Promise.all(manifest.assets.slice(start,start+10).map(async asset=>{
    const bytes=await read(origin,asset.path);
    if(bytes.length!==asset.bytes||hash(bytes)!==asset.sha256)throw Error('Mídia diverge do manifesto: '+asset.path);
    await writeFile(path.join(target,asset.path),bytes);
  }));
}
