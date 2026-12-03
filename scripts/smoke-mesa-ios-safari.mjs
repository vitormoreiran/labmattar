import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
import {setTimeout} from 'node:timers/promises';
import {testCardOnIPhone} from './smoke-mesa-ios-card.mjs';

const preview='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const wd='http://127.0.0.1:4723';
const cardOnly=process.argv.includes('--cartao');

async function request(path,method='GET',body){
  const payload=body&&JSON.stringify(body);
  return new Promise((resolve,reject)=>{
    const http=httpRequest(wd+path,{method,signal:AbortSignal.timeout(path==='/session'?720000:60000),
      ...(payload?{headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}}:{})},async response=>{
      try{
        let json='';
        for await(const chunk of response)json+=chunk;
        const {value}=JSON.parse(json);
        if(response.statusCode>=400)throw Error(path+': '+(value?.message||response.statusCode));
        resolve(value);
      }catch(error){reject(error);}
    });
    http.on('error',reject);
    http.end(payload);
  });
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
  browserName:'Safari',platformName:'iOS','appium:automationName':'XCUITest',
  'appium:udid':process.env.MESA_IOS_UDID,'appium:safariInitialUrl':preview,
  'appium:isHeadless':!cardOnly,'appium:noReset':true,
  'appium:autoAcceptAlerts':!cardOnly,'appium:wdaLaunchTimeout':480000,'appium:wdaStartupRetries':1,'appium:showXcodeLog':true,
  'appium:webviewConnectTimeout':90000,'appium:webviewConnectRetries':60,
  ...(cardOnly?{'appium:connectHardwareKeyboard':false,'appium:forceSimulatorSoftwareKeyboardPresence':true,'appium:nativeWebTap':true}:{}),
}}});
assert.match(capabilities.platformName,/^ios$/i);
console.log('Safari do simulador: '+JSON.stringify({platformName:capabilities.platformName,browserVersion:capabilities.browserVersion,device:capabilities['safari:deviceName']}));
const send=(path,method,body)=>request('/session/'+sessionId+path,method,body);
const js=(script,args=[])=>send('/execute/sync','POST',{script,args});
const element=selector=>send('/element','POST',{using:'css selector',value:selector});
const intoDesk=async()=>send('/frame','POST',{id:await element('iframe[title="Laboratório de Composição"]')});
const top=()=>send('/frame','POST',{id:null});
async function deviceInput(action,args){
  const id=await send('/context');
  try {
    await send('/context','POST',{name:'NATIVE_APP'});
    return await js('mobile: '+action,args?[args]:[]);
  } finally {
    await send('/context','POST',{name:id});
  }
}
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
  await deviceInput('tap',probe);
  const hit=await until(()=>js('return window.mesaCalibration'),'O gesto nativo não chegou à página do Safari.',5000);
  offset={x:Math.round(probe.x-hit.x),y:Math.round(probe.y-hit.y)};
  console.log('Origem do Safari na tela do simulador:',offset);
  await intoDesk();
}

async function activateControl(selector){
  await top();
  const point=await js(`
    const frame=document.querySelector('iframe[title="Laboratório de Composição"]');
    const box=frame.getBoundingClientRect();
    const target=frame.contentDocument.querySelector(arguments[0]).getBoundingClientRect();
    return {x:Math.round(box.left+target.left+target.width/2),y:Math.round(box.top+target.top+target.height/2)};
  `,[selector]);
  await deviceInput('tap',{x:point.x+offset.x,y:point.y+offset.y});
  await intoDesk();
}

async function testDeskOnIPhone(){
  await send('/url','POST',{url:preview+'/mesa-unificada#montar/referencia/aleteia'});
  await until(()=>js("return !!document.querySelector('iframe[title=\"Laboratório de Composição\"]')?.contentDocument?.querySelector('#montar-stage-outline[aria-expanded=\"false\"]')"),
    'A lista de páginas da Aleteia não ficou disponível no iPhone.');
  const device=await js('return {ua:navigator.userAgent,width:innerWidth,touch:navigator.maxTouchPoints}');
  assert.match(device.ua,/iPhone/);
  assert.ok(device.width<500&&device.touch>0,JSON.stringify(device));
  await intoDesk();
  await until(()=>js("return document.querySelector('#projectTitle')?.textContent.toLowerCase()==='aleteia' && document.querySelectorAll('#gallery [data-page]').length>=32"),
    'A apresentação da Aleteia não terminou de abrir.');
  await calibrateDeviceTouch();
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
  await deviceInput('dragFromToForDuration',{
    fromX:points.from.x+offset.x,fromY:points.from.y+offset.y,
    toX:points.to.x+offset.x,toY:points.to.y+offset.y,duration:0.5,
  });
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
}

try{
  if(cardOnly)await testCardOnIPhone({send,js,until,deviceInput,preview});
  else await testDeskOnIPhone();
}finally{
  await send('','DELETE');
}
