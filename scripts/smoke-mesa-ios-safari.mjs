import assert from 'node:assert/strict';
import {setTimeout} from 'node:timers/promises';

const preview='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const wd='http://127.0.0.1:4444';
const key='element-6066-11e4-a52e-4f735466cecf';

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
const click=async selector=>{
  const id=(await element(selector))[key];
  await send('/element/'+id+'/click','POST',{});
};
const intoDesk=async()=>send('/frame','POST',{id:await element('iframe[title="Laboratório de Composição"]')});
const top=()=>send('/frame','POST',{id:null});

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
  await click('#montar-stage-outline');
  await until(()=>js("return document.body.hasAttribute('data-montar-outline-open') && document.activeElement.matches('[data-page][aria-pressed=\"true\"]')"),
    'O painel Páginas deveria focar a miniatura selecionada.');
  await click('[data-outline-view="list"]');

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
    window.mesaTouchProof=[];
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel']) {
      document.getElementById('gallery').addEventListener(type,event=>{
        if(event.pointerType==='touch'&&event.isTrusted)window.mesaTouchProof.push(event.type);
      },true);
    }
  `);
  await top();
  const points=await js(`
    const frame=document.querySelector('iframe[title="Laboratório de Composição"]');
    const box=frame.getBoundingClientRect();
    const doc=frame.contentDocument;
    const item=id=>doc.querySelector('[data-page="'+CSS.escape(id)+'"]');
    const grip=item(arguments[0]).querySelector('.mesa-sort-grip').getBoundingClientRect();
    const target=item(arguments[1]).getBoundingClientRect();
    return {
      from:{x:Math.round(box.left+grip.left+grip.width/2),y:Math.round(box.top+grip.top+grip.height/2)},
      to:{x:Math.round(box.left+target.left+target.width/2),y:Math.round(box.top+target.top+target.height*.75)}
    };
  `,pair);
  assert.ok(points.to.y>points.from.y,JSON.stringify(points));
  const position=(point,duration)=>({type:'pointerMove',origin:'viewport',duration,...point});
  await send('/actions','POST',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'touch'},actions:[
    position(points.from,0),{type:'pointerDown',button:0},{type:'pause',duration:150},
    position({x:points.from.x,y:points.from.y+8},100),position(points.to,520),
    {type:'pause',duration:80},{type:'pointerUp',button:0},
  ]}]});
  await intoDesk();
  await until(async()=>JSON.stringify(await backgrounds())===JSON.stringify([original[1],original[0]]),
    'O arraste por toque não inverteu a ordem das imagens.');
  const touches=await js('return window.mesaTouchProof');
  assert.ok(['pointerdown','pointermove','pointerup'].every(type=>touches.includes(type)),JSON.stringify(touches));
  assert.equal(touches.includes('pointercancel'),false);
  await click('#close-outline');
  await until(()=>js("return document.activeElement.id==='montar-stage-outline' && document.activeElement.getAttribute('aria-expanded')==='false'"),
    'O foco do Safari não voltou ao botão Páginas.');
  console.log('Safari no iPhone: arraste por toque em duas páginas da Aleteia e retorno do foco ao fechar Páginas.');
}finally{
  await send('','DELETE');
}
