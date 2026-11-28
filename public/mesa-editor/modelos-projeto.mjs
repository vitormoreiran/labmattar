import { createPage, sequenceDocument } from '../lab-sequence.mjs';

function signatureFor(label, showSymbol) {
  return {
    preset:'custom',
    scale:100,
    slots:{
      tl:{kind:'text',symbol:'M.svg',text:label},
      tr:{kind:showSymbol?'symbol':'none',symbol:'M.svg',text:''},
      bl:{kind:'none',symbol:'M.svg',text:''},
      br:{kind:'none',symbol:'M.svg',text:''},
    },
  };
}

export function createModelProject(model, name, {state,photoCatalog}, {blank=false}={}) {
  const signature=signatureFor(blank?'LABMATTAR':model.signatureLabel,!blank&&model.group==='Documentos');
  const base={
    ...state,format:model.format,background:'color',photo:'64',photoEffect:'auto',photoContrast:blank?20:40,
    photoBlur:0,photoGlass:0,focusX:50,focusY:50,mContent:'off',mCaption:'',
    marker:'none',symbol:'none',guides:'nenhuma',signature,kicker:'',footerLeft:'',footerRight:'',
  };
  const pages=model.pages.map(page=>{
    const layout=blank?{margin:9,width:100,position:50,scale:84}:{...model.layout,...page.layout};
    const body=blank?'':page.body || '';
    return createPage({
      id:'page-'+crypto.randomUUID(),name:page.name,photoCatalog,maxEdge:1920,
      state:{
        ...base,color:blank?'black':page.color||'neutral',inkColor:blank?'white':page.ink||'black',
        margin:layout.margin,textWidth:layout.width,textPositionY:layout.position,titleScale:layout.scale,
        type:blank?'perpetua':page.titleFonts?'alternada':'perpetua',titleFonts:blank?[]:page.titleFonts||[],
        title:blank?name:page.title,body,bodyMode:body?'visivel':'oculto',
      },
    });
  });
  return sequenceDocument(name,pages,null,signature);
}
