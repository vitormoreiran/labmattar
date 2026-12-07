import {createHash} from 'node:crypto';
const expected = process.env.EXPECTED_SHA;
if (!/^[a-f0-9]{40}$/.test(expected || '')) throw Error('Revisão esperada ausente');
const origin = process.env.VERIFY_PREVIEW === '1' ? process.env.OFFICIAL_PREVIEW_URL : 'https://labmattar.com';
if (!origin || !/^https:\/\/(?:labmattar\.com|[a-f0-9]+-mattar-portfolio\.vitormoreiran\.workers\.dev)$/.test(origin)) throw Error('Origem de verificação inesperada');
// Deploying a version and propagating its domain route are separate events.
// Confirm the exact release before checking pages; an older response never passes.
let confirmed = false, release;
for (let attempt = 0; attempt < 18; attempt++) {
  try {
    const response = await fetch(origin + '/portfolio-release.json?revision=' + expected + '&probe=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (response.ok) {
      const candidate=await response.json();
      if(candidate.sha===expected){release=candidate;confirmed=true;break;}
    }
  } catch (error) { console.log('Aguardando a revisão no domínio: ' + error.message); }
  if (attempt < 17) await new Promise(resolve => setTimeout(resolve, 3000));
}
if (!confirmed) throw Error('O domínio ainda não serve esta revisão');
for (const route of ['/', '/capitulo-4/sesc', '/capitulo-4/bradesco', '/capitulo-4/simposio/']) {
  const response = await fetch(origin + route + '?revision=' + expected, { redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error('Página indisponível: ' + route + ' (' + response.status + ')');
  const html = await response.text();
  if (html.length < 1000) throw Error('Página incompleta: ' + route);

}
for(const item of release.presentations||[]){
 const route=item.route;
 if(!/^\/capitulo-4\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(route))throw Error('Endereço público inválido: '+route);
 const [page,record]=await Promise.all([route,route+'publication.json'].map(file=>fetch(origin+file+'?revision='+expected,{
   cache:'no-store',signal:AbortSignal.timeout(25000),
 })));
 if(!page.ok||!record.ok)throw Error('Publicação indisponível: '+route);
 const manifest=await record.json();
 const digest=createHash('sha256').update(Buffer.from(await page.arrayBuffer())).digest('hex');
 if(manifest.status!=='published'||manifest.route!==route||manifest.htmlSha256!==digest)throw Error('Apresentação diverge da versão aprovada: '+route);
 if(route==='/capitulo-4/como-penso-como/'){
   const client='/assets/page-oorIu5QC.js';
   const linkModule='/assets/cpc-presentation-link.mjs';
   const [portfolio,chapter,link]=await Promise.all(['/capitulo-2',client,linkModule].map(file=>fetch(origin+file+'?revision='+expected,{
     cache:'no-store',signal:AbortSignal.timeout(20000),
   })));
   if(!portfolio.ok||!(await portfolio.text()).includes('href="'+client+'"')||
      !chapter.ok||!(await chapter.text()).includes('import "'+linkModule+'";')||
      !link.ok||!(await link.text()).includes(route))throw Error('Link de Como Penso Como indisponível no Portfólio');
 }
}
// Identity must NOT be served from the institutional hostname.
for(const route of ['/inicio','/manual','/tipografia','/laboratorio','/compor.html',
 '/assinatura-email.html','/motion/matriz/index.html','/api/acervo/status']){
 const res=await fetch(origin+route+'?revision='+expected,{
  redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(20000)
 });
 if(res.status!==404)throw Error('Identidade ainda acessível no portfólio: '+route+' ('+res.status+')');
}
console.log(origin + ': revisão confirmada e páginas existentes disponíveis.');