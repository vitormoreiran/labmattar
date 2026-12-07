function attachPresentationLink(){
  if(!/^\/capitulo-2\/?$/.test(location.pathname))return;
  const description=document.querySelector('#cpc.chapter2-project .chapter2-project-text-scroll > .chapter2-description');
  if(!description||document.getElementById('cpc-official-presentation'))return;
  const link=document.createElement('a');
  link.id='cpc-official-presentation';
  link.href='/capitulo-4/como-penso-como/';
  link.textContent='Ver apresentação completa';
  link.style.cssText='display:inline-block;margin:.4em 0 1em;color:inherit;text-decoration:underline;text-underline-offset:.22em';
  description.after(link);
}

function observePortfolio(){
  attachPresentationLink();
  new MutationObserver(attachPresentationLink).observe(document.body,{childList:true,subtree:true});
}

if(document.readyState==='complete')observePortfolio();
else addEventListener('load',observePortfolio,{once:true});
