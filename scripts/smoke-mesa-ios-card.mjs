import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const cardFrame='iframe[title="Cartão MATTAR"]';
const inputs={
  name:'Verificacao iPhone',
  role:'Producao',
  email:'ios@example.test',
  phone:'+55 11 91234-5678',
  instagram:'https://instagram.com/exemplo',
  whatsapp:'https://wa.me/5511912345678',
  linkedin:'https://linkedin.com/company/exemplo',
  youtube:'https://youtube.com/@exemplo',
  privacyUrl:'https://example.test/privacidade',
};

export async function testCardOnIPhone({send,js,until,deviceInput,preview}){
  const read=(source,args=[])=>js('const frame=document.querySelector(arguments[0]); const doc=frame?.contentDocument; '+source,[cardFrame,...args]);
  const keyboard=()=>deviceInput('isKeyboardShown');
  const status=()=>read('return {format:doc.querySelector("#previewStage")?.dataset.format,state:doc.getElementById("status")?.textContent,active:doc.activeElement?.id};');
  const find=selector=>send('/element','POST',{using:'css selector',value:selector});
  const webTap=async selector=>{
    await send('/frame','POST',{id:await find(cardFrame)});
    try{
      const target=await find(selector);
      const id=target['element-6066-11e4-a52e-4f735466cecf'];
      await send('/element/'+id+'/click','POST',{});
    }finally{
      await send('/frame','POST',{id:null});
    }
  };
  const saveScreenshot=async name=>{
    if(process.env.MESA_IOS_EVIDENCE){
      const bytes=Buffer.from(await send('/screenshot'),'base64');
      await writeFile(join(process.env.MESA_IOS_EVIDENCE,name),bytes);
    }
  };
  await send('/url','POST',{url:preview+'/mesa-unificada#montar/cartao'});
  const device=await js('return {ua:navigator.userAgent,width:innerWidth}');
  assert.match(device.ua,/iPhone.*Safari/);
  assert.ok(device.width<500);
  const boot=()=>until(()=>read('return !!doc?.querySelector("#previewStage[data-ready=true] canvas")'),
    'A prévia do Cartão MATTAR não carregou no Safari.',20000);
  try{await boot();}catch(error){
    if(!/fonte da marca/.test(await read('return doc?.getElementById("status")?.textContent')))throw error;
    await send('/refresh','POST',{});
    await boot();
  }

  await read(`
    window.mesaCardTap=null;
    const record=(event,x,y)=>{
      if(event.isTrusted&&event.pointerType==='touch'){
        window.mesaCardTap={x:x+event.clientX,y:y+event.clientY};
      }
    };
    document.addEventListener('pointerdown',event=>record(event,0,0),{once:true,capture:true});
    doc.addEventListener('pointerdown',event=>{
      const box=frame.getBoundingClientRect();
      record(event,box.left,box.top);
    },{once:true,capture:true});
  `);
  const probe={x:195,y:190};
  await deviceInput('tap',probe);
  const hit=await until(()=>js('return window.mesaCardTap'),'O toque nativo não chegou ao Safari.',7000);
  const offset={x:probe.x-hit.x,y:probe.y-hit.y};
  const tap=async selector=>{
    await read(`
      const target=doc.querySelector(arguments[1]);
      if(!target)throw Error(arguments[1]+' indisponível');
      target.scrollIntoView({block:'center',inline:'nearest'});
    `,[selector]);
    const point=await read(`
      const target=doc.querySelector(arguments[1]).getBoundingClientRect();
      const box=frame.getBoundingClientRect();
      return {x:box.left+target.left+target.width/2-visualViewport.offsetLeft,
              y:box.top+target.top+target.height/2-visualViewport.offsetTop};
    `,[selector]);
    await deviceInput('tap',{x:Math.round(point.x+offset.x),y:Math.round(point.y+offset.y)});
  };
  const position=selector=>read(`
    const field=doc.querySelector(arguments[1]), box=frame.getBoundingClientRect();
    const card=doc.querySelector('#previewStage canvas').getBoundingClientRect();
    const input=field.getBoundingClientRect();
    return {focused:doc.activeElement===field,cardTop:box.top+card.top,cardBottom:box.top+card.bottom,
            inputTop:box.top+input.top,inputBottom:box.top+input.bottom,
            viewportTop:visualViewport.offsetTop,viewportEnd:visualViewport.offsetTop+visualViewport.height};
  `,[selector]);
  const restingHeight=await js('return visualViewport.height');
  for(const [id,value] of Object.entries(inputs)){
    if(id==='instagram'){
      await read('doc.querySelector(".channel-links summary").click();');
    }
    const selector='#'+id;
    await tap(selector);
    if(await read('return doc.activeElement.id')!==id)await webTap(selector);
    try{
      await until(keyboard,'O teclado do iOS não abriu ao tocar em '+id,8000);
      await until(()=>read('return doc.activeElement?.id===arguments[1] && visualViewport.height<arguments[2]-80',[id,restingHeight]),
        'Não foi possível editar '+id+' com o teclado aberto.',8000);
    }catch(error){
      console.log('Estado do campo',id,await position(selector));
      await saveScreenshot('bloqueio-'+id+'.png');
      throw error;
    }
    await read('window.mesaCardCanvas=doc.querySelector("#previewStage canvas"); window.mesaCardPixels=window.mesaCardCanvas.toDataURL();');
    await deviceInput('keys',{keys:[...value]});
    await until(()=>read('return doc.getElementById(arguments[1]).value===arguments[2] && window.mesaCardCanvas!==doc.querySelector("#previewStage canvas")',[id,value]),
      'O texto ou a renderização do Cartão não atualizou em '+id,10000);
    if(['name','role','email','phone'].includes(id)){
      assert.equal(await read('return window.mesaCardPixels!==doc.querySelector("#previewStage canvas").toDataURL()'),true,'O cartão deveria mudar ao editar '+id);
    }
    const bounds=await position(selector);
    console.log('Campo preenchido com teclado do iOS',id,bounds);
    assert.ok(bounds.focused&&bounds.cardTop>=bounds.viewportTop-1&&bounds.cardBottom<=bounds.inputTop&&bounds.inputBottom<=bounds.viewportEnd+1,
      'O cartão e '+id+' não ficaram visíveis juntos: '+JSON.stringify(bounds));
    if(id==='privacyUrl')await saveScreenshot('ultimo-campo.png');
  }

  await read('doc.activeElement.blur();');
  await until(async()=>!await keyboard(),'O teclado não fechou após a edição.');
  await read('window.mesaExportTapped=false; doc.getElementById("downloadPNG").addEventListener("click",event=>{window.mesaExportTapped=event.isTrusted;},{once:true});');
  await tap('#downloadPNG');
  if(!await js('return window.mesaExportTapped'))await webTap('#downloadPNG');
  assert.equal(await js('return window.mesaExportTapped'),true,'O toque nativo não acionou o botão de download.');

  const {stdout:container}=await exec('xcrun',['simctl','get_app_container',process.env.MESA_IOS_UDID,'com.apple.mobilesafari','data']);
  const simulatorData=container.trim().split('/Containers/')[0];
  assert.ok(simulatorData.endsWith('/data'),'Pasta de dados do simulador não encontrada.');
  const download=await until(async()=>{
    const buttons=await deviceInput('alert',{action:'getButtons'}).catch(()=>[]);
    const confirm=buttons.find(label=>/^(download|baixar)$/i.test(label));
    if(confirm)await deviceInput('alert',{action:'accept',buttonLabel:confirm});
    const {stdout}=await exec('find',[simulatorData,'-type','f','-iname','mattar-verificacao-iphone-email*.png','-print']);
    return stdout.trim().split('\n').find(Boolean);
  },'O Safari não salvou o PNG da assinatura no armazenamento do iPhone.',45000);
  const png=await readFile(download);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[480,132]);
  if(process.env.MESA_IOS_EVIDENCE)await writeFile(join(process.env.MESA_IOS_EVIDENCE,'assinatura-iphone.png'),png);
  console.log('Safari salvou a assinatura PNG de 480 × 132 no iPhone.');
  await read('doc.querySelector(".format-tabs [data-format=card]").click();');
  try{
    await until(()=>read('return !!doc.querySelector("#previewStage[data-composition=card] canvas")'),
      'O formato Cartão digital não carregou no Safari.',40000);
  }catch(error){
    console.log('Estado do Cartão digital',await status());
    await saveScreenshot('bloqueio-cartao-digital.png');
    throw error;
  }
  console.log('Cartão digital exibido com os mesmos dados preenchidos.');
}
