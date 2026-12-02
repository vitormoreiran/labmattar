import {resizePane} from './mesa-pane-resize.mjs';
import {formatRatioFor} from '../composicao-document.mjs';

export function installMesaCompor(host,closeInspector) {
  const doc = host.document;
  const get = id => doc.getElementById(id);
  const lab = get('laboratorio');
  const inspector = lab.querySelector('.lm-lab-inspector');
  const index = inspector.querySelector('.lm-composition-module-index');
  const more = index.querySelector('.lm-studio-secondary');
  const menu = more.querySelector('.lm-studio-secondary-tools');
  const nativeModule = name => index.querySelector('[data-mobile-module="'+name+'"]');

  function make(tag, label, className) {
    const element = doc.createElement(tag);
    if (label) element.textContent = label;
    if (className) element.className = className;
    return element;
  }
  function disclosure(label, content, group) {
    const details = make('details', '', 'mesa-compor-adjust');
    if (group) details.name = 'mesa-compor-'+group;
    details.append(make('summary',label));
    if (content) details.append(content);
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
  function renameRange(id, key, label) {
    const field = get(id).closest('.lm-lab-field');
    field.querySelector('label[for="'+id+'"]').textContent = label;
    get('labPrecision-'+key)?.setAttribute('aria-label',label+' em porcentagem');
  }

  const text = nativeModule('texto');
  const image = nativeModule('fundo');
  const video = make('button','Vídeo');
  const page = make('button','Página');
  video.type = 'button';
  page.type = 'button';
  video.dataset.mesaVideo = '';
  page.dataset.mesaPage = '';
  const sections = {superficie:'Formato',m:'Símbolo M',assinatura:'Assinatura'};
  const pageButtons = new Map();
  const pageTools = make('div','','mesa-compor-page-tools');
  pageTools.id = 'mesa-compor-page-tools';
  pageTools.setAttribute('role','group');
  pageTools.setAttribute('aria-label','Ajustes da página');
  for (const [name,label] of Object.entries(sections)) {
    const control = make('button',label);
    control.type = 'button';
    pageButtons.set(name,control);
    pageTools.append(control);
  }
  menu.append(nativeModule('assinatura'),nativeModule('m'));
  more.hidden = true;
  index.prepend(text,image,video,page);
  index.setAttribute('role','group');
  index.setAttribute('aria-label','Áreas de composição');
  text.textContent = 'Texto';
  image.textContent = 'Imagem';
  image.dataset.mesaImage = '';
  text.setAttribute('aria-controls','labPanel-texto');
  image.setAttribute('aria-controls','labPanel-imagem');
  video.setAttribute('aria-controls','mesa-compor-video');
  page.setAttribute('aria-controls',pageTools.id);
  const surfacePanel = get('labPanel-pagina');
  const signaturePanel = get('labPanel-assinatura');
  const guides = surfacePanel.querySelector('[data-lab-more="pagina"]');
  delete guides.dataset.labMore;
  guides.removeAttribute('open');
  guides.classList.replace('lm-inspector-more','mesa-compor-adjust');
  guides.name = 'mesa-compor-page';
  guides.querySelector('summary').textContent = 'Guias de construção';
  guides.querySelector('.lm-inspector-extra').classList.remove('lm-inspector-extra');
  get('labFormatTitle').textContent = 'Proporção da página';
  const margin = get('labMargin');
  const marginField = margin.closest('.lm-lab-field');
  renameRange('labMargin','margin','Margem de leitura');
  const marginSection = make('section','','mesa-inspector-section mesa-page-margin');
  marginSection.append(marginField,make('p','Define o espaço entre o texto e as bordas da página.','mesa-inspector-note'));
  surfacePanel.querySelector('.lm-inspector-primary').before(marginSection);
  const signatureControls = signaturePanel.querySelector('.lm-signature-controls');
  const signaturePresets = signatureControls.querySelector('.lm-signature-presets-field');
  const cornerControls = make('div','','lm-lab-fields');
  cornerControls.append(...Array.from(signatureControls.children).filter(item=>item!==signaturePresets));
  signaturePresets.querySelector('p.detail').remove();
  get('labSignaturePresetsTitle').classList.add('mesa-compor-sr-only');
  const corners = disclosure('Cantos e escala',cornerControls,'page');
  signatureControls.append(disclosure('Modelos de assinatura',signaturePresets,'page'),corners);
  signatureControls.prepend(make('p','A assinatura vale para todas as páginas.','mesa-document-help'));

  const textPanel = get('labPanel-texto');
  const textSettings = textPanel.querySelector('.lm-inspector-primary');
  const textDisclosure = textPanel.querySelector('[data-lab-more="texto"]');
  // Keep the compositor's native bindings. In Montar, the artboard is the editor for this copy.
  delete textDisclosure.dataset.labMore;
  textDisclosure.hidden = true;
  textDisclosure.append(get('labBodyMode').closest('.lm-lab-field'),get('labEditDetail').closest('.lm-lab-field'));
  const textField = id => get(id).closest('.lm-lab-field');
  const font = textField('labType');
  const size = textField('labTitleScale');
  const ink = textField('labInkColor');
  const words = textField('labTitleWords');
  words.querySelector('.lm-lab-field-title').remove();
  words.querySelector('p').textContent = 'Selecione uma palavra para trocar sua fonte.';
  get('labTitleWordsReset').textContent = 'Restaurar fonte do título';
  const layout = make('div','','lm-lab-fields');
  get('labTypeTitle').textContent = 'Fonte do título';
  font.querySelector('[data-value="alternada"] .lm-ctrl-name').textContent = 'Alternada';
  const wordFonts = disclosure('Fonte por palavra',words);
  const textPosition = get('labTextPositionY');
  const positionField = textField('labTextPositionY');
  renameRange('labTextWidth','textWidth','Largura do bloco');
  renameRange('labTextPositionY','textPositionY','Posição vertical');
  positionField.querySelector('.lm-lab-range-scale').hidden = true;
  const align = make('div','','mesa-inspector-presets');
  align.setAttribute('role','group');
  align.setAttribute('aria-label','Posições do bloco de texto');
  const textPositions = [['Topo',0],['Centro',50],['Base',100]].map(([label,value])=>{
    const button = make('button',label);
    button.type = 'button';
    button.addEventListener('click',()=>{
      if(host.LabPages.isBusy())return;
      textPosition.value = value;
      textPosition.dispatchEvent(new host.Event('input',{bubbles:true}));
    });
    align.append(button);
    return {button,value};
  });
  positionField.querySelector('[data-lab-center]').hidden = true;
  positionField.append(align);
  const pageMargin = make('button','Ajustar margem da página','mesa-inspector-link');
  pageMargin.type = 'button';
  pageMargin.addEventListener('click',()=>{
    nativeModule('superficie').click();
    margin.focus();
  });
  layout.append(textField('labTextWidth'),positionField,pageMargin);
  const position = disclosure('Posição e largura',layout,'text');
  position.open = true;
  get('labInkColorTitle').classList.add('mesa-compor-sr-only');
  const color = disclosure('Cor do texto',ink,'text');
  const typography = make('div','','lm-lab-fields mesa-text-style');
  typography.append(font,size,wordFonts);
  const titleStyle = disclosure('Fonte e tamanho do título',typography,'text');

  const renderedTitle = get('labRenderedTitle');
  const renderedBody = get('labRenderedBody');
  const writing = make('div','','mesa-text-writing');
  const writeActions = make('div','','mesa-text-writing-actions');
  const editTitle = make('button','Editar título');
  const editBody = make('button','Adicionar texto');
  const hideBody = make('button','Ocultar corpo do texto','mesa-inspector-link');
  for(const [button,target] of [[editTitle,renderedTitle],[editBody,renderedBody],[hideBody,renderedBody]]){
    button.type = 'button';
    button.setAttribute('aria-controls',target.id);
  }
  function setBodyMode(value){
    const control = get('labBodyMode');
    if(control.value===value)return;
    control.value=value;
    control.dispatchEvent(new host.Event('change',{bubbles:true}));
  }
  function focusCopy(target){
    target.setAttribute('data-mesa-copy-focus','');
    target.focus();
    target.removeAttribute('data-mesa-copy-focus');
    host.getSelection()?.collapse(target,target.childNodes.length);
  }
  editTitle.onclick = ()=>{if(!host.LabPages.isBusy())focusCopy(renderedTitle);};
  editBody.onclick = ()=>{
    if(host.LabPages.isBusy())return;
    setBodyMode('visivel');
    focusCopy(renderedBody);
  };
  hideBody.onclick = ()=>{
    if(host.LabPages.isBusy())return;
    setBodyMode('oculto');
    editBody.focus();
  };
  writeActions.append(editTitle,editBody);
  writing.append(make('h3','Escrever na página','mesa-inspector-heading'),writeActions,hideBody);
  textSettings.before(writing,position,titleStyle,color);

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
  const fields = disclosure('Campos desta página',documentFields,'text');
  documentFields.querySelector('legend').className='mesa-compor-sr-only';
  textSettings.replaceWith(fields);

  const documentOptions = make('div','','mesa-document-inputs');
  const headerInput = labelledInput('Cabeçalho','mesa-document-header',100,documentOptions);
  const footerInput = labelledInput('Texto do rodapé','mesa-document-footer',100,documentOptions);
  const numberLabel = make('label','','mesa-document-number');
  const numberInput = make('input');
  numberInput.type = 'checkbox';
  numberLabel.append(numberInput,'Numeração automática');
  documentOptions.append(numberLabel);
  const documentSettings = disclosure('Cabeçalho e rodapé',documentOptions,'page');
  signatureControls.querySelector('.mesa-document-help').after(documentSettings);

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
    const bodyVisible = state.bodyMode==='visivel';
    for(const {button,value} of textPositions)button.setAttribute('aria-pressed',String(Number(textPosition.value)===value));
    editBody.textContent = state.body || entries.length ? (bodyVisible?'Editar texto':'Mostrar texto') : 'Adicionar texto';
    hideBody.hidden = !bodyVisible;
    documentSettings.hidden = state.format!=='a4'&&!state.signature.folio;
    fields.hidden = !entries.length;
    if (!entries.length)fields.open=false;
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
  const board = get('labArtboard');
  const gallery = mediaPanel.querySelector('.lab-gallery-tools');
  if(gallery){
    gallery.classList.add('mesa-compor-adjust','mesa-compor-image-gallery');
    gallery.name = 'mesa-compor-image';
    gallery.querySelector('summary').textContent = 'Imagens posicionadas na página';
  }
  const backdrop = mediaPanel.querySelector('[data-submodule="fundo"]');
  const library = get('labAcervo');
  const photo = get('labPhoto');
  const background = get('labBackground');
  const backgroundField = background.closest('.lm-lab-field');
  const backgroundChoices = backgroundField.querySelector('.lm-ctrl-choice-grid');
  const applyColor = backgroundChoices.querySelector('[data-value="color"]');
  const applyPhoto = backgroundChoices.querySelector('[data-value="photo"]');
  applyColor.textContent = 'Trocar fundo por cor';
  applyPhoto.textContent = 'Usar imagem de referência';
  library.hidden = true;
  backgroundField.hidden = true;
  lab.append(get('labAcervoDialog'));

  const imageLaunch = get('labAcervoLaunch');
  imageLaunch.addEventListener('click',()=>host.LabAcervo?.openPublic({kind:'image'}));
  const imageSources = actions(imageLaunch,get('labAcervoLocal'),'image');
  const mediaFeedback = get('labAcervoCurrent');
  mediaFeedback.textContent = '';
  mediaFeedback.setAttribute('role','status');
  const imageStatus = make('p','','mesa-media-current');
  const imageHeading = make('h3','Imagem de fundo','mesa-inspector-heading');
  const imageGroup = make('div','','mesa-media-group');
  imageGroup.append(imageHeading,imageStatus,imageSources);
  backdrop.prepend(imageGroup);

  const videoLaunch = get('labClipOpen');
  const videoControls = videoLaunch.closest('.lab-private-video-panel');
  const videoPanel = make('section','','lm-composition-module mesa-media-panel');
  videoPanel.id = 'mesa-compor-video';
  const videoGroup = make('div','','mesa-media-group');
  const videoSources = actions(videoLaunch,get('labClipLocal'),'video');
  const videoStatus = get('labBackgroundVideoStatus').parentElement;
  videoStatus.classList.add('mesa-media-current','mesa-compor-video-status');
  get('labBackgroundVideoRemove').textContent = 'Remover vídeo de fundo';
  videoGroup.append(make('h3','Vídeo de fundo','mesa-inspector-heading'),videoStatus,videoSources);
  videoPanel.append(videoGroup);
  const legacyControls = get('labClipSettings');
  legacyControls.querySelectorAll('.lab-workflow-helper:not([role])').forEach(item=>item.remove());
  const legacy = disclosure('Vídeos posicionados na página',legacyControls,'video');
  videoControls.hidden = true;

  const references = photo.closest('.lm-photo-library-field');
  references.querySelector('.lm-lab-field-title').classList.add('mesa-compor-sr-only');
  const referenceOptions = make('div','','lm-lab-fields');
  const referenceImages = disclosure('Imagens do Laboratório',referenceOptions,'image');
  const referenceChoices = make('div');
  referenceChoices.append(references);
  referenceOptions.append(applyPhoto,referenceChoices);
  const colorField = get('labColor').closest('.lm-lab-field');
  get('labColorTitle').classList.add('mesa-compor-sr-only');
  const colorOptions = make('div','','lm-lab-fields');
  colorOptions.append(applyColor,colorField);
  const backgroundColor = disclosure('Cor de fundo',colorOptions,'image');

  const framing = mediaPanel.querySelector('[data-lab-more="imagem"]');
  const focalPreview = get('labFocalPreview');
  const focus = focalPreview.closest('.lm-ctrl-focus-field');
  const focusHeading = focus.querySelector('.lm-help-label-inline');
  if(focusHeading)focusHeading.hidden = true;
  renameRange('labFocusX','focusX','Posição horizontal');
  renameRange('labFocusY','focusY','Posição vertical');
  const framingFields = make('div','','lm-lab-fields mesa-media-framing');
  const axes = make('div','','lm-lab-fields');
  axes.append(...framing.querySelector('.lm-lab-fields').children);
  const precision = disclosure('Ajustar pelos eixos',axes);
  focus.querySelector('.lm-ctrl-focus-label').textContent = 'Arraste para escolher o recorte';
  const center = make('button','Centralizar recorte','mesa-media-center');
  center.type = 'button';
  center.onclick = ()=>{
    for(const id of ['labFocusX','labFocusY']){
      const control=get(id);
      if(control.value==='50')continue;
      control.value='50';
      control.dispatchEvent(new host.Event('input',{bubbles:true}));
    }
  };
  framingFields.append(focus,center,precision);
  get('labPhotoContrastField').querySelector('label').textContent = 'Escurecimento para leitura';
  get('labPhotoEffectTitle').textContent = 'Acabamento';
  const toneFields = make('div','','lm-lab-fields');
  toneFields.append(get('labPhotoContrastField'),get('labPhotoEffects'));
  framing.remove();
  const photoFraming = disclosure('Enquadramento da imagem',null,'image');
  const videoFraming = disclosure('Enquadramento do vídeo',null,'video');
  const photoTone = disclosure('Tratamento da imagem',null,'image');
  const videoTone = disclosure('Tratamento do vídeo',null,'video');
  backdrop.append(photoFraming,photoTone,referenceImages,backgroundColor);
  photo.addEventListener('change',()=>{
    if (inspector.dataset.workspaceContext !== 'edit' || background.value === 'photo') return;
    background.value = 'photo';
    background.dispatchEvent(new host.Event('change',{bubbles:true}));
  });
  const frameField = get('labBackgroundFrameField');
  frameField.querySelector('label').textContent = 'Tempo do quadro';
  const stillFrame = disclosure('Quadro para PNG e PDF',frameField,'video');
  videoPanel.append(videoFraming,videoTone,stillFrame,legacy);
  let previousMedia = '';
  function syncMediaControls(){
    const hasVideo=board.dataset.videoBackground==='true';
    const hasImage=!hasVideo&&background.value==='photo';
    imageStatus.textContent=hasVideo?'Vídeo em uso nesta página':hasImage?photo.selectedOptions[0]?.textContent||'Imagem em uso':'Fundo de cor';
    imageLaunch.textContent=hasImage?'Trocar imagem':hasVideo?'Trocar por imagem':'Escolher imagem';
    videoLaunch.textContent=hasVideo?'Trocar vídeo':'Escolher vídeo';
    videoStatus.hidden=!hasVideo;
    photoFraming.hidden=photoTone.hidden=!hasImage;
    videoFraming.hidden=videoTone.hidden=stillFrame.hidden=!hasVideo;
    legacy.hidden=legacyControls.hidden;
    applyColor.hidden=background.value==='color';
    applyPhoto.hidden=hasImage;
    referenceChoices.hidden=!hasImage;
    const activeMedia = hasVideo?'video':hasImage?'image':'';
    if(activeMedia!==previousMedia){
      if(hasImage&&!referenceImages.open)photoFraming.open=true;
      if(hasVideo)videoFraming.open=true;
      previousMedia=activeMedia;
    }
    const [width,height]=formatRatioFor(board.dataset.format||'horizontal');
    focus.style.setProperty('--mesa-framing-ratio',width/height);
    focalPreview.setAttribute('aria-label',(hasVideo?'Enquadramento do vídeo':'Enquadramento da imagem')+' — use as setas ou arraste');
  }
  host.addEventListener('labmattar:composition-change',syncMediaControls);
  const mediaObserver=new MutationObserver(syncMediaControls);
  mediaObserver.observe(board,{attributeFilter:['data-video-background','data-format']});
  mediaObserver.observe(legacyControls,{attributeFilter:['hidden']});
  host.addEventListener('pagehide',()=>mediaObserver.disconnect(),{once:true});
  syncMediaControls();

  const workflow = inspector.querySelector('.lab-workflow-switch');
  const backToComposition = workflow.querySelector('[data-workspace-view="edit"]');
  const motion = workflow.querySelector('[data-workspace-view="motion"]');
  backToComposition.textContent = 'Voltar à composição';
  motion.textContent = 'Motion';
  pageTools.append(motion);
  backToComposition.addEventListener('click',()=>page.focus());
  const previewHeading = lab.querySelector('.lm-lab-preview-head > span');
  previewHeading.textContent = 'Prévia da página';
  get('labOpenDelivery').setAttribute('aria-label','Revisar e exportar');
  get('labOpenDelivery').replaceChildren('Exportar');
  get('labMotionPlayText').textContent = 'Animar texto';
  lab.querySelector('.lm-studio-help-label').textContent = 'Ajuda';
  const animate = get('labMotionPlay');
  animate.setAttribute('aria-label','Animar texto');
  const motionActions = make('div','','mesa-text-motion');
  motionActions.append(animate,get('labMotionStatus'));
  textPanel.append(disclosure('Animação do texto',motionActions,'text'));

  const scroll = make('div','','mesa-compor-scroll');
  scroll.id = 'mesa-compor-content';
  scroll.dataset.mesaInspectorScroll = '';
  const studyActions = make('div','','mesa-compor-study-actions');
  studyActions.append(get('labTourStudioHelp'),get('labReset'),get('labUndoReset'));
  const study = disclosure('Ações do estudo',studyActions,'page');
  surfacePanel.before(scroll);
  scroll.append(pageTools,textPanel,mediaPanel,videoPanel,surfacePanel,signaturePanel,study);
  const panels = {texto:textPanel,fundo:mediaPanel,video:videoPanel,m:mediaPanel,superficie:surfacePanel,construcao:surfacePanel,assinatura:signaturePanel};
  for (const [name,button] of pageButtons) {
    button.setAttribute('aria-controls',panels[name].id);
    button.addEventListener('click',()=>nativeModule(name).click());
  }
  let lastPageModule = 'superficie';
  let currentModule;
  let nativeModuleForVideo = false;
  function syncAdvanced() {
    const fine = (currentModule==='texto'&&(wordFonts.open||position.open)) ||
      (currentModule==='fundo'&&photoFraming.open) || (currentModule==='video'&&videoFraming.open) || currentModule==='m';
    inspector.classList.toggle('lm-studio-details',fine);
  }
  function selectModule(name) {
    if (!panels[name]) return;
    const changed = currentModule!==name;
    if (changed) {
      currentModule = name;
      scroll.scrollTop = 0;
      (name==='video'?videoFraming:photoFraming).append(framingFields);
      (name==='video'?videoTone:photoTone).append(toneFields);
      if(name==='video'||name==='fundo'){
        mediaFeedback.textContent = '';
        (name==='video'?videoGroup:imageGroup).append(mediaFeedback);
      }
    }
    const pageModule = name==='construcao' ? 'superficie' : name;
    const inPage = pageButtons.has(pageModule);
    if(inPage)lastPageModule = pageModule;
    inspector.dataset.mesaModule = name;
    for(const panel of new Set(Object.values(panels))){
      const active = panel===panels[name];
      panel.hidden = !active;
      panel.toggleAttribute('data-mesa-active',active);
    }
    for(const [button,active] of [[text,name==='texto'],[image,name==='fundo'],[video,name==='video'],[page,inPage]]){
      button.setAttribute('aria-pressed',String(active));
    }
    for(const [value,button] of pageButtons)button.setAttribute('aria-pressed',String(pageModule===value));
    pageTools.hidden = study.hidden = !inPage;
    if(name==='construcao')guides.open=true;
    syncAdvanced();
  }
  for (const button of index.querySelectorAll('[data-mobile-module]')) {
    button.addEventListener('click',()=>{
      if(!nativeModuleForVideo)selectModule(button.dataset.mobileModule);
    });
  }
  page.addEventListener('click',()=>nativeModule(lastPageModule).click());
  video.addEventListener('click',()=>{
    nativeModuleForVideo = true;
    image.click();
    nativeModuleForVideo = false;
    selectModule('video');
  });
  scroll.addEventListener('toggle',syncAdvanced,true);
  host.matchMedia('(max-width: 1180px)').addEventListener('change',()=>selectModule(currentModule));

  index.addEventListener('keydown',event=>{
    const choices = [text,image,video,page];
    const current = choices.indexOf(event.target);
    if (current < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length-1 :
      (current + (event.key === 'ArrowLeft' ? choices.length-1 : 1)) % choices.length;
    choices[next].focus();
    choices[next].click();
  });
  motion.addEventListener('click',()=>backToComposition.focus());
  doc.addEventListener('keydown',event=>{
    if (event.key !== 'Escape' || event.defaultPrevented ||
        doc.querySelector('dialog[open]') || doc.body.classList.contains('lm-acervo-open')) return;
    const details = event.target.closest('.mesa-compor-adjust[open]');
    if (!inspector.contains(event.target)) return;
    event.preventDefault();
    if (details) {
      details.open = false;
      details.querySelector('summary').focus();
    } else {
      closeInspector();
    }
  });

  for (const name of ['mesa-controls','mesa-compor']) {
    const sheet = make('link');
    sheet.rel = 'stylesheet';
    sheet.href = '/mesa-unificada/'+name+'.css?v=workbench';
    doc.head.append(sheet);
  }
  doc.body.dataset.mesaCompor = '';
  const themeRoot = document.documentElement;
  const syncTheme = () => {
    doc.documentElement.dataset.mesaTheme = themeRoot.dataset.mesaTheme || 'light';
  };
  const themeObserver = new MutationObserver(syncTheme);
  themeObserver.observe(themeRoot, { attributeFilter:['data-mesa-theme'] });
  host.addEventListener('pagehide', () => themeObserver.disconnect(), { once:true });
  syncTheme();
  const splitter=make('div','','mesa-pane-resize');
  splitter.tabIndex=0;
  splitter.setAttribute('role','separator');
  splitter.setAttribute('aria-label','Largura do inspetor');
  splitter.setAttribute('aria-orientation','vertical');
  inspector.id ||= 'mesa-properties';
  splitter.setAttribute('aria-controls',inspector.id);
  inspector.prepend(splitter);
  resizePane(splitter,{
    key:'labmattar-inspector-width',initial:host.innerWidth<900?244:304,min:244,max:()=>Math.max(244,Math.min(470,host.innerWidth-360)),direction:-1,
    apply:width=>lab.style.setProperty('--mesa-inspector-width',width+'px'),
  });
  host.dispatchEvent(new host.Event('resize'));
  text.click();
  return {
    showInspector(show){
      doc.body.toggleAttribute('data-mesa-properties-hidden',!show);
      host.dispatchEvent(new host.Event('resize'));
      if (show) {
        const active = [text,image,video,page].find(button=>button.getAttribute('aria-pressed')==='true');
        const entry = backToComposition.getClientRects().length ? backToComposition : active;
        entry?.focus({preventScroll:true});
      }
    },
  };
}
