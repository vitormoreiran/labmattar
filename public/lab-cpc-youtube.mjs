const escapeMarkup=value=>String(value).replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
})[char]);

function startSeconds(value){
  if(/^\d+$/.test(value))return Number(value);
  const time=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(value);
  return time?3600*Number(time[1]||0)+60*Number(time[2]||0)+Number(time[3]||0):0;
}

export function youtubeEntries(value,label){
  const entries=new Map();
  for(const line of String(value??'').replace(/&amp;/g,'&').split(/\r?\n/)){
    for(const match of line.matchAll(/https?:\/\/[^\s<>"']+/g)){
      let url;
      try{url=new URL(match[0].replace(/[.,;)\]]+$/,''));}catch{continue;}
      const host=url.hostname.toLowerCase();
      const id=host==='youtu.be'?url.pathname.split('/')[1]:
        ['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(host)?
          (url.pathname==='/watch'?url.searchParams.get('v'):
            /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname)?.[1]):null;
      if(!/^[A-Za-z0-9_-]{11}$/.test(id??'')||entries.has(id))continue;
      const title=label||line.slice(0,match.index).trim().replace(/\s*[:·–—-]\s*$/,'')||'Vídeo';
      const start=startSeconds(url.searchParams.get('start')||url.searchParams.get('t')||url.hash.slice(3));
      entries.set(id,{id,title,start:Number.isSafeInteger(start)?start:0});
    }
  }
  return [...entries.values()];
}

export function cpcYoutubePages(project){
  const pages=new Map();
  if(!/^Como Penso Como(?:$|\s*[·—])/i.test(project.name))return pages;
  for(const page of project.pages){
    const text=page.composition?.pages?.[0]?.text;
    const title=text?.title?.value||page.name;
    const showcase=/^vídeos$/i.test(title.trim());
    const body=youtubeEntries(text?.body?.value);
    const details=youtubeEntries(text?.detail?.metadata?.footerLeft,(page.name||title).split(' · ')[0]);
    const entries=[...new Map([...details,...body].map(entry=>[entry.id,entry])).values()];
    if(entries.length)pages.set(page.id,{entries,showcase,title});
  }
  return pages;
}

function playerCards(entries){
  return entries.map(({id,title,start})=>{
    const watchURL='https://www.youtube.com/watch?v='+id+(start?'&amp;t='+start+'s':'');
    return '<article class="cpc-video-card"><div class="cpc-video-player">'+
      '<button type="button" class="cpc-video-play" data-id="'+id+'" data-start="'+start+
      '" aria-label="Reproduzir '+escapeMarkup(title)+'"><span aria-hidden="true">▶</span></button></div>'+
      '<footer><span>'+escapeMarkup(title)+'</span> <a href="'+watchURL+
      '" target="_blank" rel="noopener">Abrir no YouTube ↗</a></footer></article>';
  }).join('');
}

function videoPanel({entries,showcase,title}){
  const cards='<div class="cpc-video-grid">'+playerCards(entries)+'</div>';
  if(showcase)return '<div class="cpc-video-showcase" data-cpc-video-panel><p class="cpc-video-heading">'+
    escapeMarkup(title)+'</p>'+cards+'</div>';
  const label=entries.length===1?'Reproduzir vídeo':'Reproduzir vídeos';
  return '<details class="cpc-video-dock" data-cpc-video-panel><summary><span aria-hidden="true">▶</span> '+label+
    '</summary><div class="cpc-video-drawer">'+cards+'</div></details>';
}

const styles=`<style id="cpc-youtube-styles">
[data-cpc-video-panel]{display:none}
@media screen {
  .page-art:has(>.cpc-video-showcase){aspect-ratio:auto!important}
  .page-art:has(>.cpc-video-showcase)>.screen-scene{display:none}
  .cpc-video-showcase{display:grid;align-content:center;gap:clamp(14px,3vw,42px);min-height:min(38vw,70svh);padding:clamp(16px,4vw,56px);background:#000;color:#f7f6f2}
  .cpc-video-heading{font:300 clamp(30px,5vw,72px)/1 PerpetuaMattar,Georgia,serif;margin:0;text-transform:uppercase}
  .cpc-video-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:16px 24px}
  .cpc-video-player{position:relative;aspect-ratio:16/9;min-height:200px;background:#161615}
  .cpc-video-player :is(button,iframe){display:block;position:absolute;inset:0;width:100%;height:100%;border:0}
  .cpc-video-player button{background:transparent;color:inherit;cursor:pointer}
  .cpc-video-player button:hover{background:#fff1}
  .cpc-video-player button span{display:inline-grid;place-items:center;width:48px;height:48px;border:1px solid #fff8;border-radius:50%;font-size:18px}
  .cpc-video-card footer{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;margin-top:7px;font-size:14px}
  .cpc-video-card a{color:inherit;font-size:12px;text-underline-offset:.22em}
  .cpc-video-dock{display:block;position:absolute;right:clamp(5px,3vw,36px);bottom:clamp(5px,3vw,36px);z-index:8;color:#f7f6f2}
  .cpc-video-dock summary{display:block;width:max-content;max-width:100%;margin-left:auto;padding:10px 14px;background:#151514;color:inherit;border:1px solid #fff6;font:inherit;font-size:13px;cursor:pointer}
  .cpc-video-dock summary::-webkit-details-marker{display:none}
  .cpc-video-dock[open]{width:min(490px,calc(100% - 10px))}
  .cpc-video-dock[open] summary span{display:none}
  .cpc-video-dock[open] summary::before{content:'× '}
  .cpc-video-drawer{position:absolute;bottom:100%;right:0;width:100%;max-height:68svh;overflow:auto;overscroll-behavior:contain;padding:12px;background:#151514;border:1px solid #fff6}
  @media(max-width:540px){
    .cpc-video-showcase{padding:16px}
    .cpc-video-dock{right:5px;bottom:5px}
    .cpc-video-drawer{position:relative;bottom:auto;width:100%}
    .page-art:has(>.cpc-video-dock[open]){aspect-ratio:auto!important}
    .cpc-video-dock[open]{position:relative;inset:auto;width:100%}
  }
}
</style>`;

function mountPlayers(){
  const panels=[...document.querySelectorAll('[data-cpc-video-panel]')];
  let active;
  function stop(){
    if(!active)return;
    const {button,frame}=active;
    frame.remove();
    button.hidden=false;
    button.style.removeProperty('display');
    active=null;
  }
  const observer='IntersectionObserver' in window?new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.target===active?.page&&!entry.isIntersecting))stop();
  }):null;
  for(const panel of panels){
    const page=panel.closest('.export-page');
    observer?.observe(page);
    if(panel.tagName==='DETAILS')panel.addEventListener('toggle',()=>{
      const summary=panel.querySelector('summary');
      const buttons=panel.querySelectorAll('.cpc-video-play');
      const label=buttons.length===1?'Reproduzir vídeo':'Reproduzir vídeos';
      summary.lastChild.textContent=panel.open?' Fechar vídeo':' '+label;
      if(!panel.open&&active?.panel===panel)stop();
    });
    panel.addEventListener('click',event=>{
      const button=event.target.closest('.cpc-video-play');
      if(!button)return;
      stop();
      const frame=document.createElement('iframe');
      frame.title=button.getAttribute('aria-label');
      frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen=true;
      frame.referrerPolicy='strict-origin-when-cross-origin';
      const query=new URLSearchParams({id:button.dataset.id,start:button.dataset.start});
      frame.src=location.origin+'/cpc-youtube-player.html?'+query;
      button.hidden=true;
      button.style.display='none';
      button.after(frame);
      frame.focus();
      active={page,panel,button,frame};
    });
  }
}

export function addCpcYoutubePages(html,pages){
  if(!pages.size||html.includes('id="cpc-youtube-styles"'))return html;
  let added=false;
  const output=html.replace(/(<section class="export-page" id="([^"]+)"[\s\S]*?)(<\/div><\/section>)/g,
    (section,content,id,end)=>{
      const page=pages.get(id);
      if(!page)return section;
      added=true;
      return content+videoPanel(page)+end;
    });
  return added?output.replace('</head>',()=>styles+'</head>')
    .replace('</body>',()=>'<script>('+mountPlayers.toString()+')();</script></body>'):html;
}

export function addPublishedCpcYoutubePages(html){
  const match=/<section class="export-page" id="(cpc-v2-39)"[^>]*><div class="semantic"><h2>([^<]+)<\/h2><p>([^<]+)<\/p>/.exec(html);
  if(!match)return html;
  const [,id,title,body]=match;
  const entries=youtubeEntries(body);
  return entries.length?addCpcYoutubePages(html,new Map([[id,{title,showcase:true,entries}]])):html;
}
