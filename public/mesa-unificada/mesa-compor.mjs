export function installMesaCompor(host) {
  const doc = host.document;
  const get = id => doc.getElementById(id);
  const lab = get('laboratorio');
  const inspector = lab.querySelector('.lm-lab-inspector');
  const index = inspector.querySelector('.lm-composition-module-index');
  const more = index.querySelector('.lm-studio-secondary');
  const menu = more.querySelector('.lm-studio-secondary-tools');
  const menuToggle = more.querySelector('summary');
  const nativeModule = name => index.querySelector('[data-mobile-module="'+name+'"]');

  function make(tag, label, className) {
    const element = doc.createElement(tag);
    if (label) element.textContent = label;
    if (className) element.className = className;
    return element;
  }
  function disclosure(label, content) {
    const details = make('details', '', 'mesa-compor-adjust');
    details.append(make('summary',label));
    if (content) details.append(content);
    return details;
  }
  function wrapDisclosure(label, content) {
    const details = disclosure(label);
    content.before(details);
    details.append(content);
    return details;
  }
  function actions(library, local, kind) {
    const row = make('div','','mesa-compor-sources');
    library.textContent = kind === 'image' ? 'Escolher imagem' : 'Escolher vídeo';
    library.dataset.acervoKind = local.dataset.acervoKind = kind;
    local.textContent = 'Do computador';
    local.setAttribute('aria-label',kind === 'image' ? 'Adicionar imagem do computador' : 'Adicionar vídeo do computador');
    row.append(library,local);
    return row;
  }

  const text = nativeModule('texto');
  const image = nativeModule('fundo');
  const video = make('button','Vídeo');
  video.type = 'button';
  video.dataset.mesaVideo = '';
  video.setAttribute('aria-pressed','false');
  for (const [name,label] of [['assinatura','Assinatura'],['m','Símbolo M']]) {
    const button = nativeModule(name);
    button.textContent = label;
    menu.prepend(button);
  }
  for (const [name,label] of [['superficie','Formato da página'],['construcao','Guias']]) {
    nativeModule(name).textContent = label;
  }
  index.prepend(text,image,video);
  index.setAttribute('role','group');
  text.textContent = 'Texto';
  image.textContent = 'Imagem';
  image.dataset.mesaImage = '';
  text.setAttribute('aria-controls','labPanel-texto');
  image.setAttribute('aria-controls','labPanel-imagem');
  video.setAttribute('aria-controls','mesa-compor-video');
  menuToggle.textContent = 'Mais opções';
  menuToggle.title = 'Mais opções de composição';

  const textPanel = get('labPanel-texto');
  const textSettings = textPanel.querySelector('.lm-inspector-primary');
  const textDisclosure = textPanel.querySelector('[data-lab-more="texto"]');
  const fields = textDisclosure.querySelector('.lm-lab-fields');
  fields.classList.remove('lm-inspector-extra');
  fields.classList.add('mesa-compor-text-fields');
  get('labBodyModeTitle').textContent = 'Exibir na página';
  fields.insertBefore(get('labBodyMode').closest('.lm-lab-field'),get('labBodyInput').closest('.lm-lab-field'));
  textSettings.before(fields);
  textDisclosure.replaceWith(disclosure('Formatação do texto',textSettings));

  function labelledInput(label,id,maxLength,container) {
    const field = make('div','','mesa-document-field');
    const caption = make('label',label);
    caption.htmlFor = id;
    const input = make('input');
    input.id = id;
    input.type = 'text';
    input.maxLength = maxLength;
    field.append(caption,input);
    container.append(field);
    return input;
  }
  const documentFields = make('fieldset','','mesa-document-fields');
  documentFields.append(make('legend','Campos desta página'));
  const pageInputs = make('div','','mesa-document-inputs');
  documentFields.append(pageInputs);
  get('labBodyInput').closest('.lm-lab-field').before(documentFields);

  const documentOptions = make('div','','mesa-document-inputs');
  const headerInput = labelledInput('Cabeçalho','mesa-document-header',100,documentOptions);
  const footerInput = labelledInput('Texto do rodapé','mesa-document-footer',100,documentOptions);
  const numberLabel = make('label','','mesa-document-number');
  const numberInput = make('input');
  numberInput.type = 'checkbox';
  numberLabel.append(numberInput,'Numeração automática');
  documentOptions.prepend(make('p','Vale para todas as páginas do documento.','mesa-document-help'));
  documentOptions.append(numberLabel);
  const documentSettings = disclosure('Cabeçalho e rodapé',documentOptions);
  fields.before(documentSettings);

  function updateSignature(change) {
    if(host.LabPages.isBusy())return;
    const signature = host.LabSignatureBridge.get();
    change(signature);
    host.LabSignatureBridge.update(signature);
  }
  for (const [input,corner] of [[headerInput,'tl'],[footerInput,'bl']]) {
    input.addEventListener('input',()=>updateSignature(signature=>{
      const slot = signature.slots[corner];
      slot.text = input.value;
      slot.kind = input.value.trim()?'text':'none';
      signature.preset = 'custom';
    }));
  }
  numberInput.addEventListener('change',()=>updateSignature(signature=>{
    if(numberInput.checked)signature.folio = true;
    else delete signature.folio;
  }));
  function syncDocumentControls() {
    const {state} = host.LabProductionBridge.snapshot();
    const entries = state.bodyFields || [];
    documentSettings.hidden = state.format!=='a4'&&!state.signature.folio;
    documentFields.hidden = !entries.length;
    if (headerInput.value !== state.signature.slots.tl.text) headerInput.value = state.signature.slots.tl.text;
    if (footerInput.value !== state.signature.slots.bl.text) footerInput.value = state.signature.slots.bl.text;
    numberInput.checked = Boolean(state.signature.folio);
    const labels = JSON.stringify(entries.map(entry=>entry.label));
    if (labels !== pageInputs.dataset.labels) {
      pageInputs.dataset.labels = labels;
      pageInputs.replaceChildren();
      entries.forEach(({label},index)=>{
        const input = labelledInput(label,'mesa-document-field-'+index,120,pageInputs);
        input.addEventListener('input',()=>host.LabProductionBridge.updateBodyField(index,input.value));
      });
    }
    entries.forEach(({value},index)=>{
      const input = get('mesa-document-field-'+index);
      if(input.value!==value)input.value = value;
    });
  }
  host.addEventListener('labmattar:composition-change',syncDocumentControls);
  syncDocumentControls();

  const mediaPanel = get('labPanel-imagem');
  mediaPanel.querySelector('.lab-gallery-tools')?.classList.add('mesa-compor-adjust','mesa-compor-image-gallery');
  const backdrop = mediaPanel.querySelector('[data-submodule="fundo"]');
  const library = get('labAcervo');
  const imageSources = actions(get('labAcervoLaunch'),get('labAcervoLocal'),'image');
  const videoControls = get('labClipOpen').closest('.lab-private-video-panel');
  videoControls.id = 'mesa-compor-video';
  videoControls.classList.add('mesa-compor-video');
  videoControls.querySelector('.lm-lab-field-title').textContent = 'Vídeo de fundo';
  get('labClipEmpty').textContent = 'O vídeo ocupa o fundo da página e é reproduzido em loop, sem áudio.';
  const videoSources = actions(get('labClipOpen'),get('labClipLocal'),'video');
  videoControls.querySelector('.lm-lab-field-title').after(videoSources);
  backdrop.prepend(library);
  library.prepend(imageSources,videoControls);

  const references = get('labPhoto').closest('.lm-photo-library-field');
  wrapDisclosure('Imagens de referência',references).classList.add('mesa-compor-references');
  const framing = mediaPanel.querySelector('[data-lab-more="imagem"]');
  const adjustmentFields = framing.querySelector('.lm-lab-fields');
  adjustmentFields.classList.remove('lm-inspector-extra');
  const focus = get('labFocalPreview').closest('.lm-ctrl-focus-field');
  adjustmentFields.prepend(focus,get('labPhotoContrastField'),get('labPhotoEffects'));
  for (const [id,label] of [['labFocusX','Posição horizontal'],['labFocusY','Posição vertical']]) {
    doc.querySelector('label[for="'+id+'"]').textContent = label;
  }
  framing.remove();
  backdrop.append(disclosure('Enquadramento e tratamento',adjustmentFields));
  get('labBackgroundTitle').textContent = 'Tipo de fundo';
  backdrop.querySelector('[data-lab-choice="background"][data-value="photo"] .lm-ctrl-name').textContent = 'Imagem';
  const background = get('labBackground');
  get('labPhoto').addEventListener('change',()=>{
    if (inspector.dataset.mesaModule !== 'fundo' || inspector.dataset.workspaceContext !== 'edit' || background.value === 'photo') return;
    background.value = 'photo';
    background.dispatchEvent(new host.Event('change',{bubbles:true}));
  });
  wrapDisclosure('Quadro para PNG e PDF',get('labBackgroundFrameField')).classList.add('mesa-compor-video-frame');
  const backgroundVideo = get('labBackgroundVideoStatus').parentElement;
  backgroundVideo.classList.add('mesa-compor-video-status');

  const workflow = inspector.querySelector('.lab-workflow-switch');
  const backToComposition = workflow.querySelector('[data-workspace-view="edit"]');
  const motion = workflow.querySelector('[data-workspace-view="motion"]');
  backToComposition.textContent = 'Voltar à composição';
  motion.textContent = 'Motion';
  menu.prepend(motion);
  backToComposition.addEventListener('click',()=>menuToggle.focus());
  const previewHeading = lab.querySelector('.lm-lab-preview-head > span');
  previewHeading.textContent = 'Prévia da página';
  get('labOpenDelivery').setAttribute('aria-label','Revisar e exportar');
  get('labOpenDelivery').replaceChildren('Exportar');
  get('labMotionPlayText').textContent = 'Animar texto';
  lab.querySelector('.lm-studio-help-label').textContent = 'Ajuda';

  const selectModule = (name) => {
    more.open = false;
    inspector.dataset.mesaModule = name;
    video.setAttribute('aria-pressed',String(name === 'video'));
    if (name === 'video') image.setAttribute('aria-pressed','false');
    videoControls.hidden = name !== 'video';
    imageSources.hidden = name !== 'fundo';
    const title = mediaPanel.querySelector('.lm-inspector-panel-heading span');
    if (name === 'video' || name === 'fundo') title.textContent = name === 'video' ? 'Vídeo' : 'Imagem';
    for (const panel of [textPanel,mediaPanel]) {
      if (!panel.hidden) panel.scrollTop = 0;
    }
  };
  for (const button of index.querySelectorAll('[data-mobile-module]')) {
    button.addEventListener('click',()=>selectModule(button.dataset.mobileModule));
  }
  video.addEventListener('click',()=>{
    image.click();
    selectModule('video');
  });
  new host.MutationObserver(()=>{
    const native = inspector.dataset.mobileModule;
    if (native !== 'fundo' && native !== inspector.dataset.mesaModule) selectModule(native);
    if (native === 'fundo' && inspector.dataset.mesaModule === 'video') image.setAttribute('aria-pressed','false');
  }).observe(inspector,{attributes:true,attributeFilter:['data-mobile-module']});
  new host.MutationObserver(()=>{
    if (inspector.dataset.mesaModule === 'video' && image.getAttribute('aria-pressed') === 'true') {
      image.setAttribute('aria-pressed','false');
    }
  }).observe(image,{attributes:true,attributeFilter:['aria-pressed']});

  index.addEventListener('keydown',event=>{
    const choices = [text,image,video];
    const current = choices.indexOf(event.target);
    if (current < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 :
      (current + (event.key === 'ArrowLeft' ? 2 : 1)) % choices.length;
    choices[next].focus();
    choices[next].click();
  });
  menu.addEventListener('click',event=>{
    const button = event.target.closest('button:not(:disabled)');
    if (!button) return;
    more.open = false;
    if (button === motion) backToComposition.focus();
    else if (!doc.activeElement?.closest('dialog[open]')) menuToggle.focus();
  });
  function positionMenu() {
    if (!more.open) return;
    const anchor = menuToggle.getBoundingClientRect();
    const top = Math.max(8,Math.min(anchor.bottom + 5,host.innerHeight - menu.offsetHeight - 8));
    more.style.setProperty('--lm-more-top',top+'px');
    more.style.setProperty('--lm-more-right',Math.max(8,host.innerWidth - anchor.right)+'px');
  }
  more.addEventListener('toggle',()=>host.requestAnimationFrame(positionMenu));
  host.addEventListener('resize',positionMenu);
  host.matchMedia('(max-width: 1180px)').addEventListener('change',()=>{ more.open = false; });
  doc.addEventListener('pointerdown',event=>{
    if (more.open && !more.contains(event.target)) more.open = false;
  });
  doc.addEventListener('keydown',event=>{
    if (event.key !== 'Escape' || event.defaultPrevented ||
        doc.querySelector('dialog[open]') || doc.body.classList.contains('lm-acervo-open')) return;
    const details = more.open ? more : event.target.closest('.mesa-compor-adjust[open]');
    if (!details) return;
    event.preventDefault();
    details.open = false;
    details.querySelector('summary').focus();
  });

  for (const name of ['mesa-controls','mesa-compor']) {
    const sheet = make('link');
    sheet.rel = 'stylesheet';
    sheet.href = '/mesa-unificada/'+name+'.css';
    doc.head.append(sheet);
  }
  library.classList.add('mesa-compor-media-settings');
  doc.body.dataset.mesaCompor = '';
  text.click();
}
