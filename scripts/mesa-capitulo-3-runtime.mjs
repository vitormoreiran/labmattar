// Public build used by /capitulo-3, pinned by the recovered official asset paths.
export const chapterPage = '/capitulo-3';
export const contactPage = '/capitulo-5';
export const sitePages = ['/capitulo-1','/capitulo-2','/capitulo-4',chapterPage,contactPage];
export const chapterPreviewAliases = ['/mesa-editor/chapter-preview','/mesa-editor/chapter-preview.html'];
export const chapterModule = '/assets/page-BwU9D39l.js';
export const contactModule = '/assets/page-DIdwMQ_l.js';
export const chapterDataModule = '/assets/use-published-site-content-UMumlnTl.js';
export const chapterAssets = [
  chapterModule,
  contactModule,
  chapterDataModule,
  '/assets/SiteChrome-1hjcrPSD.js',
  '/assets/layout-segment-context-C6qNGBcr.js',
  '/assets/index-DaKY3Ax1.css',
  '/assets/navigation-shared.css',
  '/assets/typography-system.css',
  '/assets/rolldown-runtime-S-ySWqyJ.js',
  '/assets/index-ks4uqjQo.js',
  '/assets/portfolio-defaults-CMjOQCY7.js',
  '/assets/framework-CXnKph_e.js',
  '/assets/chapter-text-motion-v1.js',
  '/assets/typography-fit.js',
  '/assets/navigation-shared.js',
  '/assets/i18n.js',
  '/assets/navigation-data.js',
  '/assets/i18n.css',
  '/assets/ScrollTrigger-DcsOpZjR.js',
  '/assets/gsap-BonqQ7nS.js',
  '/assets/casa-das-palmeiras.jpg',
  '/assets/m.svg',
  '/assets/mattar.svg',
  '/assets/vaso.svg',
  '/assets/ambient-breeze.mp4',
  '/assets/capitulo-5-assinatura.mp4',
  '/fonts/perpetua-titling-light.ttf',
  '/fonts/univers-lt-std-45-light.otf',
  '/i18n/pt.json',
  '/i18n/en.json',
  '/i18n/es.json',
];

export const chapterAssetRoot = '/mesa-capitulo-3-runtime';
export function chapterAssetPath(path,root=chapterAssetRoot) {
  // Workers Assets skips dotfiles. Escape leading underscores as well to keep paths unique.
  return root+path.replace(/\/(?=[._])/g,'/_');
}
const assetPaths = new Set(chapterAssets);
export const siteAssets = [
  '/assets/page-kPe09_cL.js','/assets/page-oorIu5QC.js','/assets/page-DSt4rUw4.js','/assets/signature-handoff.js',
  '/assets/chapter1-autoplay.js','/assets/chapter1-opening-first-frame-20261022.jpg','/assets/chapter1-opening-startup-loop.mp4',
  '/assets/chapter1-opening-sequence-20261022-1080.mp4','/assets/chapter1-opening-sequence-20261022-1440.mp4',
  '/assets/mattar-assinatura.mp4','/assets/chapter2-opening-signature.mp4','/assets/chapter2-project-motion.mp4','/assets/chapter2-section-motion.mp4',
];
export const siteMediaPaths = ['/assets/projects-v2/','/assets/chapter2/','/mesa-site-media/'];

export async function handleChapterRuntime(request, env) {
  const url = new URL(request.url);
  const page = sitePages.find(path => path === url.pathname || path + '/' === url.pathname);
  const isAlias = chapterPreviewAliases.includes(url.pathname);
  const media = siteMediaPaths.some(prefix=>url.pathname.startsWith(prefix));
  if (!page && !isAlias && !assetPaths.has(url.pathname) && !siteAssets.includes(url.pathname) && !media) return null;
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status:405, headers:{ Allow:'GET, HEAD' } });
  if (isAlias) return Response.redirect(new URL(chapterPage,url),302);
  const path = chapterAssetPath(page ? page + '.txt' : url.pathname.replace(/^\/mesa-site-media(?=\/media\/)/,''));
  url.pathname = path;
  const response = await env.ASSETS.fetch(new Request(url, request));
  if (!page || !response.ok) return response;
  const headers = new Headers(response.headers);
  headers.set('Content-Type','text/html; charset=utf-8');
  headers.set('X-Robots-Tag','noindex, nofollow');
  const portfolio = page==='/capitulo-2' ? ' https://i.ytimg.com; frame-src https://www.youtube-nocookie.com' : '';
  headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"+portfolio+"; media-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'");
  return new Response(response.body,{status:response.status,headers});
}
