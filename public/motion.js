// Playback rules apply only to the generated Motion gallery, not other chapters.
function installGalleryPlayback(){
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  for(const video of document.querySelectorAll('.motion-card .motion-frame video[data-motion-gallery]')){
    const frame=video.parentElement;
    const label=video.getAttribute('aria-label')||'motion';
    let visible=!('IntersectionObserver' in window),wantsPlayback=!reduced.matches;
    const update=()=>frame.setAttribute('aria-label',(video.paused?'Reproduzir ':'Pausar ')+label);
    const sync=()=>{
      if(wantsPlayback&&visible&&!document.hidden){
        if(video.paused)video.play().catch(update);
      }else if(!video.paused)video.pause();
      update();
    };
    const toggle=()=>{
      wantsPlayback=video.paused;
      if(wantsPlayback){video.play().catch(update);}else video.pause();
      update();
    };
    frame.setAttribute('role','button');
    frame.tabIndex=0;
    frame.classList.add('motion-click-player');
    video.setAttribute('aria-hidden','true');
    frame.addEventListener('click',toggle);
    frame.addEventListener('keydown',event=>{
      if((event.key==='Enter'||event.key===' ')&&!event.repeat){event.preventDefault();toggle();}
    });
    video.addEventListener('play',update);
    video.addEventListener('pause',update);
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting&&entry.intersectionRatio>=.15;sync();},{threshold:[0,.15]});
      observer.observe(frame);
    }
    document.addEventListener('visibilitychange',sync);
    reduced.addEventListener('change',event=>{if(event.matches){wantsPlayback=false;sync();}});
    sync();
  }
}
import('./lab-motion-ink.mjs').then(({installMotionInk})=>{
  installMotionInk();
  installGalleryPlayback();
}).catch(error=>console.error('Motion indisponivel:',error));
