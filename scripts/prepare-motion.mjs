import {readFile,writeFile,mkdir,cp,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {motionProjects} from '../tools/matriz-vetorial/src/motion-catalog.mjs';
import {fingerprint,rendererFingerprint} from './motion-fingerprint.mjs';

const root=path.resolve(import.meta.dirname,'..');
const allowPending=process.argv.includes('--allow-pending-exports');
const entries=motionProjects();
const rendererHash=await rendererFingerprint();
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const projectsDirectory=path.join(root,'public/motion/projects');
await mkdir(projectsDirectory,{recursive:true});
let exported={};
try{exported=JSON.parse(await readFile(path.join(root,'public/motion/exports.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
const catalog=[];
for(const entry of entries){
  const projectHash=fingerprint(entry.project);
  const video=`/motion/videos/${entry.id}.mp4`;
  const poster=`/motion/posters/${entry.id}.png`;
  const record=exported[entry.id];
  let ready=false;
  if(record && record.projectHash===projectHash && record.rendererHash===rendererHash){
    const bytes=await readFile(path.join(root,'public',video));
    assert.ok(bytes.length>32&&bytes.subarray(4,8).toString()==='ftyp',`MP4 inválido: ${entry.id}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,`Vídeo alterado sem registro: ${entry.id}`);
    assert.ok(bytes.length<20*1024*1024,`Otimize o vídeo para web: ${entry.id}`);
    assert.ok((await stat(path.join(root,'public',poster))).size>0,`Pôster ausente: ${entry.id}`);
    ready=true;
  }
  assert.ok(ready||allowPending,`Export ausente ou desatualizado: ${entry.id}; use --allow-pending-exports somente para revisão local.`);
  await writeFile(path.join(projectsDirectory,`${entry.id}.json`),JSON.stringify(entry.project,null,2)+'\n');
  catalog.push({id:entry.id,title:entry.title,status:entry.status,group:entry.group,duration:entry.duration,aspect:entry.project.aspect,cut:entry.cut??null,projectHash,video:ready?video:null,poster:ready?poster:null,width:record?.width??null,height:record?.height??null,sha256:record?.sha256??null,rendererHash:record?.rendererHash??null,project:`/motion/projects/${entry.id}.json`,editor:`/motion/matriz/index.html?roteiro=${entry.id}`});
}
function cards(ids){return ids.map(id=>catalog.find(entry=>entry.id===id)).map(entry=>{
  const nativeSize=entry.video&&Number.isInteger(entry.width)&&entry.width>0&&Number.isInteger(entry.height)&&entry.height>0;
  assert.ok(!entry.video||nativeSize,'Missing verified native video size: '+entry.id);
  const ratio=nativeSize?`${entry.width} / ${entry.height}`:entry.aspect.replace(':',' / ');
  const sizeLimit=nativeSize?`max-width:${entry.width}px;`:'';

  const title=entry.displayTitle||entry.title;
  const content=entry.video?`<video data-motion-ink data-motion-gallery data-motion-controls="false" muted loop playsinline preload="auto" poster="${entry.poster}" aria-label="${esc(title)}"><source src="${entry.video}" type="video/mp4"><a href="${entry.video}">Baixar vídeo</a></video>`:'<p class="detail">Prévia local: exportação pendente.</p>';
  return `<article class="motion-card" data-motion-id="${entry.id}"><h3>${esc(title)}</h3><p class="motion-card-description">${esc(descriptions[entry.id])}</p><div class="motion-frame" style="aspect-ratio:${ratio};${sizeLimit}">${content}</div><div class="motion-links detail">${entry.video?`<a href="${entry.video}" download>BAIXAR MP4</a>`:''}<a href="${entry.editor}">EDITAR NA MATRIZ ↗</a></div></article>`;
}).join('\n');}
const descriptions={
  'm-form':'O giro apresenta o perfil comum, no qual ocorre a transformação. O recipiente gira e retorna ao M.',
  'mattar-rhythm':'As letras iniciam a transformação em tempos alternados e retornam em resposta umas às outras.',
  'composition':'A transformação percorre as letras de MATTAR em sequência, preservando suas correspondências.',
  'acervo-mattar':'Os recipientes dão lugar às letras até formar o logotipo completo.',
  'abertura-fecho':'A assinatura alterna transformação e permanência do logotipo para abrir ou encerrar uma sequência.',
  'perfil-corte':'O perfil do M marca a passagem para a próxima imagem, durante a transformação em recipiente.',
  'passagem-bastao':'As letras se transformam em sucessão, criando uma passagem ritmada entre composições.',
  'forma-intervalo':'O recipiente surge a partir de uma linha, gira e volta à linha; a passagem acontece durante o intervalo.'
};
const groups=[
  {id:'roteiros',title:'SÍMBOLO EM MOVIMENTO',description:'O giro altera a orientação do volume; a transformação altera sua forma no perfil de correspondência. O M assume a forma de um recipiente e retorna à sua geometria original.',ids:['m-form']},
  {id:'assinaturas',title:'ASSINATURAS ANIMADAS',description:'As letras de MATTAR se transformam nos recipientes correspondentes. A organização dos tempos distingue os roteiros. Toda assinatura termina com o logotipo completo e legível.',ids:['mattar-rhythm','composition','acervo-mattar','abertura-fecho']},
  {id:'transicoes',title:'TRANSIÇÕES',description:'Os giros e as transformações articulam a passagem entre imagens, cenas e composições. Cada roteiro oferece um gesto e um ponto de corte próprio, a ser utilizado na edição. Os tempos exatos permanecem na Matriz.',ids:['perfil-corte','passagem-bastao','forma-intervalo']},
];
const displayNames={
  'm-form':'M + FORMA',
  'mattar-rhythm':'RITMO ALTERNADO',
  'composition':'MATTAR EM SEQUÊNCIA',
  'acervo-mattar':'FORMAÇÃO DE MATTAR',
  'abertura-fecho':'ABERTURA E FECHO',
  'perfil-corte':'CORTE NO PERFIL',
  'passagem-bastao':'PASSAGEM DE BASTÃO',
  'forma-intervalo':'FORMA E INTERVALO'
};
for(const entry of catalog)entry.displayTitle=displayNames[entry.id]||entry.title;
const gallery=groups.map(group=>`<section class="chapter lm-manual-section" id="${group.id}" data-motion-group="${group.id}"><div class="inner"><h2 class="lm-manual-section-title">${group.title}</h2><p>${group.description}</p>${group.id==='roteiros'?'<p class="detail motion-playback-hint">Clique no vídeo para pausar ou retomar.</p>':''}<div class="motion-grid">${cards(group.ids)}</div></div></section>`).join('\n');

await writeFile(path.join(root,'public/motion/catalog.json'),JSON.stringify({schemaVersion:1,items:catalog},null,2)+'\n');
const template=await readFile(path.join(root,'design/motion.html'),'utf8');
assert.equal(template.split('<!--MOTION_GALLERY-->').length,2);
await writeFile(path.join(root,'public/motion.html'),template.replace('<!--MOTION_GALLERY-->',gallery));
await writeFile(path.join(root,'content/motion.json'),JSON.stringify({schemaVersion:1,items:catalog},null,2)+'\n');
await mkdir(path.join(root,'public/motion/matriz'),{recursive:true});
await cp(path.join(root,'tools/matriz-vetorial/dist'),path.join(root,'public/motion/matriz'),{recursive:true});
console.log(`Motion: ${catalog.length} roteiros; ${catalog.filter(x=>x.video).length} vídeos verificados.`);
