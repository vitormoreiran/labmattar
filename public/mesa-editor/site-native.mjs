import { i as loadReact } from '/assets/framework-CXnKph_e.js';
import { getLanguage, setLanguage } from '/assets/i18n.js';
import { assetURL } from './acervo-reference.mjs';
import { siteVersionEndpoint } from './site-version.mjs';

const React=loadReact();
const embedded=window.parent!==window&&new URLSearchParams(location.search).get('mesa')==='1';
const inviteInitial={kicker:'APRESENTAÇÕES · LAB MATTAR',title:'BEM-VINDO',subtitle:'À SUA APRESENTAÇÃO',intro:'Insira o código enviado junto ao seu convite para acessar o material preparado para você.',label:'CÓDIGO DE ACESSO',placeholder:'Digite seu código',button:'ACESSAR',feedback:'O código identifica a apresentação destinada ao seu acesso.'};
const inviteTargets={kicker:'.client-access-kicker',title:'#client-access-title span',subtitle:'#client-access-title em',intro:'.client-access-intro',label:'.client-access-form label',feedback:'#presentation-access-feedback'};
const gastroTargets={title:'.opening-block h1,.editorial-block h2',summary:'.opening-block > p,.editorial-copy > p:first-child',body:'.editorial-copy > p:not(:first-child)',ctaLabel:'.portfolio-cta'};

function useCopy(kind) {
  const [draft,setDraft]=React.useState(null);
  const [language,selectLanguage]=React.useState(getLanguage);
  React.useEffect(()=>{
    let active=true;
    const report=(type,data)=>window.parent.postMessage({type,kind,...data},location.origin);
    function languageChanged(event) {
      const language=event.detail?.language||getLanguage();
      selectLanguage(language);
      if(embedded)report('mesa:site-language',{language});
    }
    function receive(event) {
      if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='mesa:site-draft'||event.data.kind!==kind)return;
      const {state,language,scene,seek}=event.data;
      selectLanguage(language);
      setDraft(state);
      if(getLanguage()!==language)setLanguage(language);
      if(seek&&scene)requestAnimationFrame(()=>document.getElementById(scene)?.scrollIntoView({block:'center',behavior:'instant'}));
    }
    const targets=kind==='gastro'?gastroTargets:inviteTargets;
    function click(event) {
      const match=Object.entries(targets).find(([,selector])=>event.target.closest(selector));
      if(!match)return;
      const [field,selector]=match, target=event.target.closest(selector);
      event.preventDefault();
      event.stopPropagation();
      const scene=target.closest('.story-panel')?.id;
      report('mesa:site-edit',{scene,field});
    }
    if(!embedded)fetch(siteVersionEndpoint('/mesa-api/'+kind),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(result=>{
      if(active&&result)setDraft(result.state);
    }).catch(()=>{});
    window.addEventListener('mattar:language-changed',languageChanged);
    if(embedded){
      document.documentElement.dataset.siteEditing='';
      const selector=Object.values(targets).join(',');
      const style=document.createElement('style');
      style.textContent=`:is(${selector}){cursor:text;outline-offset:4px}:is(${selector}):hover{outline:1px dashed #fffa}`;
      document.head.append(style);
      window.addEventListener('message',receive);
      document.addEventListener('click',click,true);
      report('mesa:site-ready',{});
    }
    return ()=>{
      active=false;
      window.removeEventListener('mattar:language-changed',languageChanged);
      window.removeEventListener('message',receive);
      document.removeEventListener('click',click,true);
    };
  },[kind]);
  return React.useMemo(()=>draft?.[language], [draft,language]);
}

export function useGastro() {
  const copy=useCopy('gastro');
  return React.useMemo(()=>copy ? {pages:Object.fromEntries(Object.entries(copy).map(([key,value])=>['cap1-'+key,value]))} : null,[copy]);
}

export function useInvitation() {return useCopy('invitation-copy')||inviteInitial;}

export async function redeemInvitation(code) {
  const response=await fetch('/mesa-api/invitations/open',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:code.trim()})});
  const result=await response.json();
  if(!response.ok || !/^\/convite\/[0-9a-f-]{36}$/.test(result.href||''))throw Error(result.error||'Confira o código do convite.');
  location.assign(result.href);
}

function media(project,slide) {
  if(!slide)return '';
  if(slide.type==='youtube')return 'https://i.ytimg.com/vi/'+slide.youtube_id+'/hqdefault.jpg';
  try {return assetURL(slide.asset_key || project.folder+'/'+(slide.display_file||slide.file));}
  catch {return '';}
}

function contentOf(state) {
  const projects={}, previewProjects=[], previewCategories=[];
  const definitions=new Map((state.site_categories||[]).map(category=>[category.name,category]));
  const categories=[...new Set([...(state.project_categories||[]),...state.projects.map(project=>project.category)])];
  for(const category of categories){
    const group=state.projects.filter(project=>project.category===category&&project.active!==false);
    if(!group.length)continue;
    const start=previewProjects.length;
    for(const project of group){
      const gallery=project.slides.filter(slide=>slide.included&&!slide.missing&&!slide.sync_error).map(slide=>({url:media(project,slide),alt:slide.alt,caption:slide.caption_official})).filter(slide=>slide.url);
      const cover=media(project,project.slides.find(slide=>slide.file===project.cover))||gallery[0]?.url||'/assets/casa-das-palmeiras.jpg';
      const coverSequence=project.cover_mode==='sequence'?(project.cover_sequence||[]).map(file=>media(project,project.slides.find(slide=>slide.file===file))).filter(Boolean):[];
      projects[project.id]={title:project.title,year:project.year,summary:project.summary,body:project.body,cover,coverSequence,coverInterval:project.cover_interval,gallery};
      previewProjects.push({slug:project.id,category:project.site_kicker??category,title:project.title,description:project.summary,cover,images:gallery.map(slide=>slide.url)});
    }
    const original=definitions.get(category);
    const id=original?.id||category.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'categoria-'+start;
    previewCategories.push({id,name:category,description:original?.description||'',cover:original?.cover||previewProjects[start].cover,start,end:previewProjects.length});
  }
  if(!previewProjects.length){
    const cover='/assets/casa-das-palmeiras.jpg';
    previewProjects.push({slug:'portfolio-vazio',category:'PORTFÓLIO',title:'Em atualização',description:'',cover,images:[]});
    previewCategories.push({id:'portfolio',name:'PORTFÓLIO',description:'',cover,start:0,end:1});
  }
  return {projects,previewProjects,previewCategories};
}

let portfolioSelection;

export function restorePortfolioSelection(restore) {
  if(portfolioSelection&&document.getElementById(portfolioSelection)) {
    history.replaceState(history.state,'',location.pathname+location.search+'#'+encodeURIComponent(portfolioSelection));
    portfolioSelection=null;
  }
  if(location.hash)restore();
}

export function bindPortfolio(update) {
  let active=true;
  function apply(state,slug) {
    if(!active||!state?.projects)return;
    portfolioSelection=slug;
    update(contentOf(state));
  }
  const slug=location.hash.slice(1);
  function receive(event){
    if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='mesa:portfolio-scene')apply(event.data.state,event.data.id);
  }
  if(embedded){
    window.addEventListener('message',receive);
    window.parent.postMessage({type:'mesa:portfolio-scene-ready'},location.origin);
  }else fetch(siteVersionEndpoint('/mesa-api/portfolio/state'),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>apply(data?.state,slug)).catch(()=>{});
  return ()=>{active=false;window.removeEventListener('message',receive);};
}
