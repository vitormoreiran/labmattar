export async function waitForPageEngine(iframe) {
  for (let attempt=0; attempt<1200; attempt++) {
    const editor=iframe.contentWindow;
    if (editor?.LabPages?.snapshot && editor.LabRenderer &&
        editor.document.getElementById('labPages')?.dataset.ready==='true') return editor;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  throw Error('O editor de páginas não terminou de carregar. Recarregue a ferramenta.');
}

export async function createThumbnailEngine(id) {
  const mirror=document.createElement('iframe');
  mirror.id=id;
  mirror.className='mesa-thumbnail-engine';
  mirror.title='Renderizador de miniaturas';
  mirror.tabIndex=-1;
  mirror.inert=true;
  mirror.setAttribute('aria-hidden','true');
  mirror.src='/compor.html?studio=1&embedded=mesa&thumbnail=1#laboratorio';
  document.body.append(mirror);
  try {
    return (await waitForPageEngine(mirror)).LabPages;
  } catch (error) {
    mirror.remove();
    throw error;
  }
}
