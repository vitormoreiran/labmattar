import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {addPublishedCpcYoutubePages} from '../public/lab-cpc-youtube.mjs';

const base='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const route='/capitulo-4/como-penso-como/';
const release=JSON.parse(await readFile(new URL('./mesa-cpc-preview.json',import.meta.url),'utf8'));
const output='dist/client'+route;
const stamp=`<meta name="labmattar-preview-revision" content="${release.revision}">`;
const sourceStamp=`<meta name="labmattar-preview-source" content="${release.sha256}">`;
const assetLimit=25*1024*1024;
const mediaManifest='publication-assets.json';
const mediaTypes={'image/svg+xml':'svg','image/webp':'webp','image/png':'png','image/jpeg':'jpg','font/otf':'otf','font/ttf':'ttf'};
const mediaName=/^assets\/[a-f0-9]{64}\.(svg|webp|png|jpg|otf|ttf)$/;
const digest=content=>createHash('sha256').update(content).digest('hex');

async function install(html,assets){
  assert.ok(html.includes(stamp)&&html.includes(sourceStamp),'HTML da revisão incorreta');
  const presentation=addPublishedCpcYoutubePages(html);
  assert.ok(presentation.includes('id="cpc-youtube-styles"'),'Vídeos do Capítulo 4 indisponíveis no HTML');
  assert.ok(Buffer.byteLength(presentation)<assetLimit,'Página acima do limite de arquivos do Worker');
  await mkdir(output+'assets',{recursive:true});
  for(const [name,bytes] of assets){
    assert.match(name,mediaName);
    assert.ok(bytes.length>0&&bytes.length<assetLimit);
    await writeFile(output+name,bytes);
  }
  await writeFile(output+mediaManifest,JSON.stringify({revision:release.revision,source:release.sha256,assets:[...assets.keys()]}));
  await writeFile(output+'index.html',presentation);
}

function separateMedia(html){
  const assets=new Map();
  const page=html.replace(/data:([a-z0-9+./-]+);base64,([a-z0-9+/=]+)/gi,(_,type,value)=>{
    const ext=mediaTypes[type.toLowerCase()];
    assert.ok(ext,'Formato de mídia inesperado: '+type);
    const bytes=Buffer.from(value,'base64');
    const name='assets/'+digest(bytes)+'.'+ext;
    assets.set(name,bytes);
    return route+name;
  });
  return {page,assets};
}

let published=null;
try{
  const response=await fetch(base+route,{cache:'no-store',signal:AbortSignal.timeout(20_000)});
  if(response.ok){
    const html=await response.text();
    if(html.includes(stamp)&&html.includes(sourceStamp)){
      const index=await fetch(base+route+mediaManifest,{signal:AbortSignal.timeout(15_000)});
      const manifest=await index.json();
      assert.equal(manifest.revision,release.revision);
      assert.equal(manifest.source,release.sha256);
      assert.ok(Array.isArray(manifest.assets)&&manifest.assets.every(name=>mediaName.test(name)));
      const assets=new Map();
      for(let i=0;i<manifest.assets.length;i+=12)await Promise.all(manifest.assets.slice(i,i+12).map(async name=>{
        const response=await fetch(base+route+name,{signal:AbortSignal.timeout(25_000)});
        assert.ok(response.ok,name);
        const bytes=Buffer.from(await response.arrayBuffer());
        assert.equal(digest(bytes),name.slice(7,71));
        assets.set(name,bytes);
      }));
      published={html,assets};
    }
  }
}catch(error){
  console.log('Consulta à versão anterior:',error.message);
}
if(published){
  await install(published.html,published.assets);
  console.log('Capítulo 4 · Como Penso Como · revisão '+release.revision+' reutilizada.');
}else if(process.argv.includes('--reuse')){
  process.exitCode=1;
}else{
  const {chromium}=await import('playwright');
  const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{});
  try{
    const context=await browser.newContext({viewport:{width:1580,height:1020},reducedMotion:'reduce'});
    const session=await context.request.post(base+'/mesa-api/drafts/session',{headers:{Origin:base},timeout:30_000});
    assert.equal(session.status(),200,'Abra o espaço de trabalho da prévia');
    const response=await context.request.get(base+'/mesa-api/drafts/'+release.id,{timeout:80_000});
    assert.equal(response.status(),200,'Leia o rascunho de publicação');
    const record=await response.json();
    assert.equal(record.etag,release.revision,'A revisão indicada para o Capítulo 4 foi alterada');
    const deck=record.document;
    assert.equal(createHash('sha256').update(JSON.stringify(deck)).digest('hex'),release.sha256,'O conteúdo não corresponde à revisão conferida');
    assert.equal(deck.pages.length,release.pages);
    assert.equal(deck.imageAssets.length,release.images);
    const occurrences=deck.pages.flatMap(page=>page.gallery?.items??[]);
    assert.equal(occurrences.length,release.images);
    assert.deepEqual(new Set(occurrences.map(item=>item.assetId)),new Set(deck.imageAssets.map(asset=>asset.id)));
    const acts=deck.pages.filter(page=>release.actPages.includes(page.id));
    assert.equal(acts.length,9);
    assert.deepEqual(acts.map(page=>page.id),release.actPages);
    assert.equal(new Set(acts.map(page=>page.chapter)).size,9);
    for(const act of acts){
      const index=deck.pages.indexOf(act);
      assert.ok(act.chapter&&deck.pages[index-1]?.chapter!==act.chapter,'O ato deve começar em sua primeira página');
    }
    const page=await context.newPage();
    await page.goto(base+'/compor.html?studio=1&embedded=mesa&thumbnail=1#laboratorio',{waitUntil:'domcontentloaded',timeout:60_000});
    await page.waitForFunction(()=>window.LabPages?.load&&window.LabRenderer?.capture,{},{timeout:45_000});
    await page.evaluate(async input=>{await LabPages.load(input);await document.fonts.ready;},deck);
    const progress=setInterval(()=>page.locator('#labExportStatus').textContent({timeout:3000}).then(message=>{
      if(message)console.log(message);
    }).catch(()=>{}),20_000);
    let artifact;
    try{
      artifact=await page.evaluate(async()=>{
        const html=await LabPages.export('preview',{returnPreview:true,review:true});
        if(!html?.size)throw Error(document.getElementById('labExportStatus').textContent||'Exportação do Capítulo 4 indisponível');
        return {html:await html.text(),url:URL.createObjectURL(html)};
      });
    }finally{clearInterval(progress);}
    const check=await context.newPage();
    await check.goto(artifact.url+'#'+acts[2].id,{waitUntil:'domcontentloaded',timeout:80_000});
    const summary=check.getByRole('button',{name:'Sumário',exact:true});
    await summary.click();
    const index=check.getByRole('dialog',{name:'Sumário da apresentação'});
    assert.equal(await index.locator('li button').count(),new Set(deck.pages.map(p=>p.chapter)).size);
    const chapterButton=chapter=>index.locator('li button').filter({has:check.getByText(chapter,{exact:true})});
    assert.equal(await chapterButton(acts[2].chapter).getAttribute('aria-current'),'page');
    await chapterButton(acts[3].chapter).click();
    const sectionStart=deck.pages.findIndex(page=>page.id===acts[3].id)+1;
    assert.equal(await check.locator('#page-count').textContent(),sectionStart+' / '+deck.pages.length);
    const {page:html,assets}=separateMedia(artifact.html.replace('</head>',()=>stamp+sourceStamp+'<meta name="robots" content="noindex, nofollow"></head>'));
    await install(html,assets);
    console.log('Capítulo 4 · '+deck.pages.length+' páginas · '+Buffer.byteLength(html)+' bytes de HTML · '+assets.size+' mídias.');
  }finally{await browser.close();}
}
