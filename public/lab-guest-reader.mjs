const css = `@media screen {
html.guest-reader { background:#111110; color-scheme:dark; scroll-behavior:auto; scroll-snap-type:y proximity; }
.guest-reader body { --guest-controls:calc(68px + env(safe-area-inset-bottom,0px)); background:#111110; color:#f5f3ed; }
.guest-reader .export-page { min-height:100svh; padding:0 0 var(--guest-controls); scroll-margin:0; }
.guest-reader .export-page[data-matrix-page=screen] { background:#181818; }
.guest-reader .export-page[data-matrix-page=multiply] { background:#f7f6f2; }
.guest-reader .page-art { width:min(100%,calc(var(--guest-ratio,1.778) * (100svh - var(--guest-controls)))); max-width:none!important; box-shadow:none; }
.guest-reader .export-page[data-portrait] .page-art { width:min(calc(100% - 24px),calc(var(--guest-ratio) * (100svh - var(--guest-controls) - 24px))); box-shadow:0 10px 40px #0004; }
.guest-reader .presentation-nav { position:fixed; inset:auto 0 0; min-height:var(--guest-controls); z-index:10; display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); align-items:center; gap:12px; padding:8px clamp(12px,3vw,42px) calc(8px + env(safe-area-inset-bottom,0px)); background:#111110; border:0; border-top:1px solid #fff2; font-size:14px; letter-spacing:0; }
.guest-reader .presentation-nav strong { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; color:#d5d2ca; font-weight:300; }
.guest-stepper { display:flex; align-items:center; gap:4px; padding:2px; border:1px solid #fff2; border-radius:30px; background:#1d1d1b; }
.guest-reader .presentation-nav button, .guest-pages button { background:transparent; border:0; cursor:pointer; color:inherit; font:inherit; min-height:44px; border-radius:24px; }
.guest-reader .presentation-nav button:hover:not(:disabled), .guest-pages button:hover { background:#fff1; }
.guest-reader .presentation-nav button:disabled { opacity:.28; cursor:default; }
.guest-reader .guest-stepper button { display:grid; place-items:center; min-width:44px; padding:0; }
.guest-stepper button::before { content:''; width:7px; height:7px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(-45deg); }
.guest-stepper button#previous::before { transform:rotate(135deg); }
.guest-stepper #page-count { min-width:48px; text-align:center; font-variant-numeric:tabular-nums; }
.guest-reader .presentation-nav .guest-index { justify-self:end; padding:0 14px; }
.guest-pages { color:#f5f3ed; background:#1a1a18; border:1px solid #fff3; border-radius:16px; width:min(420px,calc(100% - 24px)); max-height:min(575px,75svh); margin:auto; padding:14px; }
.guest-pages::backdrop { background:#0009; }
.guest-pages header { display:flex; align-items:center; justify-content:space-between; padding:0 4px 8px 12px; }
.guest-pages h2 { margin:0; font-size:18px; font-weight:300; }
.guest-pages ol { padding:0; margin:0; list-style:none; }
.guest-pages button { border-radius:8px; }
.guest-pages header button { min-width:44px; font-size:22px; }
.guest-pages li button { width:100%; text-align:left; padding:8px 12px; display:flex; align-items:center; gap:14px; }
.guest-pages li button[aria-current=page] { background:#ffffff13; }
.guest-pages li span:first-child { min-width:24px; font-variant-numeric:tabular-nums; color:#b0aca2; }
@media(max-width:520px) {
  .guest-reader body { --guest-controls:calc(62px + env(safe-area-inset-bottom,0px)); }
  .guest-reader .presentation-nav { gap:6px; font-size:13px; }
  .guest-reader .presentation-nav .guest-index { padding-inline:8px; }
  .guest-stepper #page-count { min-width:42px; }
}
@media(max-width:640px) and (orientation:portrait) {
  .guest-reader .export-page:not([data-portrait]) { position:relative; isolation:isolate; overflow:hidden; }
  .guest-reader .export-page:not([data-portrait],[data-matrix-page])::before { content:''; position:absolute; z-index:-1; inset:-12%; background:var(--guest-ambient,none) center / cover; filter:blur(48px) brightness(.42); }
}
}
@media print { .guest-pages { display:none!important; } }`;

function mountGuestReader() {
  const nav=document.querySelector('body > .presentation-nav');
  const pages=[...document.querySelectorAll('main > .export-page')];
  if(!nav||!pages.length||document.documentElement.classList.contains('guest-reader'))return;
  const previous=nav.querySelector('#previous'),next=nav.querySelector('#next'),counter=nav.querySelector('#page-count');
  if(!previous||!next||!counter)return;
  document.documentElement.classList.add('guest-reader');
  let current=0,frame;
  for(const page of pages){
    const size=page.querySelector('.screen-scene svg')?.getAttribute('viewBox')?.trim().split(/\s+/).map(Number);
    if(!size||!(size[2]>0&&size[3]>0))continue;
    page.style.setProperty('--guest-ratio',String(size[2]/size[3]));
    page.toggleAttribute('data-portrait',size[3]>size[2]);
    const matrix=page.querySelector('.matrix-video');
    if(matrix){
      page.dataset.matrixPage=matrix.dataset.blend||'';
      continue;
    }
    const photo=page.querySelector('.screen-scene svg image')?.getAttribute('href');
    if(photo&&/^data:image\/(?:webp|png|jpeg);base64,[\w+/=]+$/.test(photo))page.style.setProperty('--guest-ambient',`url("${photo}")`);
  }
  previous.setAttribute('aria-label','Página anterior');
  next.setAttribute('aria-label','Próxima página');
  previous.textContent=next.textContent='';
  counter.setAttribute('aria-live','polite');
  const stepper=document.createElement('div');
  stepper.className='guest-stepper';
  stepper.append(previous,counter,next);
  const open=document.createElement('button');
  open.type='button';open.className='guest-index';open.textContent='Páginas';open.setAttribute('aria-haspopup','dialog');
  nav.append(stepper,open);
  const index=document.createElement('dialog');
  index.className='guest-pages';index.setAttribute('aria-label','Páginas da apresentação');
  const header=document.createElement('header'),heading=document.createElement('h2'),close=document.createElement('button');
  heading.textContent='Páginas';close.type='button';close.textContent='×';close.setAttribute('aria-label','Fechar páginas');header.append(heading,close);
  const list=document.createElement('ol');
  const items=pages.map((page,i)=>{
    const item=document.createElement('li'),button=document.createElement('button'),number=document.createElement('span'),label=document.createElement('span');
    button.type='button';number.textContent=String(i+1).padStart(2,'0');label.textContent=page.getAttribute('aria-label')||'Página '+(i+1);
    button.append(number,label);item.append(button);list.append(item);
    button.onclick=()=>{index.close();show(i);};
    return button;
  });
  index.append(header,list);document.body.append(index);
  open.onclick=()=>index.showModal();close.onclick=()=>index.close();
  function update(position){
    if(position!==current)for(const video of pages[current].querySelectorAll('video[controls],.matrix-video video'))video.pause();
    current=position;
    const text=(position+1)+' / '+pages.length;
    if(counter.textContent!==text)counter.textContent=text;
    previous.disabled=position===0;next.disabled=position===pages.length-1;
    items.forEach((item,i)=>i===position?item.setAttribute('aria-current','page'):item.removeAttribute('aria-current'));
  }
  function show(position){
    const target=Math.max(0,Math.min(position,pages.length-1));
    pages[target].scrollIntoView({block:'start',behavior:'instant'});
    update(target);
  }
  function measure(){
    frame=0;
    const center=innerHeight/2;
    const position=pages.findIndex(page=>{const box=page.getBoundingClientRect();return box.top<=center&&box.bottom>center;});
    if(position>=0)update(position);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(measure);}
  previous.onclick=()=>show(current-1);next.onclick=()=>show(current+1);
  window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule,{passive:true});
  document.addEventListener('keydown',event=>{
    if(index.open||event.altKey||event.ctrlKey||event.metaKey||event.target.closest?.('input,textarea,select,video,[contenteditable]'))return;
    const delta=({ArrowRight:1,ArrowDown:1,PageDown:1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1})[event.key];
    if(!delta)return;
    event.preventDefault();event.stopImmediatePropagation();show(current+delta);
  },true);
  update(0);schedule();
}

export const guestReaderHead='<style data-mesa-guest-reader>'+css+'</style><script>document.addEventListener("DOMContentLoaded",'+mountGuestReader.toString()+',{once:true});</script>';
