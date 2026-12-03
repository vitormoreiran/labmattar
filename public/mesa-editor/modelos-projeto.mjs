import { createPage, sequenceDocument } from '../lab-sequence.mjs';

function signatureFor(label, footer) {
  return {
    preset:'custom',
    scale:100,
    slots:{
      tl:{kind:'text',symbol:'M.svg',text:label},
      tr:{kind:footer?'symbol':'none',symbol:'M.svg',text:''},
      bl:{kind:footer?'text':'none',symbol:'M.svg',text:footer||''},
      br:{kind:'none',symbol:'M.svg',text:''},
    },
    ...(footer?{folio:true}:{}),
  };
}

export function createModelProject(model, name, {state,photoCatalog}, {blank=false}={}) {
  const signature=signatureFor(blank?'LABMATTAR':model.signatureLabel,blank?'':model.footer);
  const base={
    ...state,format:model.format,background:'color',photo:'64',photoEffect:'auto',photoContrast:blank?20:40,
    photoBlur:0,photoGlass:0,focusX:50,focusY:50,mContent:'off',mCaption:'',
    marker:'none',symbol:'none',guides:'nenhuma',signature,kicker:'',footerLeft:'',footerRight:'',
  };
  const pages=model.pages.map(page=>{
    const layout=blank?{margin:9,width:100,position:50,scale:84}:{...model.layout,...page.layout};
    const body=blank?'':page.body || '';
    const bodyFields=blank?undefined:page.fields;
    const image=blank?undefined:page.image;
    return createPage({
      id:'page-'+crypto.randomUUID(),name:page.name,photoCatalog,maxEdge:1920,
      state:{
        ...base,color:blank?'black':page.color||'neutral',inkColor:blank?'white':page.ink||'black',
        ...(image&&{background:'photo',photo:image.id,photoContrast:image.contrast,focusY:image.focusY}),
        margin:layout.margin,textWidth:layout.width,textPositionY:layout.position,titleScale:layout.scale,
        type:blank?'perpetua':page.titleFonts?'alternada':'perpetua',titleFonts:blank?[]:page.titleFonts||[],
        title:blank?name:page.title,subtitle:'',body,bodyFields,bodyMode:body||bodyFields?.length?'visivel':'oculto',
      },
    });
  });
  return sequenceDocument(name,pages,null,signature);
}
