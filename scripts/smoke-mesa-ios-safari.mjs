import assert from 'node:assert/strict';
import {setTimeout} from 'node:timers/promises';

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
async function tap(selector){
  await top();
  const point=await js(`
    const frame=document.querySelector('iframe[title="Laboratório de Composição"]');
    const box=frame.getBoundingClientRect();
    const target=frame.contentDocument.querySelector(arguments[0]).getBoundingClientRect();
    return {x:Math.round(box.left+target.left+target.width/2),y:Math.round(box.top+target.top+target.height/2)};
  `,[selector]);
  console.log('Toque no controle '+selector,point);
  await touch([position(point,0),press,pause(80),release]);
  await intoDesk();
}
const outlineState=()=>js("return {open:document.body.hasAttribute('data-montar-outline-open'),focus:document.activeElement.outerHTML.slice(0,150)}");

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
  await tap('#montar-stage-outline');
  console.log('Páginas após abrir:',await outlineState());
  await until(()=>js("return document.body.hasAttribute('data-montar-outline-open')"),'O painel Páginas não abriu com o toque.');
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
  console.log('Gesto de arraste:',points);
  await touch([
    position(points.from,0),press,pause(150),
    position({x:points.from.x,y:points.from.y+8},100),position(points.to,520),
    pause(80),release,
  ]);
  await intoDesk();
  await until(async()=>JSON.stringify(await backgrounds())===JSON.stringify([original[1],original[0]]),
    'O arraste por toque não inverteu a ordem das imagens.');
  const touches=await js('return window.mesaTouchProof');
  assert.ok(['pointerdown','pointermove','pointerup'].every(type=>touches.includes(type)),JSON.stringify(touches));
  assert.equal(touches.includes('pointercancel'),false);
  await tap('#close-outline');
  console.log('Páginas após fechar:',await outlineState());
  await until(()=>js("return document.activeElement.id==='montar-stage-outline' && document.activeElement.getAttribute('aria-expanded')==='false'"),
    'O foco do Safari não voltou ao botão Páginas.');
  console.log('Safari no iPhone: arraste por toque em duas páginas da Aleteia e retorno do foco ao fechar Páginas.');
}finally{
  await send('','DELETE');
}
