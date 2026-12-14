import {resizePane} from './mesa-pane-resize.mjs';
import {formatRatioFor} from '../composicao-document.mjs';
import {imageNotchPath} from '../lab-gallery-model.mjs';

export function installMesaCompor(host,setInspectorOpen) {
  const doc = host.document;
  const get = id => doc.getElementById(id);
  const lab = get('laboratorio');
  const board = get('labArtboard');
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
  function button(label, className, click) {
    const control = make('button',label,className);
    control.type = 'button';
    control.addEventListener('click',click);
    return control;
  }
  function navigateOptions(row, previous, next, activate=false) {
    row.addEventListener('keydown',event=>{
      const choices = Array.from(row.children);
      const current = choices.indexOf(event.target);
      if(current<0||![previous,next,'Home','End'].includes(event.key))return;
      event.preventDefault();
      const offset = event.key===previous?-1:1;
      const target = event.key==='Home'?choices[0]:event.key==='End'?choices.at(-1):choices[(current+offset+choices.length)%choices.length];
      target.focus();
      if(activate)target.click();
    });
  }
  function switcher(label, choices, select) {
    const row = make('div','','mesa-flow-switch');
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    for (const [value,name] of choices) {
      const item = button(name,'',()=>select(value));
      item.dataset.choice = value;
      row.append(item);
    }
    navigateOptions(row,'ArrowLeft','ArrowRight',true);
    return row;
  }
  function markChoice(row,value) {
    for(const item of row.children)item.setAttribute('aria-pressed',String(item.dataset.choice===value));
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

  const image = nativeModule('fundo');
  const sections = {superficie:'Formato',m:'Símbolo M',assinatura:'Assinatura'};
  const pageButtons = new Map();
  const pageTools = make('div','','mesa-flow-switch');
  pageTools.id = 'mesa-compor-page-tools';
  pageTools.setAttribute('role','group');
  pageTools.setAttribute('aria-label','Ajustes da página');
  for (const [name,label] of Object.entries(sections)) {
    const control = make('button',label);
    control.type = 'button';
    pageButtons.set(name,control);
    pageTools.append(control);
  }
  navigateOptions(pageTools,'ArrowLeft','ArrowRight',true);
  menu.append(nativeModule('assinatura'),nativeModule('m'));
  more.hidden = true;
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
  surfacePanel.querySelector('[aria-labelledby="labFormatTitle"]').classList.add('mesa-page-options');
  get('labMargin').closest('.lm-lab-field').hidden = true;
  const signatureControls = signaturePanel.querySelector('.lm-signature-controls');
  const signaturePresets = signatureControls.querySelector('.lm-signature-presets-field');
  const cornerControls = make('div','','lm-lab-fields');
  cornerControls.append(...Array.from(signatureControls.children).filter(item=>item!==signaturePresets));
  signaturePresets.querySelector('p.detail').remove();
  get('labSignaturePresetsTitle').classList.add('mesa-compor-sr-only');
  cornerControls.querySelector('#labSignaturePositionTitle').textContent = 'Editar canto';
  cornerControls.querySelector('label[for=labSignatureScale]').textContent = 'Escala dos símbolos no documento';
  const signatureModels = disclosure('Modelos de assinatura',signaturePresets);
  signatureControls.append(signatureModels,cornerControls);
  signatureControls.prepend(make('p','Os ajustes de assinatura valem para todas as páginas.','mesa-document-help'));
  const showSignature=make('input');
  showSignature.type='checkbox';
  const showSignatureLabel=make('label','','mesa-document-number');
  showSignatureLabel.append(showSignature,doc.createTextNode('Mostrar assinatura nesta página'));
  signatureControls.prepend(showSignatureLabel);
  showSignature.addEventListener('change',()=>host.LabProductionBridge.setSignatureVisible(showSignature.checked));
  function selectOccupiedCorner(){
    const map = signatureControls.querySelector('.lm-signature-map');
    const active = map.querySelector('[aria-pressed="true"]');
    if(active?.dataset.empty!=='true')return;
    map.querySelector('[data-empty="false"]:not(:disabled)')?.click();
  }
  signaturePresets.addEventListener('click',event=>{
    if(!event.target.closest('[data-signature-preset]'))return;
    selectOccupiedCorner();
    signatureModels.open=false;
    signatureControls.querySelector('[data-signature-corner][aria-pressed="true"]')?.focus({preventScroll:true});
  });

  const textPanel = get('labPanel-texto');
  const textSettings = textPanel.querySelector('.lm-inspector-primary');
  const textDisclosure = textPanel.querySelector('[data-lab-more="texto"]');
  // Keep the compositor's native bindings. In Montar, the artboard is the editor for this copy.
  delete textDisclosure.dataset.labMore;
  textDisclosure.hidden = true;
  textDisclosure.append(get('labBodyMode').closest('.lm-lab-field'),get('labEditDetail').closest('.lm-lab-field'));
  const textField = id => get(id).closest('.lm-lab-field');
  const font = textField('labType');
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
  textDisclosure.append(textField('labTitleScale'),textField('labTextWidth'));
  renameRange('labTextPositionY','textPositionY','Posição vertical');
  positionField.querySelector('.lm-lab-range-scale').hidden = true;
  const align = make('div','','mesa-inspector-presets');
  align.setAttribute('role','group');
  align.setAttribute('aria-label','Posições do bloco de texto');
  function setTextPosition(value){
    if(host.LabPages.isBusy())return;
    textPosition.value = String(value);
    textPosition.dispatchEvent(new host.Event('input',{bubbles:true}));
  }
  const textPositions = [['Topo',0],['Centro',50],['Base',100]].map(([label,value])=>{
    const button = make('button',label);
    button.type = 'button';
    button.addEventListener('click',()=>setTextPosition(value));
    align.append(button);
    return {button,value};
  });
  positionField.querySelector('[data-lab-center]').hidden = true;
  positionField.append(align);
  layout.append(positionField);
  get('labInkColorTitle').textContent='Cor do texto';
  const typography = make('div','','lm-lab-fields mesa-text-style');
  typography.append(font,wordFonts);

  const rulerFields = make('div','','lm-lab-fields');
  const rulerSizes=make('div','','mesa-ruler-sizes');
  function rulerInput(container,label,min,max){
    const row=make('label','','lm-lab-field');
    const input=make('input');
    Object.assign(input,{type:'number',min:String(min),max:String(max),step:'any',required:true});
    row.append(make('span',label),input);
    container.append(row);
    return input;
  }
  const rulerInputs={
    inset:rulerInput(rulerFields,'Margem da apresentação (%)',4,16),
    width:rulerInput(rulerFields,'Largura da caixa de texto (%)',40,100),
    scale:rulerInput(rulerSizes,'Título (%)',70,140),
    subtitle:rulerInput(rulerSizes,'Subtítulo (%)',70,140),
    body:rulerInput(rulerSizes,'Corpo (%)',70,140),
    detail:rulerInput(rulerSizes,'Detalhe (%)',70,140),
  };
  const alignmentField=make('label','','lm-lab-field');
  const rulerAlignment=make('select');
  rulerAlignment.add(new host.Option('À esquerda','left'));
  rulerAlignment.add(new host.Option('Centralizado','center'));
  alignmentField.append(make('span','Alinhamento do texto'),rulerAlignment);
  const signatureField=make('label','','lm-lab-field');
  const rulerSignature=make('select');
  const corners = {tl:'Superior esquerdo',tr:'Superior direito',bl:'Inferior esquerdo',br:'Inferior direito'};
  rulerSignature.add(new host.Option('Sem marca na assinatura',''));
  for(const [value,label] of Object.entries(corners))rulerSignature.add(new host.Option(label,value));
  signatureField.append(make('span','Alinhamento da assinatura'),rulerSignature);
  rulerFields.append(alignmentField,make('p','Tamanhos relativos à tipografia do Manual.','mesa-inspector-note'),rulerSizes,signatureField);
  const rulerStatus=make('output');
  rulerStatus.setAttribute('role','status');
  let applyingRuler=false,lastRulerValues='';
  rulerFields.append(button('Aplicar a toda a apresentação','mesa-flow-primary',async()=>{
    if(applyingRuler||host.LabPages.isBusy()||!Object.values(rulerInputs).every(input=>input.reportValidity()))return;
    applyingRuler=true;
    rulerStatus.textContent='Aplicando a régua…';
    try{
      const {inset,width,scale,subtitle,body,detail}=Object.fromEntries(Object.entries(rulerInputs).map(([key,input])=>[key,input.valueAsNumber]));
      const ruler={inset,width,scale,roleScales:{subtitle,body,detail},alignment:rulerAlignment.value,signatureCorner:rulerSignature.value};
      if(await host.LabPages.applyReadingRuler(ruler))rulerStatus.textContent='Régua aplicada a todas as páginas.';
    }catch(error){rulerStatus.textContent=error.message;}
    finally{applyingRuler=false;syncDocumentControls();}
  }),rulerStatus);
  const rulerSettings=disclosure('Régua da apresentação',rulerFields);
  rulerSettings.id='mesa-reading-ruler';

  const renderedTitle = get('labRenderedTitle');
  const renderedBody = get('labRenderedBody');
  const subtitleInput = get('labSubtitleInput');
  const copyBox=get('labCopy');
  const dragCopy=make('button','↕','mesa-copy-drag');
  dragCopy.type='button';
  dragCopy.setAttribute('aria-label','Mover bloco de texto na vertical');
  dragCopy.title='Arraste na vertical ou use as setas ↑ ↓';
  copyBox.append(dragCopy);
  const dragGuides=make('div','','mesa-copy-vertical-guides');
  dragGuides.hidden=true;
  dragGuides.setAttribute('aria-hidden','true');
  board.append(dragGuides);
  dragCopy.addEventListener('keydown',event=>{
    if(!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const step=(event.key==='ArrowUp'?-1:1)*(event.shiftKey?5:1);
    setTextPosition(Math.min(100,Math.max(0,Number(textPosition.value)+step)));
  });
  dragCopy.addEventListener('pointerdown',event=>{
    if(event.button!==0||!event.isPrimary||host.LabPages.isBusy())return;
    event.preventDefault();
    const canvas=board.getBoundingClientRect(),box=copyBox.getBoundingClientRect();
    const zoom=canvas.width/board.offsetWidth;
    const travel=(get('labReading').clientHeight-copyBox.offsetHeight)*zoom;
    if(travel<=0)return;
    const start=Number(textPosition.value),startY=event.clientY,pointer=event.pointerId;
    let value=start;
    dragCopy.setPointerCapture(pointer);
    board.setAttribute('data-mesa-dragging-copy','');
    Object.assign(dragGuides.style,{left:(box.left-canvas.left)/zoom+'px',width:box.width/zoom+'px',
      top:(box.top-canvas.top-travel*start/100)/zoom+'px',height:(box.height+travel)/zoom+'px'});
    dragGuides.hidden=false;
    function move(event){
      if(event.pointerId!==pointer)return;
      const proposed=Math.max(0,Math.min(100,start+(event.clientY-startY)*100/travel));
      value=Math.round([0,50,100].find(snap=>Math.abs(snap-proposed)*travel/100<=7)??proposed);
      host.LabProductionBridge.previewReading(value);
    }
    function end(event){
      if(event.pointerId!==pointer)return;
      dragCopy.removeEventListener('pointermove',move);
      for(const name of ['pointerup','pointercancel','lostpointercapture'])dragCopy.removeEventListener(name,end);
      board.removeAttribute('data-mesa-dragging-copy');
      dragGuides.hidden=true;
      if(event.type==='pointerup'&&value!==start)setTextPosition(value);
      else host.LabProductionBridge.previewReading(start);
    }
    dragCopy.addEventListener('pointermove',move);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])dragCopy.addEventListener(name,end);
  });
  const editTitle = make('button','Editar título','mesa-flow-primary');
  const editBody = make('button','Adicionar texto','mesa-flow-primary');
  editBody.id = 'mesa-edit-body';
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
  const titlePane = make('div','','mesa-flow-pane');
  const subtitlePane = make('div','','mesa-flow-pane');
  const bodyPane = make('div','','mesa-flow-pane');
  const detailPane = make('div','','mesa-flow-pane');
  const blockPane = make('div','','mesa-flow-pane');
  const copyPanes = {title:titlePane,subtitle:subtitlePane,body:bodyPane,detail:detailPane};
  const copyTools = switcher('Papéis do texto',[['title','Título'],['subtitle','Subtítulo'],['body','Corpo'],['detail','Detalhe']],view=>{
    showCopy(view);
    scroll.scrollTop=0;
    syncAdvanced();
  });
  copyTools.id='mesa-text-roles';
  for(const control of copyTools.children){
    const pane=copyPanes[control.dataset.choice];
    pane.id='mesa-text-'+control.dataset.choice;
    control.setAttribute('aria-controls',pane.id);
  }
  function showCopy(view) {
    for(const [name,panel] of Object.entries(copyPanes)) panel.hidden=name!==view;
    markChoice(copyTools,view);
  }
  const removeSubtitle = button('Remover subtítulo','mesa-inspector-link',()=>{
    if(host.LabPages.isBusy())return;
    subtitleInput.value='';
    subtitleInput.dispatchEvent(new host.Event('input',{bubbles:true}));
    subtitleInput.focus();
  });
  titlePane.append(editTitle,typography);
  subtitlePane.append(textField('labSubtitleInput'),removeSubtitle);
  const bodyColumnsField = textField('labBodyColumns');
  bodyPane.append(editBody,bodyColumnsField,hideBody);
  blockPane.append(layout,ink);
  const blockSettings = disclosure('Ajustes do bloco',blockPane);
  textSettings.replaceWith(copyTools,titlePane,subtitlePane,bodyPane,detailPane,blockSettings);
  showCopy('title');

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
  bodyPane.append(fields);

  const documentOptions = make('div','','mesa-document-inputs');
  const headerInput = labelledInput('Cabeçalho','mesa-document-header',100,documentOptions);
  const footerInput = labelledInput('Texto do rodapé','mesa-document-footer',100,documentOptions);
  const numberLabel = make('label','','mesa-document-number');
  const numberInput = make('input');
  numberInput.type = 'checkbox';
  numberLabel.append(numberInput,'Numeração automática');
  documentOptions.append(numberLabel);
  const documentSettings = disclosure('Cabeçalho e rodapé',documentOptions,'page');
  documentSettings.id='mesa-document-details';
  documentOptions.prepend(make('p','Estes ajustes valem para todas as páginas.','mesa-document-help'));
  const documentLink = button('Editar cabeçalho e rodapé','mesa-inspector-link',()=>{
    openTextRole('detail');
    documentSettings.open=true;
    documentSettings.querySelector('summary').focus();
  });
  signatureControls.querySelector('.mesa-document-help').after(documentLink);
  const signatureLink = button('Identificações da assinatura','mesa-inspector-link',()=>{
    nativeModule('assinatura').click();
    signatureControls.querySelector('[data-signature-corner][aria-pressed="true"]')?.focus();
  });
  const galleryLink = button('Legendas das imagens','mesa-inspector-link',()=>{
    selectModule('images');
    const active=galleryList.querySelector('[data-mesa-image-selected] input')||galleryList.querySelector('input');
    active?.focus();
  });
  const caption = get('labMCaption');
  const captionField = caption.closest('.lm-lab-field');
  captionField.querySelector('label').textContent='Legenda do M';
  const captionLink = button('Editar legenda do M','mesa-inspector-link',()=>{
    openTextRole('detail');
    caption.focus();
  });
  captionField.before(captionLink);
  const readingDetail=labelledInput('Detalhe acima do título','mesa-reading-detail',80,detailPane);
  readingDetail.addEventListener('input',()=>host.LabProductionBridge.updateReadingDetail(readingDetail.value));
  detailPane.append(captionField,galleryLink,documentSettings,signatureLink);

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
    showSignature.checked=state.hideSignature!==true;
    const entries = state.bodyFields || [];
    const bodyVisible = state.bodyMode==='visivel';
    dragCopy.hidden=!(state.title.trim()||state.subtitle?.trim()||state.readingDetail||bodyVisible&&(state.body.trim()||entries.length));
    if(doc.activeElement!==readingDetail)readingDetail.value=state.readingDetail??'';
    if(!applyingRuler){
      const ruler=host.LabPages.rulerControls();
      const key=JSON.stringify(ruler);
      if(key!==lastRulerValues){
        for(const [name,input] of Object.entries(rulerInputs))input.value=String(ruler[name]??ruler.roleScales[name]);
        rulerAlignment.value=ruler.alignment;
        rulerSignature.value=ruler.signatureCorner;
        rulerSignature.disabled=!ruler.signatureCorner;
        rulerSignature.options[0].hidden=Boolean(ruler.signatureCorner);
        rulerSignature.querySelector('option[value="br"]').disabled=ruler.folio;
        lastRulerValues=key;
      }
    }
    bodyColumnsField.hidden = !bodyVisible || !state.body.trim();
    for(const {button,value} of textPositions)button.setAttribute('aria-pressed',String(Number(textPosition.value)===value));
    editBody.textContent = state.body || entries.length ? (bodyVisible?'Editar texto':'Mostrar texto') : 'Adicionar texto';
    hideBody.hidden = !bodyVisible;
    removeSubtitle.hidden = !state.subtitle;
    captionField.hidden = state.mContent==='off'||state.mPresentation!=='elemento';
    documentLink.hidden = documentSettings.hidden = state.format!=='a4'&&!state.signature.folio;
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

  const mediaPanel = get('labPanel-imagem');
  const signatureLayer = get('labSignatureLayer');
  const guideLayer = make('div','','mesa-signature-guides');
  guideLayer.setAttribute('aria-hidden','true');
  board.append(guideLayer);
  const guideToggle = make('input');
  guideToggle.type='checkbox';
  const guideLabel = make('label','','mesa-document-number');
  guideLabel.append(guideToggle,doc.createTextNode('Mostrar área de proteção do M'));
  const guideNote = make('p','O módulo X equivale à profundidade do entalhe superior.','mesa-document-help');
  const guideControls = make('div','','mesa-signature-guide-controls');
  guideControls.append(guideLabel,guideNote);
  cornerControls.append(guideControls);
  function drawSignatureGuides(){
    const marks = [...signatureLayer.querySelectorAll('img[src="/identidade/M.svg"]')];
    guideControls.hidden=!marks.length;
    guideLayer.replaceChildren();
    if(!guideToggle.checked||!marks.length)return;
    const area=board.getBoundingClientRect();
    if(!area.width||!area.height)return;
    const xScale=board.offsetWidth/area.width,yScale=board.offsetHeight/area.height;
    for(const mark of marks){
      const box=mark.getBoundingClientRect();
      if(!box.width||!box.height)continue;
      // Módulo X no vetor canônico (viewBox 822 × 627).
      const clearance=box.height*147.67225/627;
      const edge=make('div','','mesa-signature-clearance');
      Object.assign(edge.style,{
        left:(box.left-area.left-clearance)*xScale+'px',
        top:(box.top-area.top-clearance)*yScale+'px',
        width:(box.width+2*clearance)*xScale+'px',
        height:(box.height+2*clearance)*yScale+'px',
      });
      guideLayer.append(edge);
    }
  }
  guideToggle.addEventListener('change',drawSignatureGuides);
  signatureLayer.addEventListener('load',drawSignatureGuides,true);
  const signatureObserver=new MutationObserver(drawSignatureGuides);
  const guideObserver=new ResizeObserver(drawSignatureGuides);
  signatureObserver.observe(signatureLayer,{childList:true});
  guideObserver.observe(board);
  host.addEventListener('pagehide',()=>{
    signatureObserver.disconnect();
    guideObserver.disconnect();
  },{once:true});

  const cornerButtons=[...cornerControls.querySelectorAll('[data-signature-corner]')];
  const activeCorner=()=>cornerButtons.find(control=>control.getAttribute('aria-pressed')==='true')?.dataset.signatureCorner;
  const destination=make('select');
  destination.id='mesa-signature-destination';
  destination.append(new host.Option('Escolha um canto',''));
  for(const [value,label] of Object.entries(corners))destination.append(new host.Option(label,value));
  const moveLabel=make('label','Destino');
  moveLabel.htmlFor=destination.id;
  const moveFields=make('div','','lm-lab-fields');
  const moveAction=button('Mover','mesa-flow-primary',()=>{
    if(host.LabPages.isBusy()||moveAction.disabled)return;
    const from=activeCorner(),to=destination.value;
    updateSignature(signature=>{
      const {slots}=signature;
      [slots[from],slots[to]]=[slots[to],slots[from]];
      signature.preset='custom';
    });
    destination.value='';
    const next=cornerButtons.find(control=>control.dataset.signatureCorner===to);
    next.click();
    next.focus({preventScroll:true});
  });
  moveFields.append(moveLabel,destination,moveAction);
  const moveSettings=disclosure('Mover assinatura',moveFields);
  cornerControls.append(moveSettings);
  function syncSignatureMove(){
    const from=activeCorner();
    const {slots,folio}=host.LabSignatureBridge.get();
    moveSettings.hidden=!from||slots[from].kind==='none';
    for(const option of [...destination.options].slice(1)){
      const occupied=slots[option.value].kind!=='none';
      const numbered=option.value==='br'&&folio;
      option.disabled=option.value===from||Boolean(numbered);
      option.textContent=corners[option.value]+(numbered?' · Numeração':occupied?' · Ocupado':'');
    }
    if(destination.selectedOptions[0]?.disabled)destination.value='';
    moveAction.disabled=moveSettings.hidden||!destination.value;
    moveAction.textContent=slots[destination.value]?.kind&&slots[destination.value].kind!=='none'?'Trocar cantos':'Mover';
  }
  for(const control of cornerButtons)control.addEventListener('click',()=>{
    destination.value='';
    syncSignatureMove();
  });
  destination.addEventListener('change',syncSignatureMove);
  host.addEventListener('labmattar:composition-change',syncSignatureMove);
  syncSignatureMove();
  const mOptions = get('labMPresentationField').querySelector('.lm-lab-m-application-grid');
  mOptions.setAttribute('aria-label','Aplicação do M na página');
  mOptions.classList.add('mesa-page-options','mesa-m-options');
  const mLabels={elemento:'M integral',completo:'M expandido',off:'Sem M'};
  for(const control of mOptions.querySelectorAll('button[data-lab-choice]')){
    const value=control.dataset.value;
    const label=control.querySelector('.lm-ctrl-name')||control.appendChild(make('span','','lm-ctrl-name'));
    label.textContent=mLabels[value];
    const sample=make('span','','mesa-m-sample');
    sample.setAttribute('aria-hidden','true');
    if(value==='elemento'){
      const shape=make('img');shape.src='/identidade/M.svg';shape.alt='';sample.append(shape);
    }else if(value==='completo'){
      const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 60 30');
      const path=doc.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d',imageNotchPath(60,30));path.setAttribute('fill-rule','evenodd');path.setAttribute('fill','currentColor');
      svg.append(path);sample.append(svg);
    }
    control.prepend(sample);
  }
  mOptions.querySelector('[data-value="off"]').after(mOptions.querySelector('[data-value="elemento"]'),mOptions.querySelector('[data-value="completo"]'));
  const imagePanel = make('section','','lm-composition-module');
  imagePanel.id = 'mesa-page-images';
  const gallery = mediaPanel.querySelector('.lab-gallery-tools');
  if(gallery){
    gallery.open = true;
    gallery.querySelector('summary').hidden = true;
    imagePanel.append(gallery);
  }
  const backdrop = mediaPanel.querySelector('[data-submodule="fundo"]');
  const library = get('labAcervo');
  const photo = get('labPhoto');
  const background = get('labBackground');
  const backgroundField = background.closest('.lm-lab-field');
  const backgroundChoices = backgroundField.querySelector('.lm-ctrl-choice-grid');
  const applyColor = backgroundChoices.querySelector('[data-value="color"]');
  applyColor.textContent = 'Trocar fundo por cor';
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
  const imageGroup = make('div','','mesa-media-group');
  imageGroup.append(imageStatus,imageSources);
  backdrop.prepend(imageGroup);

  const videoLaunch = get('labClipOpen');
  const videoControls = videoLaunch.closest('.lab-private-video-panel');
  const videoPanel = make('section','','lm-composition-module mesa-media-panel');
  videoPanel.id = 'mesa-compor-video';
  const videoGroup = make('div','','mesa-media-group');
  const videoLocal = get('labClipLocal');
  const videoSources = actions(videoLaunch,videoLocal,'video');
  const videoStatus = get('labBackgroundVideoStatus').parentElement;
  videoStatus.classList.add('mesa-media-current','mesa-compor-video-status');
  get('labBackgroundVideoRemove').textContent = 'Remover vídeo de fundo';
  videoLocal.textContent = 'Enviar do computador';
  videoGroup.append(videoStatus,videoSources);
  videoPanel.append(videoGroup);
  const clipSettings = get('labClipSettings');
  clipSettings.querySelectorAll('.lab-workflow-helper:not([role])').forEach(item=>item.remove());
  const pageVideo = make('section','','lm-composition-module mesa-media-panel');
  pageVideo.id = 'mesa-compor-clips';
  const pageVideoSources = make('div','','mesa-compor-sources');
  const clipPageId=()=>host.LabPages.snapshot().currentPageId;
  pageVideoSources.append(
    button('Escolher do acervo','',()=>host.LabAcervo?.openPublic({kind:'video',clipPageId:clipPageId()})),
    button('Enviar do computador','',()=>host.LabAcervo?.chooseLocal('video',clipPageId()))
  );
  pageVideo.append(pageVideoSources,clipSettings);
  videoLocal.setAttribute('aria-label','Adicionar vídeo de fundo do computador');
  videoControls.hidden = true;

  const references = photo.closest('.lm-photo-library-field');
  const referenceLabel = get('labPhotoTitle');
  referenceLabel.textContent = 'Fotos disponíveis';
  referenceLabel.classList.add('mesa-compor-sr-only');
  const referenceImages = disclosure('Fotos disponíveis',references,'image');
  let selectingReference = false;
  references.addEventListener('click',event=>{
    if(!event.target.closest('[data-lab-choice="photo"]'))return;
    selectingReference = true;
    host.setTimeout(()=>{selectingReference=false;},0);
  },true);
  const colorField = get('labColor').closest('.lm-lab-field');
  get('labColorTitle').classList.add('mesa-compor-sr-only');
  const colorOptions = make('div','','lm-lab-fields');
  colorOptions.append(applyColor,colorField);
  const colorPanel = make('section','','lm-composition-module');
  colorPanel.id = 'mesa-compor-color';
  colorPanel.append(colorOptions);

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
  const framingActions = make('div','','mesa-framing-actions');
  framingActions.append(make('span','Arraste na prévia','mesa-framing-hint'),center);
  framingFields.append(focus,framingActions,precision);
  const photoZoomField = make('label','','mesa-photo-zoom');
  const photoZoom = make('input');
  photoZoom.type='range';photoZoom.min='100';photoZoom.max='200';
  const photoZoomValue = make('output');
  photoZoomField.append(make('span','Ampliação do recorte'),photoZoomValue,photoZoom);
  photoZoom.oninput = ()=>host.LabProductionBridge.updatePhotoZoom(Number(photoZoom.value));
  framingActions.after(photoZoomField);
  get('labPhotoContrastField').querySelector('label').textContent = 'Escurecimento para leitura';
  get('labPhotoEffectTitle').textContent = 'Acabamento';
  const photoEffects = get('labPhotoEffects');
  const effectChoices = photoEffects.querySelector('[aria-labelledby="labPhotoEffectTitle"]');
  effectChoices.querySelector('[data-value="glass"]').remove();
  effectChoices.classList.replace('lm-ctrl-columns-3','lm-ctrl-columns-2');
  // Keep the saved value available to the editor when restoring an older page.
  const savedGlass = get('labPhotoEffect').querySelector('option[value="glass"]');
  savedGlass.disabled = true;
  savedGlass.hidden = true;
  const effectHelp = get('labHelp-labPhotoEffect')?.querySelector('.lm-help-popover-effect');
  if (effectHelp) effectHelp.textContent = 'Padrão mantém a aparência da fotografia. Desfoque reduz a nitidez e preserva as cores.';
  const toneFields = make('div','','lm-lab-fields');
  toneFields.append(get('labPhotoContrastField'),photoEffects);
  framing.remove();
  const photoFraming = disclosure('Enquadramento da imagem',framingFields,'image');
  const videoFraming = disclosure('Enquadramento do vídeo',null,'video');
  const photoTone = disclosure('Tratamento da imagem',toneFields,'image');
  const videoTone = disclosure('Tratamento do vídeo',null,'video');
  backdrop.append(referenceImages,photoFraming,photoTone);
  const frameField = get('labBackgroundFrameField');
  frameField.querySelector('label').textContent = 'Tempo do quadro';
  const stillFrame = disclosure('Quadro para PNG e PDF',frameField,'video');
  videoPanel.append(videoFraming,videoTone,stillFrame);
  let previousMedia = '';
  function syncMediaControls(){
    const hasVideo=board.dataset.videoBackground==='true';
    const hasImage=!hasVideo&&background.value==='photo';
    photoZoomField.hidden=!hasImage;
    const zoom=host.LabProductionBridge.snapshot().state.photoZoom??100;
    photoZoom.value=String(zoom);
    photoZoomValue.textContent=zoom+'%';
    imageStatus.textContent=hasVideo?'Vídeo em uso nesta página':hasImage?photo.selectedOptions[0]?.textContent||'Imagem em uso':'Fundo de cor';
    imageLaunch.textContent=hasImage?'Trocar imagem':hasVideo?'Trocar por imagem':'Escolher imagem';
    videoLaunch.textContent=hasVideo?'Trocar vídeo':'Escolher vídeo';
    videoStatus.hidden=!hasVideo;
    photoFraming.hidden=photoTone.hidden=!hasImage;
    videoFraming.hidden=videoTone.hidden=stillFrame.hidden=!hasVideo;
    applyColor.hidden=background.value==='color';
    for(const candidate of references.querySelectorAll('[data-lab-choice="photo"]')){
      candidate.setAttribute('aria-pressed',String(hasImage&&candidate.dataset.value===photo.value));
    }
    const activeMedia = hasVideo?'video':hasImage?'image':'';
    if(activeMedia!==previousMedia){
      if(hasImage&&!selectingReference)photoFraming.open=true;
      if(!hasImage&&currentModule==='fundo')referenceImages.open=true;
      if(hasVideo)videoFraming.open=true;
      previousMedia=activeMedia;
    }
    const [width,height]=formatRatioFor(board.dataset.format||'horizontal');
    focus.style.setProperty('--mesa-framing-ratio',width/height);
    focalPreview.setAttribute('aria-label',(hasVideo?'Enquadramento do vídeo':'Enquadramento da imagem')+' — use as setas ou arraste');
  }
  const mediaObserver=new MutationObserver(syncMediaControls);
  mediaObserver.observe(board,{attributeFilter:['data-video-background','data-format']});
  host.addEventListener('pagehide',()=>mediaObserver.disconnect(),{once:true});

  const workflow = inspector.querySelector('.lab-workflow-switch');
  const backToComposition = workflow.querySelector('[data-workspace-view="edit"]');
  const motionPanel = make('section','','lm-composition-module mesa-media-panel');
  motionPanel.id = 'mesa-compor-motion';
  const motionSettings = get('labMotionOpen').closest('.lab-motion-assets');
  motionSettings.querySelector(':scope > .lm-lab-field-title').remove();
  motionPanel.append(motionSettings);
  lab.append(get('labMotionLibrary'));
  backToComposition.textContent = 'Voltar à composição';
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
  blockPane.append(disclosure('Animação do texto',motionActions,'block'));

  const scroll = make('div','','mesa-compor-scroll');
  scroll.id = 'mesa-compor-content';
  scroll.dataset.mesaInspectorScroll = '';
  const studyActions = make('div','','mesa-compor-study-actions');
  studyActions.append(get('labTourStudioHelp'),get('labReset'),get('labUndoReset'));
  const study = disclosure('Ações do estudo',studyActions);
  study.classList.add('mesa-compor-study');
  let pageModule = 'superficie',mediaModule = 'images';
  const destinations = {
    text:()=>nativeModule('texto').click(),
    background:openBackground,
    media:()=>selectModule(mediaModule),
    page:()=>nativeModule(pageModule).click(),
  };
  const mainSections = switcher('Seções do inspetor',[['text','Texto'],['background','Fundo'],['media','Mídia'],['page','Página']],
    section=>destinations[section]());
  mainSections.id = 'mesa-inspector-sections';
  const context = make('div','','mesa-flow-context');
  const contextTitle = make('h2','Editar página');
  contextTitle.tabIndex = -1;
  context.append(contextTitle,mainSections);
  index.after(context);
  const backgroundTools = switcher('Tipo de fundo',[['color','Cor'],['fundo','Imagem'],['video','Vídeo']],selectBackground);
  backgroundTools.id = 'mesa-background-tools';
  backgroundTools.lastElementChild.dataset.mesaVideo='';
  const mediaTools = switcher('Mídia da página',[['images','Imagens'],['clips','Vídeos'],['motion','Motion']],selectModule);
  mediaTools.id='mesa-media-tools';
  surfacePanel.before(scroll,study);
  scroll.append(rulerSettings,pageTools,backgroundTools,mediaTools,textPanel,mediaPanel,videoPanel,colorPanel,imagePanel,pageVideo,motionPanel,surfacePanel,signaturePanel);
  const panels = {texto:textPanel,fundo:mediaPanel,video:videoPanel,color:colorPanel,images:imagePanel,clips:pageVideo,motion:motionPanel,m:mediaPanel,superficie:surfacePanel,construcao:surfacePanel,assinatura:signaturePanel};
  for (const [name,button] of pageButtons) {
    button.setAttribute('aria-controls',panels[name].id);
    button.addEventListener('click',()=>nativeModule(name).click());
  }
  let currentModule;
  let selectingBackground = false;
  function scopeOf(module) {
    if(module==='texto')return 'text';
    if(['color','fundo','video'].includes(module))return 'background';
    if(['images','clips','motion'].includes(module))return 'media';
    return 'page';
  }
  function openBackground() {
    selectBackground(board.dataset.videoBackground==='true'?'video':background.value==='photo'?'fundo':'color');
  }
  function selectBackground(name) {
    selectingBackground=true;
    image.click();
    selectingBackground=false;
    selectModule(name);
  }
  function syncAdvanced() {
    const fine = (currentModule==='texto'&&(blockSettings.open||wordFonts.open&&!titlePane.hidden)) ||
      (currentModule==='fundo'&&photoFraming.open) || (currentModule==='video'&&videoFraming.open) || currentModule==='m';
    inspector.classList.toggle('lm-studio-details',fine);
  }
  function selectModule(name) {
    if (!panels[name]) return;
    const changed = currentModule!==name;
    if (changed) {
      currentModule = name;
      scroll.scrollTop = 0;
      if(name==='assinatura')selectOccupiedCorner();
      if(name==='video'||name==='fundo'){
        (name==='video'?videoFraming:photoFraming).append(framingFields);
        (name==='video'?videoTone:photoTone).append(toneFields);
        mediaFeedback.textContent = '';
        (name==='video'?videoGroup:imageGroup).append(mediaFeedback);
      }
      if(name==='clips')pageVideoSources.after(mediaFeedback);
      if(name==='fundo'&&(background.value!=='photo'||board.dataset.videoBackground==='true'))referenceImages.open=true;
    }
    const scope = scopeOf(name);
    if(scope==='page')pageModule=name==='construcao'?'superficie':name;
    if(scope==='media')mediaModule=name;
    inspector.dataset.mesaModule = name;
    board.toggleAttribute('data-mesa-image-layout',name==='images');
    board.toggleAttribute('data-mesa-clip-layout',name==='clips');
    for(const panel of new Set(Object.values(panels))){
      const active = panel===panels[name];
      panel.hidden = !active;
      panel.toggleAttribute('data-mesa-active',active);
    }
    for(const [value,button] of pageButtons)button.setAttribute('aria-pressed',String(pageModule===value));
    pageTools.hidden = scope!=='page';
    backgroundTools.hidden = scope!=='background';
    mediaTools.hidden = scope!=='media';
    markChoice(mainSections,scope);
    markChoice(backgroundTools,name);
    markChoice(mediaTools,name);
    if(name==='construcao')guides.open=true;
    syncAdvanced();
  }
  for (const button of index.querySelectorAll('[data-mobile-module]')) {
    button.addEventListener('click',()=>{
      if(!selectingBackground)selectModule(button.dataset.mobileModule);
    });
  }
  function openTextRole(role){
    if(copyPanes[role].hidden)scroll.scrollTop=0;
    showCopy(role);
    nativeModule('texto').click();
  }
  function revealSelection(){
    if(doc.body.hasAttribute('data-mesa-properties-hidden'))setInspectorOpen(true,{focus:false});
  }
  function followText(target){
    const role=target.closest('[data-lab-inline]')?.dataset.labInline;
    if(!role)return false;
    openTextRole(copyPanes[role]?role:'detail');
    revealSelection();
    return true;
  }
  board.addEventListener('focusin',event=>followText(event.target));
  const galleryList = get('labGalleryList');
  function syncDetailLinks(){galleryLink.hidden=!galleryList.childElementCount;}
  const galleryObserver=new MutationObserver(syncDetailLinks);
  galleryObserver.observe(galleryList,{childList:true});
  host.addEventListener('pagehide',()=>galleryObserver.disconnect(),{once:true});
  syncDetailLinks();

  const mask=get('labMask');
  const hitTest=doc.createElement('canvas').getContext('2d');
  let integralShape;
  host.fetch('/identidade/M.svg').then(response=>response.ok?response.text():'').then(svg=>{
    if(!svg)return;
    const art=new host.DOMParser().parseFromString(svg,'image/svg+xml');
    const [, ,w,h]=art.documentElement.getAttribute('viewBox').split(/\s+/).map(Number);
    integralShape={w,h,path:new host.Path2D(art.querySelector('path').getAttribute('d'))};
  }).catch(()=>{});
  function insideM(event){
    if(board.dataset.mContent==='off')return false;
    const {left,top,right,bottom,width,height}=mask.getBoundingClientRect();
    const {clientX:x,clientY:y}=event;
    if(!width||!height||x<left||x>right||y<top||y>bottom)return false;
    if(board.dataset.mPresentation!=='completo'){
      return Boolean(integralShape&&hitTest.isPointInPath(integralShape.path,(x-left)*integralShape.w/width,(y-top)*integralShape.h/height));
    }
    const w=board.offsetWidth,h=board.offsetHeight;
    const geometry=host.LabExpandedMaskGeometry(w,h,Number(get('labMPositionY').value));
    return hitTest.isPointInPath(new host.Path2D(geometry.path),(x-left)*w/width,(y-top)*h/height,geometry.rule);
  }
  board.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    if(event.target.closest('[data-gallery-occurrence]')&&!event.target.closest('figcaption'))selectModule('images');
    if(event.target.closest('#labPageVideos [data-clip-id]'))selectModule('clips');
  },true);
  board.addEventListener('click',event=>{
    const target=event.target;
    const inline=target.closest('[data-lab-inline]');
    if(inline?.textContent.trim()&&followText(inline))return;
    if(target.closest('button,a'))return;
    revealSelection();
    const layers=inline?doc.elementsFromPoint(event.clientX,event.clientY):[target];
    const element=selector=>layers.map(node=>node.closest(selector)).find(Boolean);
    const figure=element('[data-gallery-occurrence]');
    const slot=element('#labSignatureLayer [data-corner]');
    const clip=element('#labPageVideos [data-clip-id]');
    const animation=element('#labPageMotions [data-motion-id]');
    if(figure){
      selectModule('images');
      host.LabPages.selectGalleryImage(figure.dataset.galleryOccurrence);
      const field=element('figcaption')?galleryList.querySelector('[data-mesa-image-selected] input'):get('labGalleryActions');
      field?.scrollIntoView({block:'nearest',inline:'nearest'});
    }else if(slot?.hasAttribute('data-folio')){
      openTextRole('detail');
      documentSettings.open=true;
    }else if(slot){
      nativeModule('assinatura').click();
      signatureControls.querySelector('[data-signature-corner="'+slot.dataset.corner+'"]').click();
    }else if(element('#labMCaptionPreview')){
      openTextRole('detail');
    }else if(clip){
      selectModule('clips');
      const control=get('labClipInstance');
      control.value=clip.dataset.clipId;
      control.dispatchEvent(new host.Event('change',{bubbles:true}));
    }else if(animation){
      selectModule('motion');
      const control=get('labMotionInstance');
      control.value=animation.dataset.motionId;
      control.dispatchEvent(new host.Event('change',{bubbles:true}));
    }else if(insideM(event)){
      nativeModule('m').click();
    }else if(!inline||!followText(inline)){
      openBackground();
    }
  });
  backToComposition.addEventListener('click',()=>contextTitle.focus({preventScroll:true}));
  scroll.addEventListener('toggle',syncAdvanced,true);
  host.matchMedia('(max-width: 1180px)').addEventListener('change',()=>selectModule(currentModule));
  doc.addEventListener('labmattar:tour-target',event=>{
    const step=event.detail;
    if(step.module&&currentModule!==step.module)nativeModule(step.module).click();
    if(step.target==='.lm-composition-module-index')step.target='#mesa-inspector-sections';
    else if(step.target==='#labTextWidth'){
      rulerSettings.open=true;
      step.target='#mesa-reading-ruler';
    }
    else if(step.target==='#labEditDetail'){
      openTextRole('detail');
      step.target='#mesa-text-detail';
    }else if(step.target==='#labBackground'){
      openBackground();
      step.target='#mesa-background-tools';
    }
  });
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
      setInspectorOpen(false);
    }
  });

  for (const name of ['mesa-controls','mesa-compor']) {
    const sheet = make('link');
    sheet.rel = 'stylesheet';
    sheet.href = '/mesa-unificada/'+name+'.css?v='+(name==='mesa-compor'?'imagem-simples':'workbench');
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
    key:'labmattar-inspector-width',initial:host.innerWidth<900?244:324,min:244,max:()=>Math.max(244,Math.min(470,host.innerWidth-360)),direction:-1,
    apply:width=>lab.style.setProperty('--mesa-inspector-width',width+'px'),
  });
  host.dispatchEvent(new host.Event('resize'));
  nativeModule('texto').click();
  host.addEventListener('labmattar:composition-change',syncDocumentControls);
  host.addEventListener('labmattar:composition-change',syncMediaControls);
  syncDocumentControls();
  syncMediaControls();
  return {
    showInspector(show,{focus=true}={}){
      doc.body.toggleAttribute('data-mesa-properties-hidden',!show);
      host.dispatchEvent(new host.Event('resize'));
      if (show&&focus) {
        const entry = backToComposition.getClientRects().length ? backToComposition : mainSections.querySelector('[aria-pressed="true"]');
        entry?.focus({preventScroll:true});
      }
    },
  };
}
