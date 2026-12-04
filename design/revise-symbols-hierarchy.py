"""Assemble the symbols chapter once; preserve official SVG path data."""
from pathlib import Path
import re

p = Path('public/manual.html')
html = p.read_text(encoding='utf-8')
assert 'id="estrutura"' in html and '<div class="symbol-row">' in html

a = html.index('<section class="chapter" id="estrutura">')
b = html.index('<div class="symbol-row">', a)
intro = '<div class="lm-reading-intro"><h2 class="lm-manual-section-title"><span class="line">M E</span><span class="line perpetua">MATTAR</span></h2><p>O M é o símbolo estruturante da identidade. Pode assinar autonomamente; sua geometria dá origem aos entalhes e às curvas que constroem as superfícies. MATTAR é o logotipo institucional, preferencial nas comunicações externas e em aplicações com outras marcas. M e MATTAR não precisam aparecer juntos.</p></div>'
html = html[:a] + '<section class="chapter" id="estrutura"><div class="inner">' + intro + html[b:]
html = re.sub(r'<h1 class="title(?: lm-manual-page-title)?">.*?</h1>', '<h1 class="title lm-manual-page-title"><span class="lm-cover-title-content"><span class="line">SISTEMA DE</span><span class="line perpetua">SÍMBOLOS</span></span></h1>', html, count=1, flags=re.S)
html = html.replace('Sistema de identidade / Elementos gráficos / 2026', 'LABMATTAR / IDENTIDADE VISUAL / 01 — SÍMBOLOS', 1)
for id_ in ('manual-responsive-fix','manual-morph-interaction','lm-reading-hierarchy'):
    html = re.sub(r'<style id="'+id_+r'">.*?</style>', '', html, flags=re.S)
html = re.sub(r'<script id="manual-states-script">.*?</script>', '', html, flags=re.S)
html = re.sub(r'<script>\s*\(function\(\)\{const titles=.*?</script>', '', html, flags=re.S)
# Remove the temporary browser-side assembly used during the local review.
html = re.sub(r'<script>document\.addEventListener\(\'DOMContentLoaded\'.*?</script>', '', html, flags=re.S)

# Do not duplicate Motion in the Symbols chapter.
html, count = re.subn(r'<section\b[^>]*id="transformacao"[^>]*>.*?</section>', '', html, count=1, flags=re.S)
assert count == 1 or 'lm-identity-application' in html, 'Missing transformation section on first pass'
html = re.sub(r'<link[^>]*href="/manual-symbols\.css[^>]*>', '', html)
html = re.sub(r'<script[^>]*src="/(?:vendor/MorphSVGPlugin|manual-symbols)\.js[^>]*>\s*</script>', '', html)
html = re.sub(r'<link[^>]*href="/motion\.css[^>]*>', '', html)
html = re.sub(r'<script[^>]*src="/motion\.js[^>]*>\s*</script>', '', html)
html = html.replace('</head>', '<link rel="stylesheet" href="/manual-symbols.css"/>\n<link rel="stylesheet" href="/motion.css"/>\n<script defer src="/motion.js"></script>\n</head>', 1)
html = html.replace('href="#transformacao">Transformação', 'href="#transformacao">Motion')
rules = re.search(r'<section class="chapter" id="regras">.*?</section>', html, re.S)
if rules:
    rule_text = rules.group().replace('05 / Matriz normativa','04 / Matriz normativa')
    html = html[:rules.start()]+html[rules.end():]
    pos = html.index('<section class="chapter" id="ferramenta">')
    html = html[:pos]+rule_text+html[pos:]

# Approved concise copy. Change only editorial text; preserve SVGs and controls.
copy = {
    'principio': 'Um símbolo estruturante, um logotipo oficial e nove recipientes.',
    'vasos': 'Os nove recipientes integram a identidade e têm a mesma importância. Nenhum é principal.',
}
for section_id, text in copy.items():
    pattern = r'(<section\b[^>]*id="'+section_id+r'"[^>]*>.*?<p class="copy">).*?(</p>)'
    html, count = re.subn(pattern, lambda m: m.group(1)+text+m.group(2), html, count=1, flags=re.S)
    assert count == 1, f'Missing copy paragraph: {section_id}'

# Canonical application rules, shared by the chapter source and the compiled page.
existing_application = 'lm-identity-application' in html
application = Path('design/simbolos-regras.html').read_text(encoding='utf-8').strip()
html = re.sub(r'<section\b[^>]*class="[^"]*lm-identity-application[^"]*"[^>]*>.*?(?=\s*</main>)', '', html, count=1, flags=re.S)
for section_id in ('regras', 'ferramenta'):
    html, count = re.subn(r'<section\b[^>]*id="'+section_id+r'"[^>]*>.*?</section>', '', html, count=1, flags=re.S)
    assert count == 1 or existing_application, f'Missing application section: {section_id}'
html = re.sub(r'\n*</main>', '\n'+application+'\n</main>', html, count=1)

# A static, nine-object viewer lives in Symbols, not in the Motion chapter.
three_dimensional = '''<section class="chapter lm-3d-section" id="tridimensional"><div class="inner">
<h2 class="title lm-manual-section-title"><span class="line">VARIAÇÕES</span><span class="line perpetua">TRIDIMENSIONAIS</span></h2>
<p class="copy lm-3d-intro">Os nove recipientes também podem ser apresentados em volume. Selecione cada forma para observar sua tridimensionalidade. Os recipientes continuam sendo elementos gráficos do sistema, não assinaturas autônomas.</p>
<div class="lm-3d-stage" id="lm-vasos3d" data-asset-root="/motion/matriz/models/dense" data-active="1" data-ready="false">
<div class="lm-3d-canvas-wrap"><img class="lm-3d-fallback" src="/identidade/vaso_01.svg" alt="" aria-hidden="true"/><canvas aria-label="Modelo tridimensional do vaso selecionado; arraste para girar"></canvas></div>
<div class="lm-3d-panel"><p class="detail">SELECIONE O VASO</p>
<div class="lm-3d-selector" role="group" aria-label="Nove vasos tridimensionais"><button type="button" class="detail" data-vaso="1" aria-label="Visualizar vaso 01 em 3D" aria-pressed="true">01</button><button type="button" class="detail" data-vaso="2" aria-label="Visualizar vaso 02 em 3D" aria-pressed="false">02</button><button type="button" class="detail" data-vaso="3" aria-label="Visualizar vaso 03 em 3D" aria-pressed="false">03</button><button type="button" class="detail" data-vaso="4" aria-label="Visualizar vaso 04 em 3D" aria-pressed="false">04</button><button type="button" class="detail" data-vaso="5" aria-label="Visualizar vaso 05 em 3D" aria-pressed="false">05</button><button type="button" class="detail" data-vaso="6" aria-label="Visualizar vaso 06 em 3D" aria-pressed="false">06</button><button type="button" class="detail" data-vaso="7" aria-label="Visualizar vaso 07 em 3D" aria-pressed="false">07</button><button type="button" class="detail" data-vaso="8" aria-label="Visualizar vaso 08 em 3D" aria-pressed="false">08</button><button type="button" class="detail" data-vaso="9" aria-label="Visualizar vaso 09 em 3D" aria-pressed="false">09</button></div>
<p class="detail lm-3d-status" data-lm-3d-status role="status" aria-live="polite">PRÉVIA TRIDIMENSIONAL / ESCOLHA UM VASO</p>
<p class="detail lm-3d-explain">GEOMETRIAS ORIGINAIS, OTIMIZADAS PARA A WEB. A ROTAÇÃO AQUI SERVE SOMENTE PARA EXAMINAR O VOLUME.</p></div></div>
</div></section>'''
html = re.sub(r'\s*<section class="chapter lm-3d-section" id="tridimensional">.*?</section>', '', html, count=1, flags=re.S)
assert html.count('<section class="chapter lm-identity-application" id="uso">') == 1
html = html.replace('<section class="chapter lm-identity-application" id="uso">', three_dimensional+'\n<section class="chapter lm-identity-application" id="uso">', 1)
if '<script type="module" src="/motion/matriz/symbols-3d-gallery.js"></script>' not in html:
    html = html.replace('</head>', '<script type="module" src="/motion/matriz/symbols-3d-gallery.js"></script>\n</head>', 1)
assert html.count('id="tridimensional"') == 1
assert html.count('data-vaso=') == 9

html = re.sub(r'<p class="detail"[^>]*>EDITOR INTEGRAL / BACKUP ORIGINAL V72</p>', '', html)
# Signatures already carry concise captions below their artwork; keep no second role label above.
for label in ('Assinatura principal', 'LOGOTIPO OFICIAL', 'SÍMBOLO / ASSINATURA'):
    html = html.replace('<article class="symbol"><p class="eyebrow">'+label+'</p>', '<article class="symbol">')
html = html.replace('>Símbolo master<', '>Símbolo estruturante<')
html = html.replace('01—09 / MESMO PESO', '01—09 / RECIPIENTES')
# Remove redundant cover labels from both legacy and reviewed sources.
html = html.replace('<p class="eyebrow">LABMATTAR / IDENTIDADE VISUAL / 01 — SÍMBOLOS</p>', '', 1)
html = html.replace('<p class="eyebrow" aria-hidden="true"></p>', '', 1)
html = html.replace('<p class="eyebrow">02 / Família de vasos</p>', '', 1)
html = html.replace('<span class="line">NOVE FORMAS</span><span class="line perpetua">UM SISTEMA</span>',
                    '<span class="line">RECIPIENTES</span>', 1)
html = html.replace('<span class="line">OS NOVE</span><span class="line perpetua">VASOS</span>',
                    '<span class="line">RECIPIENTES</span>', 1)
html = html.replace('VASO / ', 'RECIPIENTE / ')
html = html.replace('vaso selecionado', 'recipiente selecionado').replace('vaso 0', 'recipiente 0').replace('Nove vasos tridimensionais', 'Nove recipientes tridimensionais')
html = html.replace('SELECIONE O VASO', 'SELECIONE UM RECIPIENTE')
html = html.replace('PRÉVIA TRIDIMENSIONAL / ESCOLHA UM VASO', 'RECIPIENTE 01')
html = html.replace('GEOMETRIAS ORIGINAIS, OTIMIZADAS PARA A WEB. A ROTAÇÃO AQUI SERVE SOMENTE PARA EXAMINAR O VOLUME.', '')

# Keep a single identifier per vessel; remove repetitive state and group labels.
html = re.sub(r'<footer>ESTADO 0[1-9]</footer>', '', html)
html = html.replace('<span class="detail">01—09 / VASOS</span>', '')
# Shorten the opening and label the two autonomous signatures accurately.
html = html.replace('<p class="detail">SISTEMA VETORIAL<br/>ASSINATURA / M / VASOS</p>', '')
html = html.replace('<p class="detail">VETOR / VOLUME<br/>ASSINATURA / APLICAÇÃO</p>', '', 1)
# The normative opening contains only the title and introduction.
summary = '<p class="copy">Um símbolo estruturante, um logotipo oficial e nove recipientes.</p>'
html = html.replace('<p class="detail" aria-hidden="true"></p>', '', 1)
assert '<div class="bottomline">'+summary+'</div>' in html, 'Missing canonical cover introduction'

html = html.replace('>Assinatura principal<', '>LOGOTIPO OFICIAL<')
html = html.replace('>Símbolo principal<', '>SÍMBOLO / ASSINATURA<')

assert html.count('data-motion-version="20261104-groups"') == 0
assert 'id="state-morph-svg"' not in html
assert html.count('id="manual-states-script"') == 0
assert html.count('class="lm-reading-intro"') == 1
assert html.count('lm-identity-application') == 1
html = re.sub(r'\n*(<link rel="stylesheet" href="/manual-symbols\.css)', r'\n\1', html)
html = re.sub(r'\n*(<link rel="stylesheet" href="/motion)', r'\n\1', html)
html = re.sub(r'\n*(<script defer src="/motion)', r'\n\1', html)
html = re.sub(r'<h2 class="title">', '<h2 class="title lm-manual-section-title">', html)
html = re.sub(r'<header class="top">.*?</header>', '', html, count=1, flags=re.S)
html = re.sub(r'[ \t]+(?=\n)', '', html)
p.write_text(html, encoding='utf-8', newline='\n')
print('Symbols: original artwork preserved; current Motion replaces contour demo')
