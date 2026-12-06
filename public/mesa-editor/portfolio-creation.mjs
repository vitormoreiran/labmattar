import { assetURL, mesaPhotoKey, portfolioAssetKey, portfolioVideoURL } from './acervo-reference.mjs';
import { findModel } from './modelos-data.mjs';
import { createModelProject } from './modelos-projeto.mjs';
import { createClip, createPage, sequenceDocument, MAX_SEQUENCE_PAGES } from '../lab-sequence.mjs';

const textLimit = 360;

export function portfolioSources(project) {
  const photos = [], videos = [];
  for (const slide of project.slides) {
    const isCover=slide.type==='image'&&project.cover===slide.file;
    if ((!slide.included&&!isCover) || slide.missing || slide.sync_error) continue;
    const label = (slide.caption_official || slide.alt || slide.file).trim().slice(0,textLimit);
    if (slide.type === 'image') {
      const key = portfolioAssetKey(project,slide);
      photos.push({id:slide.id,key,label,cover:isCover});
    } else if (slide.type==='video'&&portfolioVideoURL(portfolioAssetKey(project,slide))) {
      videos.push({id:slide.id,label,key:portfolioAssetKey(project,slide)});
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
  const {project,name,format,photos=[],videos=[],useCopy=true,coverId,includeCaptions=format==='editorial'} = input;
  const copyMode=input.copyMode??(useCopy?'full':'none');
  if (!['presentation','editorial'].includes(format) || !name?.trim() || name.length > 120 ||
      !project?.title || project.title.length > 120 || !Array.isArray(project.body) ||
      !Array.isArray(photos) || !Array.isArray(videos) || !['summary','full','none'].includes(copyMode)) throw Error('Revise o nome, a obra e os materiais da criação.');
  const copy = copyMode==='none'?[]:readings([project.summary,...(copyMode==='full'?project.body:[])]);
  const videoLayouts = videos.map((video,index)=>{
    if(portfolioVideoURL(video.key)){
      return {name:index?'Vídeo '+(index+1):'Vídeo da obra',title:'Vídeo da obra',type:'video',video};
    }
    if (!/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(video.url)) throw Error('Um link de vídeo da ficha é inválido.');
    return {name:'Referência em vídeo '+(index+1),title:'Referência em vídeo',body:(video.label.slice(0,300)+'\n'+video.url).trim()};
  });
  const editorial = format==='editorial';
  const cover = coverId===null?null:coverId===undefined?photos.find(photo=>photo.cover)||photos[0]:photos.find(photo=>photo.id===coverId);
  if(coverId&&!cover)throw Error('Selecione a imagem de capa entre as imagens da criação.');
  const media = editorial ? photos : photos.filter(photo=>photo!==cover);
  const metadata = [project.category,project.year].filter(Boolean).join(' · ').slice(0,80);
  const layouts = [
    {name:'Capa',title:project.title,type:'cover',photo:editorial?undefined:cover,body:editorial?'':metadata},
    ...copy.map((body,index)=>({name:index?'Leitura '+(index+1):'A experiência',title:index?'':'A experiência',body})),
    ...media.map((photo,index)=>({name:'Imagem '+(index+1),photo,body:includeCaptions?photo.label:'',type:'image'})),
    ...videoLayouts,
    ...(editorial?[{name:'Ficha de realização',title:'Ficha de realização',type:'credits'}]:[]),
  ];
  if (layouts.length > MAX_SEQUENCE_PAGES) throw Error(`A seleção gera mais de ${MAX_SEQUENCE_PAGES} páginas. Escolha menos imagens ou vídeos.`);

  const {state,photoCatalog} = context;
  const catalog = {...photoCatalog};
  const model = findModel(editorial?'documento-editorial':'abertura');
  const {signature} = createModelProject(model,name,context);
  if(!editorial)signature.slots.tl.text='LABMATTAR';
  const pages = layouts.map(({name,title='',body='',type,photo,video})=>{
    const uri = photo && assetURL(photo.key);
    const photoKey = uri && mesaPhotoKey(uri);
    if (uri && !photoKey) throw Error('Uma imagem do Portfólio não está disponível para a composição.');
    if (photoKey) catalog[photoKey]=uri;
    const illustration = type==='image', opening = type==='cover', videoPage=type==='video', light = !photoKey && !opening && (!videoPage||editorial);
    const clips=video?[{
      ...createClip({kind:'video',provider:'mesa',id:video.key,name:'Vídeo · '+project.title,mimeType:'video/mp4'},'clip-'+crypto.randomUUID()),
      x:editorial?9:0,y:editorial?26:0,width:editorial?82:100,frameSeconds:1,
    }]:[];
    const fields = type==='credits' ? [
      {label:'Obra',value:project.title},
      {label:'Ano e categoria',value:metadata || 'A confirmar'},
      {label:'Autoria, equipe e créditos',value:''},
      {label:'Registros e autorizações',value:''},
    ] : undefined;
    return createPage({id:'page-'+crypto.randomUUID(),name,photoCatalog:catalog,maxEdge:1920,clips,state:{
      ...state,
      format:editorial?'a4':'horizontal',background:photoKey?'photo':'color',color:light?'neutral':'black',
      photo:photoKey||'64',photoEffect:'auto',photoContrast:illustration?(body?24:0):34,photoBlur:0,photoGlass:0,
      focusX:50,focusY:50,mContent:'off',mCaption:'',marker:'none',symbol:'none',guides:'nenhuma',
      margin:9,textWidth:editorial?100:74,textPositionY:opening?68:illustration?88:32,titleScale:opening?100:73,
      type:'perpetua',title:videoPage&&!editorial?'':title,titleFonts:[],body,bodyFields:fields,bodyMode:body||fields?'visivel':'oculto',
      inkColor:light?'black':'white',kicker:opening&&editorial?metadata:'',footerLeft:'',footerRight:'',signature,
    }});
  });
  return sequenceDocument(name,pages,null,signature);
}
