import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { chapterAssetRoot, chapterAssets, chapterDataModule, chapterModule, contactModule } from './mesa-capitulo-3-runtime.mjs';
import { prepareMesaSite } from './prepare-mesa-site.mjs';

// These public assets were patched after the recovered official build.
// Acquire the exact inspected revisions with read-only requests at build time.
const published = new Map([
  ['/assets/index-DaKY3Ax1.css','efb4b8e840460a47c44ffb1de89ef5b91251f4a9bdb6ca22504c0dfc388c7316'],
  ['/assets/i18n.js','4f76730807ecefa2e0619feb5f5ca0b5003c64021d74aced0455a0c235588a28'],
  ['/i18n/pt.json','2adf0dfb034388d796274d2b2d0f56a572b21dd382884024b2ebaeab1ecc2f28'],
  ['/i18n/en.json','0073d2cf642ef05027688793e45fb50bb69d69fc8d99507c41460963f4711cce'],
  ['/i18n/es.json','2cc956c1caf2ca4dbe60667d61aec2147022c9be8c090c4c257941128dd0e9e7'],
]);

function replaceOnce(text, old, replacement) {
  if (text.split(old).length !== 2) throw Error('O pacote oficial do capítulo mudou. Revise o ponto de ligação da prévia.');
  return text.replace(old, replacement);
}

export function prepareContactRenderer(code) {
  code = replaceOnce(code,'{t as a}from"./use-published-site-content-UMumlnTl.js"','{useContactDraft as a,contactLink,renderContactEntries}from"/mesa-editor/contact-runtime.mjs"');
  for (const key of ['title','summary','contactName','email','phone']) {
    code = replaceOnce(code,'children:c.'+key,'"data-contact-field":"'+key+'",children:c.'+key);
  }
  code = replaceOnce(code,'href:`mailto:${c.email}`','href:contactLink("email",c.email)');
  code = replaceOnce(code,'href:`tel:${(c.phone??``).replace(/\\D/g,``)}`','href:contactLink("phone",c.phone)');
  return replaceOnce(code,'children:c.phone})]})]})','children:c.phone})]}),renderContactEntries(c)]})');
}

export async function prepareChapterRuntime(directory = 'dist/client') {
  const root = directory + chapterAssetRoot;
  await mkdir(root,{recursive:true});
  await copyFile('scripts/mesa-capitulo-3-publicado.html',root+'/capitulo-3.txt');
  await copyFile('scripts/mesa-capitulo-5-previa.html',root+'/capitulo-5.txt');
  await Promise.all(chapterAssets.map(async path => {
    const target = root + path;
    await mkdir(dirname(target),{recursive:true});
    if (path === chapterDataModule) {
      await writeFile(target, "export { useChapterDraft as t } from '/mesa-editor/chapter-runtime-data.mjs';\n");
    } else if (path === chapterModule) {
      let code = await readFile('site-oficial/public'+path,'utf8');
      // The original animation cleans up the text nodes it previously owned.
      // A content key lets React renew only the changed copy, leaving video and layout mounted.
      code = replaceOnce(code,'children:l.summary})]})})','children:l.summary}),(l.body??[]).map((e,i)=>(0,c.jsx)(`p`,{children:e},i))]},JSON.stringify([l.title,l.summary,l.body]))},`proposta`)');
      code = replaceOnce(code,'(d.body??[]).map(e=>(0,c.jsx)(`p`,{children:e},e))]})})','(d.body??[]).map((e,i)=>(0,c.jsx)(`p`,{children:e},i))]},JSON.stringify([d.title,d.summary,d.body]))},`obras-comissionadas`)');
      code = replaceOnce(code,'(f.body??[]).map(e=>(0,c.jsx)(`p`,{children:e},e))]})})]})]})','(f.body??[]).map((e,i)=>(0,c.jsx)(`p`,{children:e},i))]},JSON.stringify([f.title,f.summary,f.body]))},`processo-criativo`)])})]})');
      code = replaceOnce(code,'`Capítulo 3: como trabalhamos`,children:[','`Capítulo 3: como trabalhamos`,children:withChapterSections(e,[');
      // Media metadata and image decoding can change the chapter height after a draft is rendered.
      code = replaceOnce(code,'let e=!1,t,n=[];return(async()=>','let e=!1,t,n=[],observer,refreshFrame;return(async()=>');
      code = replaceOnce(code,'a.refresh()}))})(),()=>{e=!0,t?.revert()',
        'a.refresh();let story=document.querySelector(`.chapter3-shell .story`);if(story){observer=new ResizeObserver(()=>{cancelAnimationFrame(refreshFrame);refreshFrame=requestAnimationFrame(()=>a.refresh())});observer.observe(story)}}))})(),()=>{e=!0,observer?.disconnect(),cancelAnimationFrame(refreshFrame),t?.revert()');
      code = "import { withChapterSections } from '/mesa-editor/chapter-runtime-data.mjs';\n" + code;
      await writeFile(target,code);
    } else if (path === contactModule) {
      await writeFile(target,prepareContactRenderer(await readFile('site-oficial/public'+path,'utf8')));
    } else if (path === '/assets/navigation-shared.js') {
      let code = await readFile('site-oficial/public'+path,'utf8');
      // The editor opens ready for work. The separate saved page keeps the site's guide.
      code = replaceOnce(code,'if(!guideSeen){',"if(!guideSeen && !(window.parent!==window && new URLSearchParams(location.search).get('mesa')==='1')){");
      code = replaceOnce(code,"const chapters=[['/','GASTROPERFORMANCE']","const chapters=[['/capitulo-1','GASTROPERFORMANCE']");
      code = replaceOnce(code,"class:'lm-home',href:'/'","class:'lm-home',href:'/capitulo-1'");
      code = replaceOnce(code,"if(chapter===2)return projectGroups.flatMap(g=>[{id:g.id,label:g.title,group:true},...g.projects.map(([id,label])=>({id,label}))]).concat({id:'como-trabalhamos',label:'COMO TRABALHAMOS'}).filter(x=>document.getElementById(x.id));",
        "if(chapter===2)return sectionNodes.filter(node=>node.matches('.chapter2-category,.chapter2-project,.chapter2-contact-panel')).map(node=>({id:node.id,label:node.querySelector('h2,h3')?.textContent?.trim()||node.getAttribute('aria-label')||node.id,group:node.matches('.chapter2-category')}));");
      code = replaceOnce(code,'    return (chapterTopics[chapter]?.items||[])',
        '    if(chapter===3)return sectionNodes.map(node=>({id:node.id,label:node.dataset.navTitle||chapterTopics[3].items.find(([id])=>id===node.id)?.[1]})).filter(x=>x.label);\n    return (chapterTopics[chapter]?.items||[])');
      await writeFile(target,code);
    } else if (published.has(path)) {
      const source = await fetch(new URL(path,'https://labmattar.com'),{redirect:'error',signal:AbortSignal.timeout(20_000)});
      if (!source.ok) throw Error('Não foi possível obter o asset público '+path);
      const bytes = Buffer.from(await source.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('hex') !== published.get(path)) throw Error('A versão publicada de '+path+' mudou. Confira a paridade antes de publicar a prévia.');
      // A abertura mantém o estilo publicado quando recebe mais de um parágrafo.
      if (path.endsWith('.css')) {
        await writeFile(target,bytes.toString('utf8').replaceAll('.chapter5-hero .chapter5-copy>p:last-child','.chapter5-hero .chapter5-copy>p'));
      } else await writeFile(target,bytes);
    } else {
      await copyFile('site-oficial/public'+path,target);
    }
  }));
  await prepareMesaSite(directory,chapterAssetRoot);
}
