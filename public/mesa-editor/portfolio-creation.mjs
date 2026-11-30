import { assetURL, mesaPhotoKey, portfolioAssetKey } from './acervo-reference.mjs';
import { findModel } from './modelos-data.mjs';
import { createModelProject } from './modelos-projeto.mjs';
import { createPage, sequenceDocument } from '../lab-sequence.mjs';

const pageLimit = 100;
const textLimit = 360;

export function portfolioSources(project) {
  const photos = [], videos = [];
  for (const slide of project.slides) {
    if (!slide.included || slide.missing || slide.sync_error) continue;
    const label = (slide.caption_official || slide.alt || slide.file).trim().slice(0,textLimit);
    if (slide.type === 'image') {
      const key = portfolioAssetKey(project,slide);
      photos.push({id:slide.id,key,label,cover:project.cover===slide.file});
    } else if (slide.type === 'youtube' && /^[\w-]{11}$/.test(slide.youtube_id)) {
      videos.push({id:slide.id,label,url:'https://www.youtube.com/watch?v='+slide.youtube_id});
    }
  }
  return {photos,videos};
}

function readings(paragraphs) {
  const chunks = [];
  for (let paragraph of paragraphs) {
    paragraph = paragraph.trim();
    while (paragraph.length > textLimit) {
      let split = paragraph.lastIndexOf(' ',textLimit);
      if (split < 1) split = textLimit;
      if (/[\uD800-\uDBFF]/.test(paragraph[split-1]) && /[\uDC00-\uDFFF]/.test(paragraph[split])) split--;
      chunks.push(paragraph.slice(0,split));
      paragraph = paragraph.slice(split).trimStart();
    }
    if (paragraph) chunks.push(paragraph);
  }
  const pages = [];
  for (const chunk of chunks) {
    const prior = pages.at(-1);
    if (prior && prior.length+2+chunk.length <= textLimit) pages[pages.length-1] += '\n\n'+chunk;
    else pages.push(chunk);
  }
  return pages;
}

export function createPortfolioDraft(input, context) {
  const {project,name,format,photos=[],videos=[],useCopy=true} = input;
  if (!['presentation','editorial'].includes(format) || !name?.trim() || name.length > 120 ||
      !project?.title || project.title.length > 120 || !Array.isArray(project.body) ||
      !Array.isArray(photos) || !Array.isArray(videos)) throw Error('Revise o nome, a obra e os materiais da criação.');
  const copy = useCopy ? readings([project.summary,...project.body]) : [];
  const notes = videos.map(video=>{
    if (!/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(video.url)) throw Error('Um link de vídeo da ficha é inválido.');
    return (video.label.slice(0,300)+'\n'+video.url).trim();
  });
  const editorial = format==='editorial';
  const cover = photos.find(photo=>photo.cover) || photos[0];
  const media = editorial ? photos : photos.filter(photo=>photo!==cover);
  const layouts = [
    {name:'Capa',title:project.title,type:'cover',photo:editorial?undefined:cover},
    ...copy.map((body,index)=>({name:index?'Leitura '+(index+1):'Sobre a obra',title:index?'Sobre a obra / '+(index+1):'Sobre a obra',body})),
    ...media.map((photo,index)=>({name:'Imagem '+(index+1),photo,body:photo.label,type:'image'})),
    ...notes.map((body,index)=>({name:'Referência em vídeo '+(index+1),title:'Referência em vídeo',body})),
    ...(editorial?[{name:'Ficha de realização',title:'Ficha de realização',type:'credits'}]:[]),
  ];
  if (layouts.length > pageLimit) throw Error('A seleção gera mais de 100 páginas. Escolha menos imagens ou vídeos.');

  const {state,photoCatalog} = context;
  const catalog = {...photoCatalog};
  const model = findModel(editorial?'documento-editorial':'abertura');
  const {signature} = createModelProject(model,name,context);
  const metadata = [project.category,project.year].filter(Boolean).join(' · ').slice(0,80);
  const pages = layouts.map(({name,title='',body='',type,photo})=>{
    const uri = photo && assetURL(photo.key);
    const photoKey = uri && mesaPhotoKey(uri);
    if (uri && !photoKey) throw Error('Uma imagem do Portfólio não está disponível para a composição.');
    if (photoKey) catalog[photoKey]=uri;
    const illustration = type==='image', opening = type==='cover', light = !photoKey && !opening;
    const fields = type==='credits' ? [
      {label:'Obra',value:project.title},
      {label:'Ano e categoria',value:metadata || 'A confirmar'},
      {label:'Autoria, equipe e créditos',value:''},
      {label:'Registros e autorizações',value:''},
    ] : undefined;
    return createPage({id:'page-'+crypto.randomUUID(),name,photoCatalog:catalog,maxEdge:1920,state:{
      ...state,
      format:editorial?'a4':'horizontal',background:photoKey?'photo':'color',color:light?'neutral':'black',
      photo:photoKey||'64',photoEffect:'auto',photoContrast:illustration?25:52,photoBlur:0,photoGlass:0,
      focusX:50,focusY:50,mContent:'off',mCaption:'',marker:'none',symbol:'none',guides:'nenhuma',
      margin:9,textWidth:editorial?100:85,textPositionY:opening?42:illustration?90:14,titleScale:opening?93:73,
      type:'perpetua',title,titleFonts:[],body,bodyFields:fields,bodyMode:body||fields?'visivel':'oculto',
      inkColor:light?'black':'white',kicker:opening?metadata:'',footerLeft:'',footerRight:'',signature,
    }});
  });
  return sequenceDocument(name,pages,null,signature);
}
