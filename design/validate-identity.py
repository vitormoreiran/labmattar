from pathlib import Path
import re
import json

root=Path("design")
manifest=json.loads((root/"identity-system.json").read_text(encoding="utf-8"))
assert manifest["schemaVersion"]=="1.0.0"
assert len(manifest["sections"])==8
assert [section["id"] for section in manifest["sections"]]==["introduction","typography","color","symbols","motion","composition","social","laboratory"],"Identity chapter order must match the shared navigation"
assert not any(section["id"]=="image" for section in manifest["sections"]),"Imagem is not an independent chapter"
assert len(manifest["symbols"]["vessels"])==9
assert manifest["image"]["textContrast"]["veilColor"]=="#000000"
assert manifest["image"]["textContrast"]["legacyDefaultOpacity"]==0.2
assert manifest["image"]["textContrast"]["presetsPercent"]==[0,20,40,60]
assert manifest["image"]["textContrast"]["otherwise"]=="no automatic veil"
assert len(set(manifest["colors"]["palette"].values()))==5
for name in ("manual.html","tipografia.html","cores.html","composicao.html","laboratorio.html","compor.html"):
 page=Path("public")/name
 assert page.exists(),f"Missing page: {page}"
 text=page.read_text(encoding="utf-8")
 assert '<nav class="lm-site-nav"' in text,f"Missing shared navigation in {name}"
 for expected in ("/manual.html","/motion.html","/tipografia.html","/cores.html","/composicao.html","/laboratorio.html"):
  assert expected in text,f"Missing navigation link {expected} in {name}"
 assert '/imagem.html' not in text,f"Obsolete image chapter link in {name}"
# The five manual areas use one normative stylesheet, not independent font faces.
typography=(Path("public")/"manual-headings.css").read_text(encoding="utf-8")
for font in ("univers-lt-std-45-light.otf","perpetua-titling-light.ttf"):
 assert typography.count(font)==1,f"Missing or duplicate official font in normative CSS: {font}"
for page in ("manual.html","tipografia.html","cores.html","composicao.html","laboratorio.html","compor.html"):
 text=(Path("public")/page).read_text(encoding="utf-8")
 assert text.count('href="/manual-headings.css')==1,f"{page} must use one normative typography stylesheet"
 assert text.count('src="/manual-type-roles.js')==1,f"{page} must use one text role classifier"
 assert text.count('href="/manual-layout.css')==1,f"{page} must use one shared grid stylesheet"
 assert text.count('lm-manual-cover')==1,f"{page} must have exactly one canonical cover"
construction=(Path("public")/"composicao.html").read_text(encoding="utf-8")
laboratory_index=(Path("public")/"laboratorio.html").read_text(encoding="utf-8")
composition=(Path("public")/"compor.html").read_text(encoding="utf-8")
# Chapter 07 presents one workspace; the separate tools remain accessible at their direct routes.
laboratory_section=next(section for section in manifest["sections"] if section["id"]=="laboratory")
laboratory_actions=re.findall(r'<a\b[^>]*\bclass="lm-lab-tool-action"[^>]*\bhref="([^"]+)"', laboratory_index)
assert laboratory_actions==[laboratory_section["workspacePreview"]], "Laboratory index must present exactly one action to the canonical Mesa Unificada"
assert not re.search(r'href="/(?:motion/matriz/index\.html|montar\.html|editor/)(?:[?#][^"]*)?"', laboratory_index), "Legacy tools must not return as competing Laboratory entries"
assert 'id="labArtboard"' not in laboratory_index, "The composition editor must not be embedded in the Laboratory index"
assert 'id="contraste"' in construction, "Composition must explain photographic reading treatment"
proofs=re.findall(r'<div class="lm-case-frame lm-case-static[^"]*"[^>]*>', construction)
assert proofs, "Composition must show static visual proofs"
for opacity in ("0", "0.4", "0.8"):
 assert any('data-step="completa"' in proof and re.search(r'--case-contrast-opacity:'+re.escape(opacity)+r'(?:;|")', proof) for proof in proofs), f"Missing comparison at {opacity}"
assert 'data-step="campo"' in construction and 'data-step="mascara"' in construction
assert 'data-m-presentation="elemento"' in construction and 'data-m-presentation="completo"' in construction
assert "--proof-mask" in construction and ".lm-case-veil" in construction, "Static proof must retain expanded mask and reading treatment"
assert not re.search(r'data-case-(?:step|format|view|contrast|m-presentation)=', construction), "Interactive editor controls belong in Compor"
assert 'id="construcao"' in construction and 'id="laboratorio"' in composition
assert re.search(r'href="/composicao-lab\.css(?:\?v=[A-Za-z0-9_-]+)?"', composition)
assert re.search(r'src="/composicao-lab\.js(?:\?v=[A-Za-z0-9_-]+)?"', composition)
assert 'href="/composicao-lab-controls.css"' in composition, "Illustrated control stylesheet missing"
assert 'href="/composicao-studio.css"' in composition, "Viewport studio stylesheet missing"
assert 'href="/composicao-editor-clean.css"' in composition, "Focused editor treatment missing"
clean_css=(Path("public")/"composicao-editor-clean.css").read_text(encoding="utf-8")
studio_css=(Path("public")/"composicao-studio.css").read_text(encoding="utf-8")
studio_js=(Path("public")/"composicao-studio.js").read_text(encoding="utf-8")
lab_css=(Path("public")/"composicao-lab.css").read_text(encoding="utf-8")
lab_js=(Path("public")/"composicao-lab.js").read_text(encoding="utf-8")

assert re.search(r'src="/composicao-studio\.js(?:\?v=[A-Za-z0-9_-]+)?"', composition), "Viewport studio behavior missing"
assert 'id="labStudioToggle"' in composition, "Focused editing entry must be visible"
assert "lm-unified-studio" in studio_js and "lm-studio-open" in studio_js
assert "data-studio-tool" not in studio_js, "Focused mode must not build a second tool architecture"
assert "lm-composition-module-index" in composition
assert "UMA COMPOSIÇÃO" not in composition, "Static slogan must not occupy inspector space"
assert "lm-composition-submodule" in composition
assert 'id="labBackground"' in composition and 'id="labMContent"' in composition
assert "dataset.background" in lab_js and "dataset.mContent" in lab_js
assert 'data-backdrop="blur"' in lab_css and "data-m-content=solid" in lab_css, "Shared photographic blur must be the only M backdrop rule"
# Deprecated interfaces have no DOM producers. Their CSS must never return,
# nor should the renderer regain a second competing M/image state machine.
for stale in (".lm-studio-detail", ".lm-studio-tool", ".lm-studio-image-block",
              ".lm-lab-presets", ".lm-inspector-tabs", ".lm-ctrl-preset-visual"):
 for name,stylesheet in (("studio",studio_css),("editor",clean_css),("controls",(Path("public")/"composicao-lab-controls.css").read_text(encoding="utf-8"))):
  # Match the complete CSS class: the current .lm-studio-details controls are
  # distinct from the deprecated .lm-studio-detail interface.
  assert re.search(re.escape(stale)+r"(?![\w-])",stylesheet) is None,f"Deprecated selector {stale} returned to {name}"
assert 'data-image=' not in lab_css and 'data-m-mode=' not in lab_css
assert lab_css.count('data-backdrop="blur"')>=2, "Photograph blur needs one canonical background state"
assert composition.count('data-lab-choice="mPresentation"')==2, "Only Elemento/Completo are allowed"

assert "m-publicado.svg" in lab_css
assert 'id="regras-de-composicao"' in construction, "Composition rules section missing"
for rule in ("Régua","Margem","Eixo","M central","Marcadores","Adaptação"):
 assert rule.casefold() in construction.casefold(),f"Missing composition rule: {rule}"
assert 'data-lab-choice="mMode"' not in composition, "Invented M usage modes must not be exposed"
assert "--lab-photo-contrast" in lab_css, "The selected intensity must reach the image layer"
assert "state.mMode" not in lab_js and "dataset.image" not in lab_js, "Deprecated M and image mode states must not survive"
assert "lm-composition-module" in clean_css and "lm-composition-submodule" in clean_css


controls=(Path("public")/"composicao-lab-controls.css").read_text(encoding="utf-8")
for sample in ("lm-ctrl-choice","lm-ctrl-mini-sheet","lm-ctrl-mini-type","lm-ctrl-mini-photo","lm-marker-grid"):
 assert sample in controls and sample in composition,f"Missing illustrated control: {sample}"
for key in ("format","marker","type","background","mContent","photo","bodyMode"):
 assert 'data-lab-choice="'+key+'"' in composition,f"Missing visual control group: {key}"
assert "fitTitleToReadingArea" in (Path("public")/"composicao-lab.js").read_text(encoding="utf-8")
# The inspector is one composition with persistent modules; every approved control remains.
for key in ("pagina","texto","imagem"):
 assert 'data-lab-panel="'+key+'"' in composition,f"Missing composition module: {key}"
assert 'data-lab-more="pagina"' in composition
assert 'data-lab-more="texto"' in composition
assert 'data-lab-more="imagem"' in composition
for control in ("labFormat","labColor","labMargin","labGuides",
                "labType","labTitleScale","labTextWidth","labBodyMode",
                "labTitleInput","labBodyInput","labBackground","labMContent","labMPresentation","labPhoto","labMarker",
                "labMScale","labFocalPreview","labFocusX","labFocusY","labSymbol"):
 assert composition.count('id="'+control+'"')==1,f"Missing or duplicate composition field: {control}"
lab_js=(Path("public")/"composicao-lab.js").read_text(encoding="utf-8")
assert "labPrecision-" in lab_js and "number.type=\"number\"" in lab_js
assert "setFieldVisible" in lab_js and "selectPanel(activePanel)" in lab_js
# Guidance is contextual; no instructions or numbered pseudo-steps clutter the UI.
assert 'id="labOverviewHelp"' in composition
assert 'id="labTourStudioHelp"' in composition, "The focused editor must expose Dúvidas"
assert 'const tourSteps=[' in lab_js and 'tourNext.textContent' in lab_js, "Seven-step guided Laboratory help must exist"
assert 'lm-case-facts' not in construction and 'lm-case-aside' not in construction, "Old static instruction columns must not return"
assert '<strong>01 / Tipografia</strong>' not in composition
for field in ("labFormat","labMargin","labTitleScale","labType","labBackground","labMContent",
              "labMPresentation","labMarker","labMScale","labFocalPreview","labSymbol"):
 assert field+':["' in lab_js,f"Missing contextual help for {field}"
assert "showHelp(trigger,panel)" in lab_js
assert "trigger.dataset.labHelp=id" in lab_js and 'aria-expanded' in lab_js, "Help triggers must expose contextual targets and accessible state"
for obsolete in ("lm-image-invariant","lm-composition-submodule-head","lm-inspector-more-count"):
 assert obsolete not in composition,f"Inert inspector legend returned: {obsolete}"
for redundant in ("Camadas independentes da mesma composição","Título · corpo · largura","GEOMETRIA FIXA"):
 assert redundant not in composition,f"Redundant text returned to inspector: {redundant}"
assert ".lm-help-popover[hidden]" in controls
assert ".lm-lab>.lm-lab-legend" in controls
assert "labHelp-overview" in lab_js

assert "const inlineEditors=" in lab_js
assert "var(--lab-photo-contrast,.2)" in (Path("public")/"composicao-lab.css").read_text(encoding="utf-8")

for deprecated in ("labPlacement","labMPosition","labImage","labMMode","labRelation","labGap"):
 assert 'id="'+deprecated+'"' not in composition,f"Inactive legacy field remains: {deprecated}"
for deprecated in ("data-image","data-m-mode","data-relation","data-placement"):
 assert deprecated not in lab_css,f"Legacy presentation rule remains in official CSS: {deprecated}"
assert 'data-backdrop="blur"' in lab_css and 'data-m-presentation="completo"' in lab_css
assert 'id="labMarker"' in composition
assert 'id="labMContent"' in composition and 'id="labMarker"' in composition, "Functional M and marker controls must remain"
assert "lm-marker-grid" in composition
for key in ("title","body","kicker","footerLeft","footerRight"):
 assert 'data-lab-inline="'+key+'"' in composition,f"Missing editable text layer: {key}"
assert 'contenteditable="plaintext-only"' in composition
assert "const inlineEditors=" in (Path("public")/"composicao-lab.js").read_text(encoding="utf-8")
assert "renderTitleLines()" in (Path("public")/"composicao-lab.js").read_text(encoding="utf-8")
assert "lm-lab-inline-edit" in controls, "Direct-edit focus styles missing"

# One illustrated action for each state; duplicated controls undermine clarity.
assert "data-choice-for=" not in composition
for key,count in (("format",4),("marker",4),("background",2),("mContent",3)):
 assert composition.count('data-lab-choice="'+key+'"')==count,f"Duplicate UI in {key}"
for kind in ("margin","width","title"):
 assert 'data-control-effect="'+kind+'"' in composition,f"Missing scale diagram: {kind}"
assert 'id="labMScale"' in composition, "M scale control missing"
assert 'id="labFocalPreview"' in composition
assert "const illustrated=" not in (Path("public")/"composicao-lab.js").read_text(encoding="utf-8")


lab_css=(Path("public")/"composicao-lab.css").read_text(encoding="utf-8")
lab_js=(Path("public")/"composicao-lab.js").read_text(encoding="utf-8")
for selector in ('lm-lab-workspace','lm-lab-m-photo','lm-lab-main-copy','lm-lab-photo-contrast'):
 assert selector in lab_css,f"Missing lab element: {selector}"
for action in ('labFormat','labMarker','labMScale','labFocusX','labTitleScale','labTitleInput','labBodyInput','labReset'):
 assert action in composition and action in lab_js,f"Unwired lab control: {action}"
assert 'id="labBackground"' in composition and 'id="labMContent"' in composition
assert "UMA COMPOSIÇÃO" not in composition, "Static slogan must not occupy inspector space"
assert "lm-composition-module-index" in composition
assert "data-lab-preset" not in composition, "Presets must not define composition types"
assert "lm-inspector-tabs" not in composition, "Contextual tabs must not divide the single composition"
assert "var(--lab-photo-contrast,.2)" in lab_css, "Selected photo contrast must remain shared"
assert 'id="labPhotoContrast"' in composition, "Photo contrast control must be explicit"

print("LABMATTAR system foundations validated")

assert Path('public/identidade.html').exists()
