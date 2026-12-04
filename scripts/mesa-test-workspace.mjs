import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function enterTestWorkspace(page,base){
  const origin=new URL(base).origin;
  const response=await page.request.post(origin+'/mesa-api/account/create',{
    headers:{Origin:origin},
    data:{name:'Equipe de teste',spaceName:'Teste Montar '+randomUUID().slice(0,8)},
  });
  assert.equal(response.status(),201,'Abrir uma área isolada para testar rascunhos compartilhados');
}
