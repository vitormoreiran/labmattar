import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { chapterAssets, chapterPreviewAliases, siteAssets, siteMediaPaths, sitePages } from './mesa-capitulo-3-runtime.mjs';
import { prepareChapterRuntime } from './prepare-mesa-capitulo-3.mjs';

if (process.env.GITHUB_REF !== 'refs/heads/preview/mesa-unificada') {
  throw Error('O pacote da Mesa só pode ser preparado na branch de prévia.');
}
const path = 'wrangler.preview.jsonc';
const config = JSON.parse(await readFile(path, 'utf8'));
if (config.name !== 'labmattar-identidade-previa' || config.routes || config.d1_databases) {
  throw Error('A configuração de origem não corresponde ao Worker isolado de prévia.');
}
for (const name of ['mesa-preview-entry.mjs','mesa-editor-worker.mjs','mesa-editor-fixtures.mjs','mesa-capitulo-3-runtime.mjs','mesa-review-store.mjs','mesa-account-worker.mjs']) {
  await copyFile(`scripts/${name}`, `dist/server/${name}`);
}
await copyFile('public/lab-guest-reader.mjs','dist/server/lab-guest-reader.mjs');
await copyFile('public/lab-local-video-model.mjs','dist/server/lab-local-video-model.mjs');
const workspaceSource=await readFile('scripts/mesa-workspace-data.mjs','utf8');
await writeFile('dist/server/mesa-workspace-data.mjs',workspaceSource.replace('../public/lab-local-video-model.mjs','./lab-local-video-model.mjs'));
config.name = 'labmattar-mesa-previa';
config.main = 'dist/server/mesa-preview-entry.mjs';
config.assets.run_worker_first = ['/', '/mesa-api/*', '/mesa-media/*', '/mesa-video/*', '/mesa-review/*', '/convite/*', ...sitePages.flatMap(path=>[path,path+'/']), ...chapterPreviewAliases, ...chapterAssets, ...siteAssets, ...siteMediaPaths.map(path=>path+'*')];
config.vars.LM_ACERVO_ORIGIN = 'https://labmattar-mesa-previa.vitormoreiran.workers.dev';
config.durable_objects = { bindings: [{ name: 'MESA_EDITOR', class_name: 'MesaEditorSession' },{ name:'MESA_REVIEW',class_name:'MesaReview' },{name:'MESA_ACCOUNTS',class_name:'MesaAccounts'}] };
config.migrations = [{ tag: 'mesa-v1', new_sqlite_classes: ['MesaEditorSession'] },{tag:'mesa-v2',new_sqlite_classes:['MesaReview']},{tag:'mesa-v3',new_sqlite_classes:['MesaAccounts']}];
await prepareChapterRuntime();
await writeFile(path, JSON.stringify(config, null, 2) + '\n');
