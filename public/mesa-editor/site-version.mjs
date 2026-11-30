const query=new URLSearchParams(location.search);
const version=new URLSearchParams();
if(query.get('mesa-versao')==='aprovada')version.set('mesa-versao','aprovada');
if(query.has('mesa-solicitacao'))version.set('mesa-solicitacao',query.get('mesa-solicitacao'));

export function siteVersionEndpoint(path){
  return version.size?path+'?'+version:path;
}

if(version.size){
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a[href]');
    if(!link)return;
    const destination=new URL(link.href,location.href);
    if(destination.origin!==location.origin||!/^\/capitulo-[1-5]\/?$/.test(destination.pathname))return;
    for(const [key,value] of version)destination.searchParams.set(key,value);
    link.href=destination.href;
  },true);
}
