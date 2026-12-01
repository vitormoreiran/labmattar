import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';
import { chapterAssetPath } from './mesa-capitulo-3-runtime.mjs';

const source = 'site-oficial/public';
const origin = 'https://labmattar.com';
const languages = ['pt','en','es'];
const nativePaths = ['/capitulo-1','/capitulo-2','/capitulo-4'];
const scenes = ['abertura','gastroperformance','simone-mattar','assinatura'];
const inviteInitial = {kicker:'APRESENTAÇÕES · LAB MATTAR',title:'BEM-VINDO',subtitle:'À SUA APRESENTAÇÃO',intro:'Insira o código enviado junto ao seu convite para acessar o material preparado para você.',label:'CÓDIGO DE ACESSO',placeholder:'Digite seu código',button:'ACESSAR',feedback:'O código identifica a apresentação destinada ao seu acesso.'};
const assetPattern = /^\/(?:assets\/(?:projects-v2|chapter2)\/|media\/)[\w./-]+\.(?:jpe?g|webp|avif|png|mp4|webm)$/i;
const youtubePattern = /^https:\/\/i\.ytimg\.com\/vi\/([\w-]{11})\//;
const cadaCorpoId = 'cada-corpo-abre-um-mundo-7fd88076';

function switchCode(code,from,to) {
  if (code.split(from).length !== 2) throw Error('A interface original mudou no trecho: '+from.slice(0,85));
  return code.replace(from,to);
}

export function prepareGastroRenderer(code,initial) {
  code = switchCode(code,'{t as o}from"./use-published-site-content-UMumlnTl.js"','{useGastro as o}from"/mesa-editor/site-native.mjs"');
  if(initial)code=switchCode(code,'l=a,u=e=>','l={...a,pages:{...a.pages,...'+JSON.stringify(initial)+'}},u=e=>');
  code = switchCode(code,'r=e.reduce((t,e,n)=>Math.abs(e.getBoundingClientRect().top-i)<Math.abs(e[t].getBoundingClientRect().top-i)?n:t,0)','r=e.reduce((t,panel,n)=>Math.abs(panel.getBoundingClientRect().top-i)<Math.abs(e[t].getBoundingClientRect().top-i)?n:t,0)');
  for (const variable of ['m','h','g']) {
    if (variable==='m') {
      code = switchCode(code,'children:m.summary})]})','children:m.summary})]},JSON.stringify(m))');
    } else {
      code = switchCode(code,'('+variable+'.body??[]).map(e=>(0,c.jsx)(`p`,{children:e},e))]})]})',
        '('+variable+'.body??[]).map((e,i)=>(0,c.jsx)(`p`,{children:e},i))]})]},JSON.stringify('+variable+'))');
    }
  }
  return code;
}

export function prepareInvitationRenderer(code) {
  const start=code.indexOf(',s={SESC:'), end=code.indexOf('function l(){',start);
  if (start<0||end<0) throw Error('Estrutura do acesso por convite mudou.');
  code = 'import {useInvitation,redeemInvitation} from "/mesa-editor/site-native.mjs";\n'+code.slice(0,start)+';'+code.slice(end);
  code=switchCode(code,'[n,l]=(0,i.useState)(``);','[n,l]=(0,i.useState)(``),[ready,setReady]=(0,i.useState)(false),[busy,setBusy]=(0,i.useState)(false),copy=useInvitation();(0,i.useEffect)(()=>{setReady(true)},[]);');
  for (const [field,value] of Object.entries(inviteInitial)) {
    if (field==='placeholder'||field==='feedback') continue;
    code=switchCode(code,'children:`'+value+'`','children:copy.'+field);
  }
  code=switchCode(code,'placeholder:`Digite seu código`','placeholder:copy.placeholder');
  code=switchCode(code,'children:n||`'+inviteInitial.feedback+'`','children:n||copy.feedback');
  code=switchCode(code,'className:`client-access-form`,','className:`client-access-form`,"data-mesa-invite-ready":ready?"true":undefined,"aria-busy":busy,');
  code=switchCode(code,'type:`submit`,children:copy.button','type:`submit`,disabled:!ready||busy,children:copy.button');
  const submit=code.indexOf('onSubmit:t=>'), stop=code.indexOf(',noValidate:',submit);
  if(submit<0||stop<0)throw Error('Formulário do convite mudou.');
  return code.slice(0,submit)+'onSubmit:async event=>{event.preventDefault();if(!ready||busy)return;const value=new FormData(event.currentTarget).get("presentation-code");setBusy(true);l("");try{await redeemInvitation(String(value??""))}catch(error){l(error.message);setBusy(false)}}'+code.slice(stop);
}

export function preparePortfolioRenderer(code) {
  const lookup='fetch(`/api/content/portfolio`,{cache:`no-store`}).then(e=>e.ok?e.json():null).then(n=>{e&&n?.content&&t(n.content)}).catch(()=>void 0),()=>{e=!1}';
  code = switchCode(code,lookup,'bindPortfolio(content=>{if(e){l(0);d(null);p(0);t(content)}})');
  code = switchCode(code,'if(window.location.hash)restoreHash();','restorePortfolioSelection(restoreHash);');
  // The original motion restores text on teardown. Give edited copy its own DOM nodes.
  code = switchCode(code,'},t.slug)})]},e.name))','},JSON.stringify([t.slug,t.title,t.year,t.description,t.expandedBody]))})]},JSON.stringify([e.id,e.name,e.description])))');
  code = switchCode(code,'cover:n?.cover||t.cover,images:', 'cover:n?.cover||t.cover,coverSequence:n?.coverSequence||t.coverSequence,coverInterval:n?.coverInterval||t.coverInterval,images:');
  code = switchCode(code,'r=t?.slug,i=n.findIndex','r=t?.slug??t?.id,i=n.findIndex');
  code = switchCode(code,'V=B.slug===`aleteia`&&','V=!B.editorGallery&&B.slug===`aleteia`&&');
  code = switchCode(code,'t.images.length+ +(t.slug===`aleteia`&&','t.images.length+ +(!t.editorGallery&&t.slug===`aleteia`&&');
  code = switchCode(code,'className:`chapter2-gallery-count`,type:`button`,','className:`chapter2-gallery-count`,type:`button`,disabled:Boolean(t.editorGallery&&!t.images.length),');
  return 'import {bindPortfolio,restorePortfolioSelection} from "/mesa-editor/site-native.mjs";\n'+code;
}

function inspectNative(portfolio, defaults) {
  const head = portfolio.replace(/import\{[^}]+\}from"[^"]+";/g,'').split('function D(){')[0];
  const preview = runInNewContext(head+';({projects:C,categories:w})',{e:()=>{},t:()=>{},n:()=>{}},{timeout:1000});
  const content = runInNewContext(switchCode(defaults,'export{e as t};','e;'),{}, {timeout:1000});
  return {preview,content};
}

function gastroInitial(html,defaults) {
  const decode=value=>value.replace(/<[^>]+>/g,'').replace(/&(amp|quot|lt|gt|#x27|#39);/g,(_,key)=>({amp:'&',quot:'"',lt:'<',gt:'>','#x27':"'",'#39':"'"})[key]);
  return Object.fromEntries(scenes.map(id=>{
    const fallback=defaults['cap1-'+id];
    const section=html.split('id="'+id+'"')[1]?.split('</section>')[0];
    if(!section)throw Error('Cena original ausente: '+id);
    const heading=section.match(/<h[12]>([\s\S]*?)<\/h[12]>/)?.[1];
    const body=[...section.matchAll(/<p(?: [^>]+)?>([\s\S]*?)<\/p>/g)].map(item=>decode(item[1]));
    const title=id==='abertura'?[...heading.replace(/<span class="perpetua-accent">([^<]+)<\/span>/g,'$1').matchAll(/<span>([^<]+)<\/span>/g)].map(item=>decode(item[1])).join('\n'):heading?decode(heading):fallback.title;
    return ['cap1-'+id,{...fallback,title,summary:body[0]??fallback.summary,body:body.slice(1)}];
  }));
}

function canonicalAsset(value) {
  if (typeof value!=='string') return null;
  let url;
  try{url=new URL(value,origin);}catch{return null;}
  if (url.origin!==origin || !assetPattern.test(url.pathname) || url.pathname.includes('..')) return null;
  return url.pathname;
}

async function recoverCadaCorpo(dictionary) {
  const title='CADA CORPO ABRE UM MUNDO';
  const copy=Object.keys(dictionary);
  const summary=copy.find(text=>text.startsWith('Gastroperformance em cinco atos que reúne gastronomia'));
  const body=copy.find(text=>text.startsWith('Cada Corpo Abre um Mundo foi uma gastroperformance'));
  const directory='/media/novo-'+cadaCorpoId+'/adicionadas';
  const files=(await readdir(source+directory)).filter(file=>/^[\w-]+\.webp$/i.test(file)).sort();
  if(!summary||!body||!files.length)throw Error('O material arquivado de '+title+' está incompleto.');
  return {title,category:'JANTARES IMERSIVOS',summary,body:[body],gallery:files.map(file=>({url:directory+'/'+file,alt:title}))};
}

function composeCatalog(preview,defaults,published,recovered) {
  const assets = new Map();
  const references = new Set();
  const slugs = Array.isArray(published?.previewProjects) ? published.previewProjects : preview.projects;
  const bySlug = new Map(slugs.map(entry=>[entry.slug,entry]));
  for (const entry of preview.projects) if (!bySlug.has(entry.slug)) bySlug.set(entry.slug,entry);
  const entries=[...bySlug];
  if(!bySlug.has(cadaCorpoId)){
    const anchor=entries.findIndex(([slug])=>slug==='poiesis');
    entries.splice(anchor<0?entries.length:anchor+1,0,[cadaCorpoId,recovered]);
  }
  function slideOf(asset,id){
    const url = asset.url||'', yt = youtubePattern.exec(url);
    const caption = String(asset.caption??'').slice(0,20_000), alt=String(asset.alt??'').slice(0,300);
    if (yt) return {id:id+'/youtube-'+yt[1],file:'youtube/'+yt[1],type:'youtube',youtube_id:yt[1],caption_official:caption,alt,included:true,caption_initialized:true};
    const src=canonicalAsset(url);
    if (!src) return null;
    const file='site/'+createHash('sha256').update(src).digest('hex').slice(0,24)+extname(src);
    assets.set(id+'/'+file,src);
    return {id:id+'/'+file,file,type:/\.(mp4|webm)$/i.test(src)?'video':'image',caption_official:caption,alt,included:true,caption_initialized:true};
  }
  const projects = [];
  for (const [slug,native] of entries) {
    if (!/^[a-z0-9][a-z0-9-]{0,110}$/.test(slug||'')) continue;
    const related = published?.projects?.[slug];
    const fallback=slug===cadaCorpoId?recovered:undefined;
    const copy = {...fallback,...defaults.projects[slug],...related};
    const category=native.category||copy.category||preview.projects.find(project=>project.slug===slug)?.category;
    if (!(copy.title||native.title) || !category) continue;
    copy.title||=native.title;
    const savedGallery=related?.gallery??defaults.projects[slug]?.gallery;
    const gallery = [savedGallery,native.images?.map(url=>({url})),fallback?.gallery].find(items=>Array.isArray(items)&&items.length)||[];
    const list = [...gallery];
    if(slug==='aleteia'&&!liveGallery(related)&&!list.some(item=>/\.(mp4|webm)$/i.test(item.url||''))) {
      list.unshift({url:'/media/01-aleteia/video-abertura.mp4',alt:'Vídeo de abertura da Aleteia',caption:'Vídeo de abertura da Aleteia'});
    }
    const coverUrl = copy.cover || native.cover;
    if (coverUrl && !list.some(item=>item.url===coverUrl)) list.push({url:coverUrl,alt:copy.title,caption:'Capa da obra',coverOnly:true});
    const coverUrls = native.coverSequence||copy.coverSequence||[];
    for (const url of coverUrls) if (!list.some(item=>item.url===url)) list.push({url,alt:copy.title,coverOnly:true});
    const seen=new Set();
    const slides = list.map(item=>{
      const slide=slideOf(item,slug);
      if (slide && item.coverOnly) slide.included=false;
      return slide;
    }).filter(slide=>slide&&!seen.has(slide.id)&&seen.add(slide.id));
    const coverVideo=youtubePattern.exec(coverUrl||'')?.[1];
    const cover = slides.find(slide=>coverVideo?slide.youtube_id===coverVideo:assets.get(slug+'/'+slide.file)===canonicalAsset(coverUrl))?.file || slides[0]?.file || '';
    const coverSequence=coverUrls.map(src=>slides.find(slide=>slide.type==='image'&&assets.get(slug+'/'+slide.file)===canonicalAsset(src))?.file).filter(Boolean);
    projects.push({id:slug,folder:slug,title:copy.title,category,year:String(copy.year??''),summary:copy.summary||native.description||'',body:Array.isArray(copy.body)?copy.body:[],cover,slides,active:related?.active!==false&&!related?.hidden,
      cover_mode:coverSequence.length>1?'sequence':'single',...(coverSequence.length>1?{cover_sequence:coverSequence,cover_interval:Math.max(2,Math.min(30,Number(native.coverInterval)||5))}:{})});
  }
  const categories = (published?.previewCategories||preview.categories).map(category=>{
    const copy={...category,...published?.sections?.[category.id]};
    const path=canonicalAsset(copy.cover);
    if(path) references.add(path);
    return {id:category.id,name:category.name||copy.title,description:copy.summary||category.description,cover:path};
  });
  for (const entry of preview.projects) if (canonicalAsset(entry.cover)) references.add(entry.cover);
  return {projects,categories,assets,references};
}

function liveGallery(entry) {return Array.isArray(entry?.gallery);}

async function copyAsset(path,directory,dataRoot) {
  const target = directory+chapterAssetPath(path,dataRoot);
  await mkdir(dirname(target),{recursive:true});
  try { await copyFile(source+path,target); }
  catch (error) {
    if (error.code!=='ENOENT') throw error;
    const response = await fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(25_000)});
    if (!response.ok) throw Error('Mídia pública indisponível: '+path);
    await writeFile(target,new Uint8Array(await response.arrayBuffer()));
  }
}

export async function prepareMesaSite(directory,dataRoot,{published=true}={}) {
  const sources = await Promise.all(['page-kPe09_cL.js','page-oorIu5QC.js','page-DSt4rUw4.js','portfolio-defaults-CMjOQCY7.js'].map(name=>readFile(source+'/assets/'+name,'utf8')));
  const {preview,content}=inspectNative(sources[1],sources[3]);
  const initial=gastroInitial(await readFile('scripts/mesa-capitulo-1-previa.html','utf8'),content.pages);
  let live;
  if (published) {
    try {
      const response=await fetch(origin+'/api/content/portfolio',{redirect:'error',signal:AbortSignal.timeout(10_000)});
      if (response.ok) live=(await response.json()).content;
    }catch{}
  }
  const dictionaries=Object.fromEntries(await Promise.all(languages.map(async lang=>[lang,JSON.parse(await readFile(directory+dataRoot+'/i18n/'+lang+'.json','utf8'))])));
  const recovered=await recoverCadaCorpo(dictionaries.pt);
  const catalog=composeCatalog(preview,content,live,recovered);
  if(catalog.projects.length<preview.projects.length)throw Error('O catálogo completo do Portfólio não pôde ser compilado.');
  const translate=(value,lang)=>dictionaries[lang][value]||value;
  const gastro=Object.fromEntries(languages.map(lang=>[lang,Object.fromEntries(scenes.map(id=>{
    const page={...initial['cap1-'+id],...live?.pages?.['cap1-'+id]}, copy=id==='assinatura'?{ctaLabel:page.ctaLabel}:{title:page.title,summary:page.summary,...(id!=='abertura'?{body:page.body||[]}:{})};
    return [id,Object.fromEntries(Object.entries(copy).map(([key,value])=>[key,Array.isArray(value)?value.map(line=>translate(line,lang)):translate(value,lang)]))];
  }))]));
  const invitation=Object.fromEntries(languages.map(lang=>[lang,Object.fromEntries(Object.entries(inviteInitial).map(([key,value])=>[key,translate(value,lang)]))]));
  const output={projects:catalog.projects,categories:catalog.categories,assets:[...catalog.assets],gastro,invitation};
  await writeFile('dist/server/mesa-native-seed.mjs','export default '+JSON.stringify(output)+';\n');
  const outputAssets=directory+dataRoot+'/assets/';
  await Promise.all([
    writeFile(outputAssets+'page-kPe09_cL.js',prepareGastroRenderer(sources[0],initial)),
    writeFile(outputAssets+'page-oorIu5QC.js',preparePortfolioRenderer(sources[1])),
    writeFile(outputAssets+'page-DSt4rUw4.js',prepareInvitationRenderer(sources[2])),
    ...nativePaths.map(path=>copyFile('scripts/mesa-'+path.slice(1)+'-previa.html',directory+dataRoot+path+'.txt')),
  ]);
  const fixed=['signature-handoff.js','chapter1-autoplay.js','chapter1-opening-first-frame-20261022.jpg','chapter1-opening-startup-loop.mp4','chapter1-opening-sequence-20261022-1080.mp4','chapter1-opening-sequence-20261022-1440.mp4','mattar-assinatura.mp4','chapter2-opening-signature.mp4','chapter2-project-motion.mp4','chapter2-section-motion.mp4'];
  const paths=[...new Set([...fixed.map(name=>'/assets/'+name),'/media/01-aleteia/video-abertura.mp4',...catalog.assets.values(),...catalog.references])];
  for(let start=0;start<paths.length;start+=12)await Promise.all(paths.slice(start,start+12).map(path=>copyAsset(path,directory,dataRoot)));
  console.log('Catálogo da Mesa: '+catalog.projects.length+' obras e '+catalog.assets.size+' referências de mídia ('+(live?'publicação do site e base do repositório':'base do repositório')+').');
}
