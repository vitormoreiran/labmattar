import {textMotionProfile} from './lab-text-motion.mjs';

const css=`
@media screen {
html[data-chapter-reader] { background:#111110; color-scheme:dark; scroll-behavior:auto; scroll-snap-type:y proximity; }
[data-chapter-reader] body { --reader-bar:calc(56px + env(safe-area-inset-bottom,0px)); background:#111110; color:#f7f6f2; }
[data-chapter-reader] .export-page { min-height:100svh; padding:0 0 var(--reader-bar); scroll-margin:0; }
[data-chapter-reader] .page-art { width:min(100%,calc(var(--page-ratio,1.778) * (100svh - var(--reader-bar)))); aspect-ratio:var(--page-ratio,1.778); max-width:none!important; box-shadow:none; }
[data-chapter-reader] .presentation-nav { position:fixed; inset:auto 0 0; min-height:var(--reader-bar); display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); gap:8px; padding:0 clamp(10px,3vw,42px) env(safe-area-inset-bottom,0px); border:0; border-top:1px solid #fff2; background:#111110; color:#f7f6f2; }
[data-chapter-reader] .presentation-nav strong { max-width:100%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.chapter-stepper { display:flex; align-items:center; gap:2px; font-variant-numeric:tabular-nums; }
[data-chapter-reader] .presentation-nav button,.chapter-index button { color:inherit; font:inherit; border:0; background:transparent; min-height:44px; cursor:pointer; }
.chapter-stepper button { min-width:44px; font-size:19px!important; }
.chapter-stepper button:disabled { opacity:.3; cursor:default; }
.chapter-counter { min-width:64px; text-align:center; }
.chapter-open { justify-self:end; padding-inline:6px; }
.chapter-index { color:#f7f6f2; background:#1a1918; width:min(480px,calc(100% - 28px)); max-height:min(70svh,650px); padding:0 16px 12px; border:1px solid #fff4; }
.chapter-index::backdrop { background:#000a; }
.chapter-index header { display:flex; position:sticky; top:0; align-items:center; justify-content:space-between; padding:8px 0; background:#1a1918; }
.chapter-index h2 { font:inherit; font-size:18px; margin:0; }
.chapter-index header button { min-width:44px; font-size:22px; }
.chapter-index ol { padding:0; margin:0; list-style:none; }
.chapter-index li button { display:flex; align-items:center; gap:14px; width:100%; padding:6px 8px; border-top:1px solid #fff2; text-align:left; }
.chapter-index li button span:first-child { min-width:30px; color:#bcb7ae; font-variant-numeric:tabular-nums; }
.chapter-index button[aria-current],.chapter-index button:hover { background:#fff1; }
.chapter-actions { border-top:1px solid #fff2; display:flex; gap:16px; padding:8px; }
}
@media print {
.chapter-index { display:none!important; }
[data-chapter-reader] .page-art:not(:has(.print-scene)) .screen-scene { display:block; }
}`;

// Serialized into the presentation so downloaded HTML works offline.
export function mountChapterReader(profile){
  const pages=[...document.querySelectorAll('main > .export-page')];
  const nav=document.querySelector('.presentation-nav');
  if(!pages.length||!nav)return;
  const chapters=new Map(),positions=new Map(),mounted=new Map();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let current=-1,cancelEntrance=()=>{},scheduled=0,entranceVersion=0;
  for(const [i,page] of pages.entries()){
    positions.set(page,i);
    page.style.setProperty('--page-ratio',page.dataset.pageRatio);
    const title=page.dataset.readerChapter;
    if(title&&!chapters.has(title))chapters.set(title,i);
  }
  function element(tag,label,className){
    const node=document.createElement(tag);
    if(label)node.textContent=label;
    if(className)node.className=className;
    return node;
  }
  const previous=nav.querySelector('#previous'),next=nav.querySelector('#next'),counter=nav.querySelector('#page-count');
  previous.textContent='←';previous.setAttribute('aria-label','Página anterior');
  next.textContent='→';next.setAttribute('aria-label','Próxima página');
  counter.className='chapter-counter';counter.setAttribute('aria-live','polite');
  const stepper=element('div',null,'chapter-stepper');stepper.append(previous,counter,next);
  const open=element('button','Sumário','chapter-open');open.type='button';open.setAttribute('aria-haspopup','dialog');
  nav.append(stepper,open);
  const index=element('dialog',null,'chapter-index');index.setAttribute('aria-label','Sumário da apresentação');
  const header=element('header'),close=element('button','×');close.setAttribute('aria-label','Fechar sumário');
  header.append(element('h2','Sumário'),close);
  const list=element('ol');
  const links=new Map([...chapters].map(([title,position])=>{
    const item=element('li'),button=element('button');button.type='button';
    button.append(element('span',String(position+1).padStart(2,'0')),element('span',title));
    item.append(button);list.append(item);
    button.onclick=()=>{index.close();show(position);};
    return [title,button];
  }));
  index.append(header,list);document.body.append(index);
  const actions=element('div',null,'chapter-actions');
  for(const id of ['save-project','print']){
    const button=nav.querySelector('#'+id);
    if(button){actions.append(button);button.addEventListener('click',()=>index.close(),{capture:true});}
  }
  if(actions.children.length)index.append(actions);
  open.onclick=()=>{index.showModal();(links.get(pages[current]?.dataset.readerChapter)||close).focus();};
  close.onclick=()=>index.close();

  function mount(position){
    const source=pages[position]?.querySelector('template[data-page-scene]');
    if(!source||mounted.has(position))return;
    const content=source.content.cloneNode(true);
    mounted.set(position,[...content.children]);
    source.after(content);
  }
  function preload(position){
    for(let i=Math.max(0,position-1);i<=Math.min(pages.length-1,position+2);i++)mount(i);
    for(const [i,nodes] of mounted)if(i<position-2||i>position+3){
      nodes.forEach(node=>node.remove());mounted.delete(i);
    }
  }
  function play(page){
    const groups=[...page.querySelectorAll('[data-page-entrance]')];
    if(reduced.matches||!groups.length)return ()=>{};
    page.dataset.entranceCount=String(Number(page.dataset.entranceCount||0)+1);
    const effects=groups.map(group=>group.animate(profile.frames,{
      ...profile.timing,duration:group.dataset.pageEntrance==='headline'?profile.timing.duration:650,
    }));
    const words=[];
    for(const node of page.querySelectorAll('[data-page-entrance="headline"] text')){
      const length=node.getComputedTextLength();
      if(!length||!/[A-ZÀ-Ü]/iu.test(node.textContent))continue;
      const ghost=node.cloneNode(true);
      ghost.setAttribute('aria-hidden','true');ghost.setAttribute('textLength',String(length));
      ghost.setAttribute('lengthAdjust','spacingAndGlyphs');
      const visibility=node.style.visibility;
      node.style.visibility='hidden';node.after(ghost);
      words.push({node,ghost,visibility,letters:[...node.textContent]});
    }
    let interval,timeout,stopped=false;
    const start=performance.now(),alphabet=[...profile.alphabet];
    const stop=()=>{
      if(stopped)return;
      stopped=true;
      clearInterval(interval);clearTimeout(timeout);reduced.removeEventListener('change',stop);
      for(const effect of effects)effect.cancel();
      for(const {node,ghost,visibility} of words){ghost.remove();node.style.visibility=visibility;}
    };
    if(words.length){
      const tick=()=>{
        const progress=(performance.now()-start)/850;
        for(const {ghost,letters} of words)ghost.textContent=letters.map((letter,i)=>
          /[\p{L}\d]/u.test(letter)&&i/letters.length>progress?alphabet[Math.floor(Math.random()*alphabet.length)]:letter).join('');
      };
      tick();interval=setInterval(tick,62);
    }
    timeout=setTimeout(stop,profile.timing.duration);reduced.addEventListener('change',stop);
    return stop;
  }
  function update(position){
    if(position===current)return;
    const version=++entranceVersion;
    cancelEntrance();
    const old=pages[current];
    if(old)for(const video of old.querySelectorAll('video[controls]'))video.pause();
    current=position;preload(position);
    counter.textContent=(position+1)+' / '+pages.length;
    previous.disabled=position===0;next.disabled=position===pages.length-1;
    links.forEach((link,title)=>{
      if(pages[position].dataset.readerChapter===title)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    Promise.resolve(document.fonts?.ready).then(()=>{if(version===entranceVersion)cancelEntrance=play(pages[position]);});
  }
  function show(position){
    const target=Math.max(0,Math.min(position,pages.length-1));
    mount(target);pages[target].scrollIntoView({block:'start',behavior:'instant'});update(target);
  }
  function measure(){
    scheduled=0;
    const page=document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('.export-page');
    if(positions.has(page))update(positions.get(page));
  }
  function schedule(){if(!scheduled)scheduled=requestAnimationFrame(measure);}
  previous.onclick=()=>show(current-1);next.onclick=()=>show(current+1);
  addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule,{passive:true});
  addEventListener('beforeprint',()=>{cancelEntrance();pages.forEach((page,i)=>mount(i));});
  addEventListener('afterprint',()=>preload(current));
  document.addEventListener('keydown',event=>{
    if(index.open||event.altKey||event.ctrlKey||event.metaKey||event.target.closest?.('input,textarea,select,video,[contenteditable]'))return;
    const delta={ArrowRight:1,ArrowDown:1,PageDown:1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[event.key];
    if(!delta&&!['Home','End'].includes(event.key))return;
    event.preventDefault();event.stopImmediatePropagation();
    show(event.key==='Home'?0:event.key==='End'?pages.length-1:current+delta);
  },true);
  const anchor=pages.findIndex(page=>'#'+page.id===location.hash);
  show(Math.max(0,anchor));
}

export const chapterReaderHead='<style>'+css+'</style><script>document.addEventListener("DOMContentLoaded",()=>('+mountChapterReader.toString()+')('+JSON.stringify(textMotionProfile)+'),{once:true});</script>';
