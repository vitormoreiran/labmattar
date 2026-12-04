import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const preview='https://labmattar-mesa-previa.vitormoreiran.workers.dev';
const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
const link=(scope,name)=>scope.getByRole('link',{name,exact:true});
const text=(scope,name)=>scope.getByText(name,{exact:true});
const dialog=(page,name)=>page.getByRole('dialog',{name,exact:true});
const frame=(page,title)=>page.frameLocator(`iframe[title="${title}"]`);
const account=page=>dialog(page,'Conta');
const desk=page=>frame(page,'Laboratório de Composição');
const cover=page=>desk(page).frameLocator('#engine').locator('#labTitleInput');
const targets=[
  {id:'chapter',title:'Como trabalhamos',route:'site/como-trabalhamos',frame:'Editor de Como trabalhamos',page:'#proposta'},
  {id:'work:aleteia',title:'ALETEIA',route:'portfolio/aleteia',frame:'Editor do Portfólio',page:'#aleteia'},
];

async function openMesa(page,base,route){
  await page.goto(`${base}/mesa-unificada#${route}`,{waitUntil:'domcontentloaded'});
}

async function profile(page){
  const response=await page.request.get(new URL('/mesa-api/account',page.url()).href);
  assert.equal(response.status(),200);
  return (await response.json()).account;
}

async function finishEnrollment(page,modal,action,name,role){
  const [response]=await Promise.all([
    page.waitForResponse(res=>new URL(res.url()).pathname==='/mesa-api/account/create'&&res.request().method()==='POST'),
    button(modal,action).click(),
  ]);
  assert.equal(response.status(),201,`Criação da conta ${role}`);
  await modal.getByLabel('Chave da sua conta',{exact:true}).waitFor();
  const sessionCookie=(await page.context().cookies(page.url())).some(cookie=>cookie.name==='__Host-labmattar-account');
  assert.equal(sessionCookie,true,`A criação da conta ${role} deve iniciar uma sessão no navegador`);
  await Promise.all([page.waitForEvent('domcontentloaded'),button(modal,'Abrir a Mesa').click()]);
  assert.equal((await profile(page))?.role,role,`Sessão da conta ${role} depois de abrir a Mesa`);
  await page.locator('#mesa-account').filter({hasText:name}).waitFor();
}

async function createTeam(owner,editor,base,stamp){
  await Promise.all([openMesa(owner,base,'inicio'),openMesa(editor,base,'inicio')]);
  await button(owner,'Conta').click();
  const ownerDialog=account(owner);
  await button(ownerDialog,'Criar espaço').click();
  await ownerDialog.getByLabel('Seu nome',{exact:true}).fill('Responsável Aleteia');
  await ownerDialog.getByLabel('Nome do espaço',{exact:true}).fill('Aleteia · Testes da Mesa '+stamp);
  await finishEnrollment(owner,ownerDialog,'Criar meu espaço','Responsável Aleteia','responsavel');
  await button(owner,'Conta').click();
  await button(ownerDialog,'Convidar editor').click();
  const code=await ownerDialog.getByLabel('Convite da equipe',{exact:true}).inputValue();
  await button(editor,'Conta').click();
  const editorDialog=account(editor);
  await button(editorDialog,'Usar convite').click();
  await editorDialog.getByLabel('Seu nome',{exact:true}).fill('Editora Aleteia');
  await editorDialog.getByLabel('Convite da equipe',{exact:true}).fill(code);
  await finishEnrollment(editor,editorDialog,'Criar conta de editor','Editora Aleteia','editor');
  const [lead,member]=await Promise.all([profile(owner),profile(editor)]);
  assert.equal(lead.role,'responsavel');
  assert.equal(member.role,'editor');
  assert.equal(lead.space,member.space);
  assert.notEqual(lead.id,member.id);
  await button(ownerDialog,'Fechar conta').click();
  await button(owner,'Conta').click();
  await text(ownerDialog,'Editora Aleteia').waitFor();
  await text(ownerDialog,'Nenhum convite ativo.').waitFor();
  await button(ownerDialog,'Fechar conta').click();
  await button(editor,'Conta').click();
  await text(editorDialog,'Editora Aleteia · Editor').waitFor();
  assert.equal(await button(editorDialog,'Convidar editor').count(),0);
  await button(editorDialog,'Fechar conta').click();
  console.log('Equipe: convite consumido, duas contas no mesmo espaço e papel de editor sem gestão de acesso.');
}

async function editCover(page,title){
  const editor=desk(page).frameLocator('#engine');
  const back=button(editor,'Visão da página');
  if(await back.isVisible())await back.click();
  await button(editor,'Texto').click();
  await button(editor,'Título').click();
  await button(editor,'Editar título').click();
  await editor.locator('#labRenderedTitle').fill(title);
  await button(editor,'Título').focus();
  await text(desk(page),'Arquivo').click();
  await button(desk(page),'Salvar alterações').click();
}

async function testDraftConflict(owner,editor,base,stamp){
  const draftName='Aleteia · Rascunho compartilhado '+stamp;
  const ownerTitle='Aleteia · Capa salva pela responsável';
  const editorTitle='Aleteia · Capa recuperada da editora';
  await openMesa(owner,base,'portfolio/aleteia');
  const portfolio=frame(owner,'Editor do Portfólio');
  await portfolio.getByRole('heading',{name:'ALETEIA',exact:true}).waitFor();
  await button(portfolio,'Criar a partir da obra').click();
  const creation=dialog(portfolio,'Criar a partir da obra');
  await creation.getByLabel('Nome da criação',{exact:true}).fill(draftName);
  await button(creation,'Criar em Montar').click();
  await owner.waitForURL(/#montar\/rascunho\/project-/);
  const hash=new URL(owner.url()).hash;
  const id=hash.split('/').at(-1);
  const saved=page=>desk(page).locator('#saveState').filter({hasText:'Salvo no espaço compartilhado'});
  const opened=page=>desk(page).getByRole('heading',{name:draftName,exact:true});
  await opened(owner).waitFor();
  await saved(owner).waitFor({state:'attached'});
  await openMesa(editor,base,'inicio');
  await editor.reload({waitUntil:'domcontentloaded'});
  const resume=link(editor,'Retomar apresentação');
  assert.equal(await resume.getAttribute('href'),hash);
  await resume.click();
  await opened(editor).waitFor();
  await saved(editor).waitFor({state:'attached'});
  const titleBefore=await cover(owner).inputValue();
  assert.equal(await cover(editor).inputValue(),titleBefore);

  async function saveCover(page,title){
    const response=page.waitForResponse(res=>new URL(res.url()).pathname===`/mesa-api/drafts/${id}`&&res.request().method()==='PUT');
    await editCover(page,title);
    return (await response).status();
  }
  assert.equal(await saveCover(owner,ownerTitle),200);
  assert.equal(await saveCover(editor,editorTitle),409);
  await desk(editor).locator('#toast').filter({hasText:'Outra pessoa salvou uma versão mais recente'}).waitFor();
  assert.equal(await cover(editor).inputValue(),editorTitle);

  await text(desk(editor),'Arquivo').click();
  const latest=editor.waitForResponse(res=>new URL(res.url()).pathname===`/mesa-api/drafts/${id}`&&res.request().method()==='GET');
  await button(desk(editor),'Reabrir versão do espaço').click();
  await button(dialog(editor,'Salvar alterações?'),'Sair sem salvar').click();
  assert.equal((await latest).status(),200);
  await saved(editor).waitFor({state:'attached'});
  assert.equal(await cover(editor).inputValue(),ownerTitle);
  await editor.reload({waitUntil:'domcontentloaded'});
  await opened(editor).waitFor();
  await saved(editor).waitFor({state:'attached'});
  assert.equal(await cover(editor).inputValue(),ownerTitle);
  await text(desk(editor),'Arquivo').click();
  const [download]=await Promise.all([
    editor.waitForEvent('download'),
    button(desk(editor),'Baixar cópia de recuperação').click(),
  ]);
  assert.equal(await download.failure(),null);
  const recovered=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(recovered.name,draftName);
  assert.equal(recovered.pages[0].composition.pages[0].text.title.value,editorTitle);
  const stored=await owner.request.get(`${base}/mesa-api/drafts/${id}`);
  assert.equal(stored.status(),200);
  assert.equal((await stored.json()).document.pages[0].composition.pages[0].text.title.value,ownerTitle);
  console.log('Montar: conflito 409 no segundo navegador, versão da responsável preservada e JSON da editora recuperado após recarregar.');

  await openMesa(owner,base,'montar');
  const manager=button(owner,'Gerenciar '+draftName);
  await manager.click();
  const versions=dialog(owner,draftName);
  await button(versions,'Arquivar rascunho').click();
  await text(versions,'Rascunho arquivado.').waitFor();
  await openMesa(editor,base,'inicio');
  await text(editor,'Os rascunhos salvos em Montar aparecem aqui.').waitFor();
  assert.equal(await link(editor,'Retomar apresentação').count(),0);
  await button(versions,'Fechar gerenciar rascunho').click();
  await text(owner,'Arquivados').click();
  await manager.click();
  await button(versions,'Reativar rascunho').click();
  await text(versions,'Rascunho reativado.').waitFor();
  await editor.reload({waitUntil:'domcontentloaded'});
  assert.equal(await resume.getAttribute('href'),hash);
  await button(versions,'Fechar gerenciar rascunho').click();
  console.log('Início: rascunho arquivado sai da retomada e volta com o mesmo endereço ao reativar.');
  return id;
}

async function openReview(page,target){
  await button(frame(page,target.frame),'Revisão').click();
  const review=dialog(page,'Aprovações · '+target.title);
  await link(review,'Abrir versão aprovada').waitFor();
  return review;
}

async function editAndSubmit(page,base,target,copy,note){
  await openMesa(page,base,target.route);
  const editor=frame(page,target.frame);
  if(target.id==='chapter'){
    await link(editor,'Voltar ao Site').waitFor();
    await editor.locator('#frame-status').waitFor({state:'hidden'});
    await editor.locator('#section').selectOption('abertura');
    await button(editor,'Editar seção').click();
    await editor.locator('#paragraph-0').fill(copy);
    await button(editor,'Salvar na prévia').click();
    await text(editor,'Prévia salva').waitFor();
    await editor.locator('#close-editor').click();
  }else{
    await link(editor,'Voltar ao Portfólio').waitFor();
    await button(editor,'Informações e capa').click();
    const work=editor.locator('#projectDialog');
    await work.getByLabel('Resumo',{exact:true}).fill(copy);
    const invalid=await work.locator('input:invalid, select:invalid, textarea:invalid').evaluateAll(fields=>fields.map(field=>field.id));
    assert.deepEqual(invalid,[],'A ficha da Aleteia precisa poder ser editada com os valores existentes');
    await button(work,'Aplicar alterações').press('Enter');
    await work.waitFor({state:'hidden'});
    await button(editor,'Salvar e atualizar prévia').click();
    await editor.locator('#saveState').filter({hasText:'Salvo na prévia'}).waitFor();
  }
  const review=await openReview(page,target);
  await review.getByLabel('Nota para a revisão',{exact:true}).fill(note);
  await button(review,'Enviar para aprovação').click();
  await text(review,'Versão enviada para aprovação.').waitFor();
  await text(review,'Aguardando decisão').waitFor();
  assert.equal(await button(review,'Aprovar na prévia').count(),0);
  await button(review,'Fechar aprovações').click();
}

async function decide(page,base,target,action,note,message){
  await openMesa(page,base,target.route);
  const review=await openReview(page,target);
  const card=review.locator('.mesa-approval-card').filter({has:text(page,note)});
  if(action==='Pedir ajustes')await card.getByLabel('Observação da decisão',{exact:true}).fill('Confira o texto da Aleteia antes de reenviar.');
  await button(card,action).click();
  await text(review,message).waitFor();
  const url=await link(review,'Abrir versão aprovada').getAttribute('href');
  await button(review,'Fechar aprovações').click();
  return url;
}

async function testApprovals(owner,editor,base,stamp){
  const value=(target,version)=>`Aleteia. ${target.title} em revisão ${version} ${stamp}.`;
  const note=version=>`Validação da Aleteia · etapa ${version}`;
  for(const target of targets)await editAndSubmit(editor,base,target,value(target,1),note(1));
  await openMesa(owner,base,'inicio');
  for(const target of targets)await text(owner.locator('#mesa-pending-reviews'),target.title).waitFor();
  for(const target of targets)await decide(owner,base,target,'Pedir ajustes',note(1),'Solicitação devolvida para ajustes.');

  const rendered=await editor.context().newPage();
  rendered.setDefaultTimeout(30000);
  const verify=async(target,url,copy)=>{
    const address=new URL(url,base);
    assert.equal(address.origin,base);
    assert.equal(address.searchParams.get('mesa-versao'),'aprovada');
    await rendered.goto(address.href,{waitUntil:'domcontentloaded'});
    await text(rendered.locator(target.page),copy).waitFor({state:'attached'});
  };
  try{
    for(const version of [2,3]){
      for(const target of targets)await editAndSubmit(editor,base,target,value(target,version),note(version));
      for(const target of targets){
        const url=await decide(owner,base,target,'Aprovar na prévia',note(version),'Versão aprovada na prévia.');
        await verify(target,url,value(target,version));
        if(target.id==='chapter'){
          const response=await editor.request.get(`${base}/mesa-api/approval-items?target=work%3Aaleteia`);
          assert.equal(response.status(),200);
          assert.ok((await response.json()).releases.some(item=>item.status==='pending'&&item.note===note(version)));
        }
      }
    }
    for(const target of targets){
      const url=await decide(owner,base,target,'Restaurar na prévia',note(2),'Versão anterior restaurada na prévia.');
      await verify(target,url,value(target,2));
    }
  }finally{await rendered.close();}
  console.log('Aprovações: Como trabalhamos e Aleteia passaram por ajustes, reenvio, duas aprovações e restauração, com leitura no site real da prévia.');
}

async function revokeEditor(owner,editor,base,teamDraft){
  await button(owner,'Conta').click();
  const team=account(owner),row=team.locator('.mesa-team-row').filter({hasText:'Editora Aleteia'});
  await text(row,'Gerenciar').click();
  await button(row,'Revogar acesso').click();
  await button(row,'Confirmar').click();
  await text(team,'Acesso revogado.').waitFor();
  assert.equal(await row.count(),0);
  assert.equal(await profile(editor),null);
  const session=await editor.request.post(`${base}/mesa-api/drafts/session`,{headers:{Origin:base}});
  assert.equal((await session.json()).workspace.guest,true);
  assert.equal((await editor.request.get(`${base}/mesa-api/drafts/${teamDraft}`)).status(),404);
  assert.equal((await editor.request.get(`${base}/mesa-api/approvals`)).status(),401);
  console.log('Equipe: revogação bloqueou os rascunhos e aprovações da equipe, preservando o acesso como visitante.');
}

async function testGuestDrafts(browser,otherBrowser,settings,base,stamp,teamDraft){
  const [visitor,otherVisitor]=await Promise.all([browser.newContext(settings),otherBrowser.newContext(settings)]);
  const testDrafts=[];
  try{
    const title='Apresentação visitante '+stamp;
    const guest=await visitor.newPage();
    assert.equal((await guest.request.get(base+'/mesa-api/drafts')).status(),401);
    await guest.goto(base+'/mesa-unificada#montar/nova/apresentacao');
    await guest.locator('#draft-name').fill(title);
    await button(guest,'Criar rascunho').click();
    await guest.waitForURL(/#montar\/rascunho\/project-/);
    await desk(guest).locator('#saveState').filter({hasText:'Salvo online'}).waitFor({state:'attached'});
    assert.equal(await account(guest).count(),0);
    assert.equal((await (await guest.request.get(base+'/mesa-api/account')).json()).account,null);
    const id=new URL(guest.url()).hash.split('/').at(-1);
    testDrafts.push(id);
    const endpoint=base+'/mesa-api/drafts/';
    assert.equal((await guest.request.get(endpoint+teamDraft)).status(),404);
    assert.equal((await guest.request.get(base+'/mesa-api/approvals')).status(),401);
    const stored=await (await guest.request.get(endpoint+id)).json();
    assert.equal(stored.document.name,title);
    const tab=await visitor.newPage();
    await openMesa(tab,base,'montar');
    await tab.locator('#montar-drafts').getByText(title,{exact:true}).waitFor();
    const legacyId='project-rascunho-'+stamp;
    testDrafts.push(legacyId);
    const legacyTitle='Apresentação anterior '+stamp;
    await tab.evaluate(async record=>{
      const {librarySave}=await import('/lab-project-library.mjs');
      await librarySave(record,{local:true});
    },{id:legacyId,name:legacyTitle,updatedAt:Date.now(),document:{...stored.document,name:legacyTitle}});
    const sync=tab.waitForResponse(res=>new URL(res.url()).pathname===`/mesa-api/drafts/${legacyId}/import`&&res.request().method()==='POST');
    await tab.reload({waitUntil:'domcontentloaded'});
    assert.equal((await sync).status(),201);
    const card=tab.locator('#montar-drafts .draft-card').filter({hasText:legacyTitle});
    await card.waitFor();
    await tab.bringToFront();
    await card.scrollIntoViewIfNeeded();
    await text(card,'16:9 horizontal').waitFor();
    await card.locator('.draft-visual[data-preview-state="ready"] img').waitFor({timeout:75_000});
    assert.equal(await tab.evaluate(async id=>{
      const {libraryGet}=await import('/lab-project-library.mjs');
      return (await libraryGet(id,{local:true})).name;
    },legacyId),legacyTitle);
    assert.equal(await card.count(),1);

    const other=await otherVisitor.newPage();
    await openMesa(other,base,'montar');
    const otherCard=other.locator('#montar-drafts .draft-card').filter({hasText:legacyTitle});
    await otherCard.waitFor();
    await otherCard.scrollIntoViewIfNeeded();
    await otherCard.locator('.draft-visual[data-preview-state="ready"] img').waitFor({timeout:75_000});
    await otherCard.click();
    await desk(other).getByRole('heading',{name:legacyTitle,exact:true}).waitFor();
    assert.equal(await profile(other),null);
    assert.equal((await other.request.get(endpoint+teamDraft)).status(),404);
    assert.equal((await other.request.get(endpoint+id)).status(),200);
    const update=other.waitForResponse(res=>new URL(res.url()).pathname===`/mesa-api/drafts/${legacyId}`&&res.request().method()==='PUT');
    await editCover(other,'Capa revisada');
    assert.equal((await update).status(),200);
    await desk(other).locator('#saveState').filter({hasText:'Salvo online'}).waitFor({state:'attached'});
    const revised=await (await tab.request.get(endpoint+legacyId)).json();
    assert.ok(JSON.stringify(revised.document).includes('Capa revisada'));
    await openMesa(other,base,'montar');
    const activeRow=other.locator('#montar-drafts article').filter({hasText:legacyTitle});
    const archivedResult=other.waitForResponse(res=>new URL(res.url()).pathname===`/mesa-api/drafts/${legacyId}/history`&&res.request().method()==='POST');
    await button(activeRow,'Arquivar '+legacyTitle).click();
    const archivedResponse=await archivedResult;
    const archiveBody=await archivedResponse.json();
    assert.equal(archivedResponse.status(),200,archiveBody.error);
    assert.ok(archiveBody.current.archivedAt);
    await activeRow.waitFor({state:'detached'});
    await other.locator('#montar-archives summary').click();
    const archiveRow=other.locator('#montar-archived-drafts article').filter({hasText:legacyTitle});
    await button(archiveRow,'Restaurar '+legacyTitle).click();
    await text(other,'Rascunho restaurado.').waitFor();
    await button(activeRow,'Excluir '+legacyTitle).click();
    const deletion=dialog(other,'Excluir rascunho?');
    await button(deletion,'Cancelar').click();
    await activeRow.waitFor();
    await button(activeRow,'Excluir '+legacyTitle).click();
    await button(deletion,'Excluir definitivamente').click();
    await text(other,'Rascunho excluído.').waitFor();
    await activeRow.waitFor({state:'detached'});
    await tab.reload({waitUntil:'domcontentloaded'});
    assert.equal((await tab.request.get(endpoint+legacyId)).status(),410);
    assert.equal((await tab.request.put(endpoint+legacyId,{
      headers:{Origin:base},data:{etag:'0',record:{id:legacyId,document:revised.document}},
    })).status(),410);
    const catalog=await (await tab.request.get(base+'/mesa-api/drafts?include=management')).json();
    assert.ok(catalog.deleted.includes(legacyId));
    assert.ok(![...catalog.drafts,...catalog.archived].some(draft=>draft.id===legacyId));
    await tab.locator('#montar-drafts').getByText(title,{exact:true}).waitFor();
    assert.equal(await tab.locator('#montar-drafts').getByText(legacyTitle,{exact:true}).count(),0);
    console.log('Grade da prévia: arquivar, restaurar, cancelar e confirmar exclusão passaram em dois navegadores, sem ressurgir pela cópia antiga.');
  }finally{
    try{
      for(const id of testDrafts){
        const url=base+'/mesa-api/drafts/'+id;
        const found=await visitor.request.get(url);
        if(!found.ok())continue;
        const {etag}=await found.json();
        await visitor.request.post(url+'/history',{headers:{Origin:base},data:{action:'archive',etag}});
      }
    }finally{await Promise.all([visitor.close(),otherVisitor.close()]);}
  }
}

export async function testMesaPriority(ownerBrowser,editorBrowser,base=preview){
  const url=new URL(base);
  assert.ok(url.origin===preview||url.hostname==='127.0.0.1','Use somente a prévia da Mesa ou a execução local.');
  assert.notEqual(ownerBrowser,editorBrowser,'Use dois navegadores separados.');
  const settings={viewport:{width:1440,height:960},locale:'pt-BR',reducedMotion:'reduce',
    ignoreHTTPSErrors:url.hostname==='127.0.0.1',acceptDownloads:true};
  const [ownerContext,editorContext]=await Promise.all([ownerBrowser.newContext(settings),editorBrowser.newContext(settings)]);
  try{
    const [owner,editor]=await Promise.all([ownerContext.newPage(),editorContext.newPage()]);
    for(const page of [owner,editor])page.setDefaultTimeout(30000);
    await Promise.all([ownerContext,editorContext].map(context=>context.addInitScript(()=>{
      sessionStorage.setItem('mattar-navigation-guide-seen','1');
    })));
    const stamp=randomUUID().slice(0,8);
    await createTeam(owner,editor,url.origin,stamp);
    const teamDraft=await testDraftConflict(owner,editor,url.origin,stamp);
    await testGuestDrafts(ownerBrowser,editorBrowser,settings,url.origin,stamp,teamDraft);
    await testApprovals(owner,editor,url.origin,stamp);
    await revokeEditor(owner,editor,url.origin,teamDraft);
  }finally{await Promise.all([ownerContext.close(),editorContext.close()]);}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {chromium,firefox}=await import('playwright');
  const owner=await chromium.launch();
  try{
    const editor=await firefox.launch();
    try{await testMesaPriority(owner,editor);}
    finally{await editor.close();}
  }finally{await owner.close();}
}
