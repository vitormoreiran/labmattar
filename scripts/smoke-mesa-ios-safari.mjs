import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {setTimeout} from 'node:timers/promises';
import {promisify} from 'node:util';

const preview='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const wd='http://127.0.0.1:4444';

async function request(path,method='GET',body){
  const response=await fetch(wd+path,{method,signal:AbortSignal.timeout(60000),
    ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const value=(await response.json()).value;
  if(!response.ok)throw Error(path+': '+(value?.message||response.status));
  return value;
}

async function until(check,message,timeout=30000){
  const limit=Date.now()+timeout;
  do{
    const value=await check();
    if(value)return value;
    await setTimeout(200);
  }while(Date.now()<limit);
  throw Error(message);
}

const {sessionId,capabilities}=await request('/session','POST',{capabilities:{alwaysMatch:{
  browserName:'Safari',platformName:'iOS','safari:useSimulator':true,'safari:deviceUDID':process.env.MESA_IOS_UDID,
}}});
assert.match(capabilities.platformName,/^ios$/i);
console.log('Safari do simulador: '+JSON.stringify({platformName:capabilities.platformName,browserVersion:capabilities.browserVersion,device:capabilities['safari:deviceName']}));
const send=(path,method,body)=>request('/session/'+sessionId+path,method,body);
const js=(script,args=[])=>send('/execute/sync','POST',{script,args});
const element=selector=>send('/element','POST',{using:'css selector',value:selector});
const intoDesk=async()=>send('/frame','POST',{id:await element('iframe[title="Laboratório de Composição"]')});
const top=()=>send('/frame','POST',{id:null});
const position=(point,duration)=>({type:'pointerMove',origin:'viewport',duration,...point});
const press={type:'pointerDown',button:0}, release={type:'pointerUp',button:0};
const pause=duration=>({type:'pause',duration});
const touch=actions=>send('/actions','POST',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'touch'},actions}]});
const nativeTouch=Boolean(process.env.MESA_IDB_TOUCH);
const run=promisify(execFile);
const deviceInput=(action,...args)=>run('idb',['ui',action,...args.map(String),'--udid',process.env.MESA_IOS_UDID],{timeout:20000});
let offset={x:0,y:0};

async function calibrateDeviceTouch(){
  await top();
  await js(`
    window.mesaCalibration=null;
    const watch=(win,x,y)=>{
      win.document.addEventListener('pointerdown',event=>{
        if(event.isTrusted&&event.pointerType==='touch')window.mesaCalibration={x:x+event.clientX,y:y+event.clientY};
      },{once:true,capture:true});
      for(const frame of win.document.querySelectorAll('iframe')){
        if(!frame.contentDocument)continue;
        const box=frame.getBoundingClientRect();
        watch(frame.contentWindow,x+box.left,y+box.top);
      }
    };
    watch(window,0,0);
  `);
  const probe={x:205,y:320};
  await deviceInput('tap',probe.x,probe.y);
  const hit=await until(()=>js('return window.mesaCalibration'),'O gesto nativo não chegou à página do Safari.',5000);
  offset={x:Math.round(probe.x-hit.x),y:Math.round(probe.y-hit.y)};
  console.log('Origem do Safari na tela do simulador:',offset);
  await intoDesk();
}

async function activateControl(selector){
  if(!nativeTouch){
    await js('document.querySelector(arguments[0]).click()',[selector]);
    return;
  }
  await top();
  const point=await js(`
    const frame=document.querySelector('iframe[title="Laboratório de Composição"]');
    const box=frame.getBoundingClientRect();
    const target=frame.contentDocument.querySelector(arguments[0]).getBoundingClientRect();
    return {x:Math.round(box.left+target.left+target.width/2),y:Math.round(box.top+target.top+target.height/2)};
  `,[selector]);
  await deviceInput('tap',point.x+offset.x,point.y+offset.y);
  await intoDesk();
}

try{
  await send('/url','POST',{url:preview+'/mesa-unificada#montar/referencia/aleteia'});
  await until(()=>js("return !!document.querySelector('iframe[title=\"Laboratório de Composição\"]')?.contentDocument?.querySelector('#montar-stage-outline[aria-expanded=\"false\"]')"),
    'A lista de páginas da Aleteia não ficou disponível no iPhone.');
  const device=await js('return {ua:navigator.userAgent,width:innerWidth,touch:navigator.maxTouchPoints}');
  assert.match(device.ua,/iPhone/);
  assert.ok(device.width<500&&device.touch>0,JSON.stringify(device));
  await intoDesk();
  await until(()=>js("return document.querySelector('#projectTitle')?.textContent.toLowerCase()==='aleteia' && document.querySelectorAll('#gallery [data-page]').length>=32"),
    'A apresentação da Aleteia não terminou de abrir.');
  if(nativeTouch)await calibrateDeviceTouch();
  await activateControl('#montar-stage-outline');
  await until(()=>js("return document.body.hasAttribute('data-montar-outline-open')"),'O painel Páginas não abriu no Safari.');
  await js("document.querySelector('[data-outline-view=\"list\"]').click()");

  const pair=await js(`
    const groups=[...document.querySelectorAll('#gallery [data-outline-section]')];
    const cards=groups.map(group=>[...group.querySelectorAll('[data-page][data-sortable]')]).find(items=>items.length>=2);
    if(!cards)return null;
    cards[0].scrollIntoView({block:'center'});
    return cards.slice(0,2).map(card=>card.dataset.page);
  `);
  assert.ok(pair?.length===2,'Duas páginas reordenáveis da mesma seção são necessárias.');
  const backgrounds=()=>js(`
    const {pages}=document.getElementById('engine').contentWindow.LabPages.snapshot().document;
    return Array.from(arguments,id=>pages.find(page=>page.id===id).composition.pages[0].media.photoKey);
  `,pair);
  const original=await backgrounds();
  assert.notDeepEqual(original[0],original[1]);
  await js(`
    const outer=window.parent;
    outer.mesaTouchProof=[];
    for(const doc of [outer.document,document,document.getElementById('engine').contentDocument]) {
      for (const type of ['pointerdown','pointerup','pointercancel','lostpointercapture','touchstart','touchend','touchcancel']) {
        doc.addEventListener(type,event=>{
          if(event.isTrusted)outer.mesaTouchProof.push([event.type,event.pointerType,event.target.tagName,event.target.className,event.clientX,event.clientY]);
        },true);
      }
    }
    document.getElementById('gallery').addEventListener('pointermove',event=>{
      if(event.isTrusted&&event.pointerType==='touch'&&outer.mesaTouchProof.length<20)outer.mesaTouchProof.push([event.type,event.pointerType]);
    },true);
  `);
  await top();
  const points=await js(`
    const frame=document.querySelector('iframe[title="Laboratório de Composição"]');
    const box=frame.getBoundingClientRect();
    const doc=frame.contentDocument;
    const item=id=>doc.querySelector('[data-page="'+CSS.escape(id)+'"]');
    const handle=item(arguments[0]).querySelector('.mesa-sort-grip');
    const grip=handle.getBoundingClientRect();
    const target=item(arguments[1]).getBoundingClientRect();
    const x=Math.round(box.left+grip.left+grip.width*.75);
    return {
      from:{x,y:Math.round(box.top+grip.top+grip.height/2)},
      to:{x,y:Math.round(box.top+target.top+target.height*.75)},
      hit:doc.elementFromPoint(grip.left+grip.width*.75,grip.top+grip.height/2)===handle,
      viewport:[innerWidth,innerHeight,visualViewport.width,visualViewport.height,visualViewport.offsetLeft,visualViewport.offsetTop],
    };
  `,pair);
  assert.ok(points.to.y>points.from.y,JSON.stringify(points));
  console.log('Gesto de arraste:',points);
  assert.equal(points.hit,true,'A alça precisa estar visível no ponto de toque.');
  if(nativeTouch){
    await deviceInput('swipe',points.from.x+offset.x,points.from.y+offset.y,
      points.to.x+offset.x,points.to.y+offset.y,'--duration','0.65','--delta','5');
  }else{
    await touch([
      position(points.from,0),press,pause(150),
      position({x:points.from.x,y:points.from.y+8},100),position(points.to,520),
      pause(150),release,pause(450),
    ]);
  }
  const trace=()=>js('return window.mesaTouchProof');
  try {
    await until(async()=>(await trace()).some(event=>event[0]==='pointerup'&&event[1]==='touch'),
      'O Safari não entregou a soltura do gesto.',5000);
  } finally {
    console.log('Eventos do gesto:',await trace());
  }
  const touches=await trace();
  assert.ok(touches.some(event=>event[0]==='pointerdown'&&event[1]==='touch'&&event[3]==='mesa-sort-grip'));
  assert.ok(touches.some(event=>event[0]==='pointermove'&&event[1]==='touch'));
  assert.equal(touches.some(event=>event[0]==='pointercancel'||event[0]==='touchcancel'),false);
  await intoDesk();
  await until(async()=>JSON.stringify(await backgrounds())===JSON.stringify([original[1],original[0]]),
    'O arraste por toque não inverteu a ordem das imagens.');
  await activateControl('#close-outline');
  await until(()=>js("return document.activeElement.id==='montar-stage-outline' && document.activeElement.getAttribute('aria-expanded')==='false'"),
    'O foco do Safari não voltou ao botão Páginas.');
  console.log('Safari no iPhone: arraste por toque em duas páginas da Aleteia e retorno do foco ao fechar Páginas.');
}finally{
  await send('','DELETE');
}
