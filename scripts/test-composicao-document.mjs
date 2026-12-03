import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  DOCUMENT_KIND,SCHEMA_VERSION,OFFICIAL_M_MASK,
  createProductionDocument,readProductionDocument,verifyRoundTrip,dimensionsFor
} from "../public/composicao-document.mjs";
import {paperSizePoints} from "../public/lab-geometry.mjs";

const photoCatalog={
  "64":"/ambiente-editorial/media/BOXDOSENTIR-64.jpg",
  "179":"/ambiente-editorial/media/BOXDOSENTIR-179.jpg",
  "151":"/ambiente-editorial/media/BOXDOSENTIR-151.jpg"
};
const state={
  format:"horizontal",color:"neutral",inkColor:"auto",photoContrast:20,photoEffect:"auto",photoBlur:50,photoGlass:50,autoInkVersion:1,margin:7,guides:"margens",
  marker:"both",textWidth:61,titleScale:100,type:"alternada",
  background:"photo",mContent:"photo",mPresentation:"elemento",photo:"64",markerFocus:"blur",
  mScale:60,mPositionY:50,mExpandedPositionY:50,textPositionY:50,mCaption:"",titleFonts:[],focusX:45,focusY:55,symbol:"M.svg",
  title:"CADA CORPO\nABRE UM MUNDO",body:"Uma experiência de encontro.",
  bodyMode:"visivel",kicker:"LABMATTAR / 2026",
  footerLeft:"GASTROPERFORMANCE & FOOD DESIGN",
  footerRight:"LABMATTAR / IDENTIDADE VISUAL",
  signature:{preset:"editorial",scale:100,slots:{
    tl:{kind:"text",text:"LABMATTAR / 2026",symbol:"M.svg"},
    tr:{kind:"symbol-label",text:"SUMÁRIO",symbol:"vaso_03.svg"},
    bl:{kind:"text",text:"GASTROPERFORMANCE & FOOD DESIGN",symbol:"M.svg"},
    br:{kind:"text",text:"LABMATTAR / IDENTIDADE VISUAL",symbol:"M.svg"}
  }}
};
const generate=(overrides={},maxEdge=3840)=>createProductionDocument({
  state:{...state,...overrides},photoCatalog,maxEdge
});
test("o projeto preserva a composição e os três tratamentos de texto",()=>{
  const doc=generate();
  assert.equal(doc.kind,DOCUMENT_KIND);
  assert.equal(doc.schemaVersion,SCHEMA_VERSION);
  assert.equal(doc.pages.length,1);
  assert.equal(doc.pages[0].text.title.role,"title");
  assert.equal(doc.pages[0].text.body.role,"body");
  assert.equal(doc.pages[0].text.detail.role,"detail");
  assert.deepEqual(readProductionDocument(doc,photoCatalog),state);
  assert.deepEqual(verifyRoundTrip(JSON.parse(JSON.stringify(doc)),photoCatalog),state);
  assert.equal(doc.pages[0].m.maskAssetId,"identity:m-mask");
  assert.ok(doc.assets.some(asset=>asset.uri===OFFICIAL_M_MASK));
  assert.ok(doc.assets.some(asset=>asset.uri==="/identidade/vaso_03.svg"));
  assert.equal(doc.motion.engine,"matriz-vetorial");
  assert.equal(doc.motion.projectRef,null);
  assert.equal(doc.output.masterVerified,false);
  assert.equal(doc.pages[0].m.markerFocus,"blur");
});
test("2K e 4K independem da janela e respeitam as proporções",()=>{
  const profiles={
    horizontal:[[1920,1080],[3840,2160]],
    vertical:[[1080,1920],[2160,3840]],
    quadrado:[[1920,1920],[3840,3840]],
    editorial:[[1920,1358],[3840,2715]],
    a4:[[1358,1920],[2715,3840]]
  };
  for(const [format,sizes] of Object.entries(profiles)){
    for(const [index,edge] of [1920,3840].entries()){
      const doc=generate({format},edge);
      assert.deepEqual([doc.output.width,doc.output.height],sizes[index]);
      assert.deepEqual(dimensionsFor(format,edge),{
        width:sizes[index][0],height:sizes[index][1]
      });
      assert.deepEqual(readProductionDocument(doc,photoCatalog),{...state,format});
    }
  }
});
test("A4 usa a medida física da folha e as outras superfícies preservam a escala de impressão",()=>{
  const a4=paperSizePoints({format:"a4",width:840,height:1188});
  assert.deepEqual(a4.map(value=>Number((value*25.4/72).toFixed(6))),[210,297]);
  assert.deepEqual(paperSizePoints({format:"editorial",width:1000,height:707}),[750,530.25]);
});
test("campos A4 e numeração automática sobrevivem ao ciclo de gravação",()=>{
  const bodyFields=[{label:"Destinatário",value:"Instituição X"}];
  const signature={...state.signature,folio:true};
  const doc=generate({format:"a4",bodyFields,signature});
  const restored=verifyRoundTrip(JSON.parse(JSON.stringify(doc)),photoCatalog);
  assert.deepEqual(restored.bodyFields,bodyFields);
  assert.deepEqual(restored.signature,signature);
  assert.throws(()=>generate({bodyFields:[{label:"Data",value:"duas\nlinhas"}]}),/Documento incompatível/);
});
test("subtítulo opcional preserva a régua e os documentos anteriores",()=>{
  const doc=generate({format:"a4",subtitle:"Escopo e entregas"});
  assert.deepEqual(doc.identity.textRoles,["title","subtitle","body","detail"]);
  assert.deepEqual(doc.pages[0].text.subtitle,{role:"subtitle",value:"Escopo e entregas"});
  assert.equal(verifyRoundTrip(JSON.parse(JSON.stringify(doc)),photoCatalog).subtitle,"Escopo e entregas");
  assert.deepEqual(generate({subtitle:" "}),generate());
  doc.pages[0].text.subtitle.role="body";
  assert.throws(()=>verifyRoundTrip(doc,photoCatalog),/Subtítulo/);
});
test("não reinterpreta ou sobrescreve documentos manipulados",()=>{
  const doc=generate();
  for(const mutate of [
    d=>{d.schemaVersion=2},
    d=>{d.pages[0].m.maskAssetId="custom:m"},
    d=>{d.assets[0].uri="https://outra-origem.invalid/m.svg"},
    d=>{d.motion.projectRef="roteiro-experimental"},
    d=>{d.pages[0].text.title.role="subtitle"},
    d=>{d.pages[0].surface.marginPercent=1},
    d=>{d.pages[0].media.photoKey="arquivo-exterior"},
    d=>{d.output.width=42},
    d=>{d.inventado="outro-editor"}
  ]){
    const copy=JSON.parse(JSON.stringify(doc));
    mutate(copy);
    assert.throws(()=>verifyRoundTrip(copy,photoCatalog),/Documento incompatível/);
  }
});
test("trata ausência de originais como pendência, não como um master declarado",()=>{
  const doc=generate({mContent:"photo",photo:"179",background:"color"});
  assert.equal(doc.assets.find(x=>x.id==="photo:179").masterVerified,false);
  assert.equal(doc.output.masterVerified,false);
  assert.equal(doc.pages[0].media.photoAssetId,"photo:179");
});
console.log("LABMATTAR COMPOSITION DOCUMENT V1 OK");

test("o contrato consulta a fonte real de IDs da Matriz sem copiar o motor",()=>{
  const doc=generate();
  const file=doc.motion.catalogPath;
  assert.equal(file,"tools/matriz-vetorial/src/library.json");
  const catalog=JSON.parse(readFileSync(file,"utf8"));
  const ids=new Set(catalog.assets.map(asset=>asset.id));
  for(const expected of ["M","P1","P8","P9"]){
    assert.ok(ids.has(expected),"ID ausente do catálogo da Matriz: "+expected);
  }
  assert.equal(doc.motion.status,"não-vinculado");
  assert.equal(doc.pages[0].m.maskAssetId,"identity:m-mask");
  assert.notEqual(doc.pages[0].m.maskAssetId,"M");
});

test("foco dos marcadores preserva a inversão da fotografia na montagem",()=>{
  const doc=generate({markerFocus:"sharp"});
  assert.equal(doc.pages[0].m.markerFocus,"sharp");
  assert.deepEqual(verifyRoundTrip(doc,photoCatalog),{...state,markerFocus:"sharp"});
  const legacy=generate();
  delete legacy.pages[0].m.markerFocus;
  assert.equal(verifyRoundTrip(legacy,photoCatalog).markerFocus,"blur");
});

test("fundo e texto independentes usam apenas as oito opções do manual",()=>{
  const manual=JSON.parse(readFileSync("design/identity-system.json","utf8"));
  const lab=readFileSync("public/composicao-lab.js","utf8");
  const colors={neutral:manual.colors.base.paper,black:manual.colors.base.ink,
    white:"#FFFFFF",...manual.colors.palette};
  for(const [key,hex] of Object.entries(colors)){
    assert.ok(lab.includes(key+':"'+hex+'"'),"A cor "+key+" deve vir do manifesto oficial");
    const colored=generate({background:"color",color:key,inkColor:key});
    assert.equal(colored.pages[0].surface.color,key);
    assert.equal(colored.pages[0].text.inkColor,key);
    assert.equal(verifyRoundTrip(colored,photoCatalog).inkColor,key);
  }
  const independent=generate({background:"color",color:"black",inkColor:"white"});
  assert.equal(independent.pages[0].surface.color,"black");
  assert.equal(independent.pages[0].text.inkColor,"white");
  assert.throws(()=>generate({inkColor:"lilac"}),/cor do texto/);
  assert.throws(()=>generate({color:"lilac"}),/cor/);
});
test("projetos v1 sem a cor do texto preservam o contraste automático",()=>{
  const previous=generate();
  delete previous.pages[0].text.inkColor;
  const restored=verifyRoundTrip(previous,photoCatalog);
  assert.equal(restored.inkColor,"auto");
  assert.equal(restored.color,"neutral");
  const withInk=generate({inkColor:"blue"});
  const rogue=JSON.parse(JSON.stringify(withInk));
  rogue.pages[0].text.inkColor="custom";
  assert.throws(()=>verifyRoundTrip(rogue,photoCatalog),/cor do texto/);
});

test('o material do M é independente do fundo e sobrevive ao JSON',()=>{
  for(const background of ['photo','color'])for(const mContent of ['solid','photo','off']){
    const doc=generate({background,mContent});
    const restored=verifyRoundTrip(JSON.parse(JSON.stringify(doc)),photoCatalog);
    assert.equal(restored.background,background);assert.equal(restored.mContent,mContent);
  }
});

test('posições verticais de texto e M são independentes e sobrevivem ao JSON',()=>{
  for(const format of ['horizontal','vertical','quadrado','editorial']){
    const doc=generate({format,textPositionY:20,mPositionY:75,mExpandedPositionY:35});
    const before=JSON.stringify(doc),restored=verifyRoundTrip(JSON.parse(before),photoCatalog);
    assert.equal(restored.textPositionY,20);assert.equal(restored.mPositionY,75);assert.equal(restored.mExpandedPositionY,35);
    assert.equal(doc.pages[0].reading.positionYPercent,20);assert.equal(JSON.stringify(doc),before);
  }
  for(const key of ['textPositionY','mPositionY','mExpandedPositionY'])for(const value of [-1,101,NaN,Infinity])assert.throws(()=>generate({[key]:value}),/posição vertical/);
});
test('documentos anteriores conservam o centro do texto e do M expandido',()=>{
  const doc=generate({mPresentation:'completo',mPositionY:15});
  delete doc.pages[0].reading.positionYPercent;delete doc.pages[0].m.expandedPositionYPercent;
  const before=JSON.stringify(doc),restored=verifyRoundTrip(doc,photoCatalog);
  assert.equal(restored.textPositionY,50);assert.equal(restored.mExpandedPositionY,50);assert.equal(restored.mPositionY,15);
  assert.equal(JSON.stringify(doc),before);
});
