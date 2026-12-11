from pathlib import Path
import re
import sys
import json

manifest=json.loads(Path("design/identity-system.json").read_text(encoding="utf-8"))
FAVICON='<link rel="icon" href="/favicon.svg?v=m-preto-20261112" type="image/svg+xml">'
area_ids={"introduction":"introducao","symbols":"simbolos","motion":"motion","typography":"tipografia","color":"cores","composition":"composicao","laboratory":"laboratorio","social":"redes"}
NAV='<nav class="lm-site-nav" aria-label="Capítulos do manual LABMATTAR" data-lm-text-role="detail"><a class="lm-nav-home" href="/inicio.html" aria-label="LABMATTAR — introdução" data-area="introducao"><span class="lm-nav-monogram">M</span><span class="lm-nav-home-label">MANUAL DE IDENTIDADE</span></a><div class="lm-nav-list" role="group" aria-label="Capítulos">'
for chapter in (section for section in manifest["sections"] if section["id"]!="introduction"):
 NAV+=f'<a href="{chapter["path"]}" data-area="{area_ids[chapter["id"]]}"><span class="lm-nav-index">{chapter["number"]}</span><span>{chapter["label"]}</span></a>'
NAV+='</div></nav>'
STYLE='''<style id="lm-site-navigation-style">
/* Editorial navigation: single canonical source for all chapters. */
html body > nav.lm-site-nav {
  box-sizing:border-box; display:flex; align-items:center; justify-content:space-between;
  flex-wrap:nowrap; gap:clamp(18px,2vw,32px); position:sticky; top:0; z-index:100;
  height:54px; min-height:54px; padding:0 clamp(20px,3vw,48px);
  background:rgba(247,246,242,.97); color:#181818; border-bottom:1px solid #c9c8c2;
  overflow:visible;
}
html body > nav.lm-site-nav a { color:inherit; text-decoration:none; }
html body > nav.lm-site-nav .lm-nav-home {
  display:flex; position:relative; align-items:center; gap:12px; flex:none; padding:0;
  height:100%; white-space:nowrap; border:0;
}
html body > nav.lm-site-nav .lm-nav-monogram {
}
html body > nav.lm-site-nav .lm-nav-home-label { opacity:.7; white-space:nowrap;
}
html body > nav.lm-site-nav .lm-nav-list {
  min-width:0; display:flex; gap:clamp(12px,1.35vw,24px); align-items:stretch;
  height:100%; overflow-x:auto; overflow-y:hidden;
  scrollbar-width:none; overscroll-behavior-x:contain;
}
html body > nav.lm-site-nav .lm-nav-list::-webkit-scrollbar { display:none; }
html body > nav.lm-site-nav .lm-nav-list a {
  display:inline-flex; position:relative; align-items:center; gap:5px;
  flex:none; height:100%; white-space:nowrap;
  color:inherit; opacity:.58; transition:opacity .18s ease;
}
html body > nav.lm-site-nav .lm-nav-list a:hover,
html body > nav.lm-site-nav .lm-nav-list a[aria-current="page"] { opacity:1; }
html body > nav.lm-site-nav a[aria-current="page"]::after {
  content:""; position:absolute; bottom:0; left:0; right:0;
  height:2px; background:currentColor;
}
html body > nav.lm-site-nav .lm-nav-index {
  opacity:.72; font-variant-numeric:tabular-nums; margin-right:2px;
}
html body > nav.lm-site-nav a:focus-visible { outline:1px solid currentColor; outline-offset:-4px; }
@media(max-width:1250px) {
  html body > nav.lm-site-nav { gap:18px; padding-inline:20px; }
  html body > nav.lm-site-nav .lm-nav-home-label { display:none; }
  html body > nav.lm-site-nav .lm-nav-list { gap:20px; }
}
@media(max-width:700px) {
  html body > nav.lm-site-nav { gap:15px; padding-inline:16px; }
  html body > nav.lm-site-nav .lm-nav-list { gap:19px; }
}
@media(prefers-reduced-motion:reduce) {
  html body > nav.lm-site-nav .lm-nav-list a { transition:none; }
}
</style>'''

def apply_composition_images(source):
    from html import escape, unescape
    data=json.loads(Path("design/composicao-imagens.json").read_text(encoding="utf-8"))
    slots=data["slots"]
    used=set()
    def attr(tag, name, value):
        value=escape(str(value),quote=True)
        pattern=r'\b'+re.escape(name)+r'="[^"]*"'
        if re.search(pattern,tag):
            return re.sub(pattern,lambda _:name+'="'+value+'"',tag,count=1)
        return tag[:-1]+' '+name+'="'+value+'">'
    def render(match):
        tag,key=match.group(0),match.group(1)
        assert key in slots,f"Unknown composition image slot: {key}"
        entry=slots[key]
        used.add(key)
        url=entry["source"]
        assert re.fullmatch(r'/[A-Za-z0-9_./%+-]+\.(?:jpg|jpeg|png|webp|avif)',url,re.I) and '..' not in url.split('/') and not url.startswith('//'),f"Invalid local image source: {key}"
        focus=entry.get("focus",[50,50])
        assert len(focus)==2 and all(isinstance(n,(int,float)) and 0<=n<=100 for n in focus),f"Invalid image focus: {key}"
        position=f"{focus[0]}% {focus[1]}%"
        if tag.startswith("<a "):
            return attr(tag,"href",url)
        if tag.startswith("<img "):
            tag=attr(tag,"src",url)
            if not re.search(r'\balt=""',tag):
                tag=attr(tag,"alt",entry["alt"])
            declaration=f"object-position:{position}"
        else:
            tag=attr(tag,"aria-label",entry["alt"])
            declaration=f"background-image:url('{url}');background-position:{position}"
        style=re.search(r'\bstyle="([^"]*)"',tag)
        prior=unescape(style.group(1)).rstrip(";") if style else ""
        if style:
            prior=re.sub(r"(?:^|;)\s*(?:background-image|background-position|object-position):[^;]*","",prior).strip(";")
            tag=tag[:style.start()]+tag[style.end():]
        return attr(tag,"style",(prior+";" if prior else "")+declaration)
    source=re.sub(r'<(?:img|a|div)\b[^>]*\bdata-comp-slot="([^"]+)"[^>]*>',render,source)
    assert used==set(slots),f"Composition image slots not in page: {set(slots)-used}"
    def caption(match):
        key=match.group(2)
        assert key in slots and slots[key].get("caption"),f"Missing application caption: {key}"
        return match.group(1)+escape(slots[key]["caption"])+"</p>"
    return re.sub(r'(<p\b[^>]*\bdata-comp-caption="([^"]+)"[^>]*>)[\s\S]*?</p>',caption,source)


def apply_social_images(source):
    from html import escape
    data=json.loads(Path("design/redes-imagens.json").read_text(encoding="utf-8"))
    slots=data["slots"]
    used=set()
    def attr(tag,name,value):
        value=escape(str(value),quote=True)
        pattern=r'\b'+re.escape(name)+r'="[^"]*"'
        if re.search(pattern,tag):
            return re.sub(pattern,lambda _:name+'="'+value+'"',tag,count=1)
        return tag[:-1]+' '+name+'="'+value+'">'
    def local_url(url,ext):
        return isinstance(url,str) and re.fullmatch(r'/[A-Za-z0-9_./%+-]+\.(?:'+ext+r')',url,re.I) and '..' not in url.split('/') and not url.startswith('//')
    def render(match):
        tag,key=match.group(0),match.group(1)
        assert key in slots,f"Unknown social slot: {key}"
        entry=slots[key]
        used.add(key)
        url=entry["source"]
        assert local_url(url,"jpg|jpeg|png|webp|avif"),f"Invalid social source: {key}"
        focus=entry.get("focus",[50,50])
        assert len(focus)==2 and all(isinstance(n,(int,float)) and 0<=n<=100 for n in focus),f"Invalid social focus: {key}"
        style=f"object-position:{focus[0]}% {focus[1]}%"
        if 'data-social-video="true"' in tag and entry.get("video"):
            video=entry["video"]
            assert local_url(video,"mp4|webm"),f"Invalid social video: {key}"
            return '<video class="rs-photo" controls muted playsinline preload="metadata" data-social-slot="'+key+'" aria-label="'+escape(entry["alt"],quote=True)+'" poster="'+escape(url,quote=True)+'" src="'+escape(video,quote=True)+'" style="'+style+'"></video>'
        tag=attr(tag,"src",url)
        if not re.search(r'\balt=""',tag):
            tag=attr(tag,"alt",entry["alt"])
        return attr(tag,"style",style)
    source=re.sub(r'<img\b[^>]*\bdata-social-slot="([^"]+)"[^>]*>',render,source)
    assert used==set(slots),f"Unused social media slots: {set(slots)-used}"
    return source


def add_chapter_footer(source,filename,area):
    from html import escape
    chapter_names={"introducao":"INTRODUÇÃO","tipografia":"TIPOGRAFIA","cores":"CORES","simbolos":"SÍMBOLOS","motion":"MOTION","composicao":"COMPOSIÇÃO","redes":"REDES SOCIAIS","laboratorio":"MESA UNIFICADA"}
    if filename=="compor.html" or area not in chapter_names:
        return source
    before,sep,after=source.partition("</main>")
    assert sep,filename+": missing main"
    # Only the page-level footer, not sample/document footers inside main.
    after=re.sub(r'^\s*<footer\b[^>]*>[\s\S]*?</footer>',"",after,count=1)
    # Identical chapter footer. Add a privacy link only after the canonical policy is supplied.
    footer='<footer class="lm-manual-footer" aria-label="Rodapé do manual"><a class="lm-footer-brand" href="/inicio.html" aria-label="LABMATTAR — introdução"><img src="/identidade/mattar.svg" width="822" height="199" alt="MATTAR"></a><span>© LABMATTAR</span></footer>'
    return before+sep+"\n"+footer+"\n"+after

def apply_intro_media(source):
    from html import escape
    item=json.loads(Path("design/introducao-midia.json").read_text(encoding="utf-8"))
    url=item.get("source")
    poster=item.get("poster")
    def local_url(value,extensions):
        return isinstance(value,str) and re.fullmatch(r'/[A-Za-z0-9_./%+-]+\.(?:'+extensions+r')',value,re.I) and not value.startswith('//') and '..' not in value.split('/')
    if url:
        assert local_url(url,"mp4|webm"),"Invalid introductory film source"
        assert not poster or local_url(poster,"jpg|jpeg|png|webp|avif"),"Invalid introductory film poster"
        from urllib.parse import unquote
        assert Path("public"+unquote(url)).is_file(),"Missing introductory film file"
        if poster:
            assert Path("public"+unquote(poster)).is_file(),"Missing introductory film poster"
        poster_attr=' poster="'+escape(poster,quote=True)+'"' if poster else ''
        block='<div class="film-slot lm-intro-film" data-intro-video="ready"><video controls playsinline preload="metadata"'+poster_attr+' src="'+escape(url,quote=True)+'" aria-label="Apresentação audiovisual da identidade LABMATTAR"></video></div>'
    else:
        block='<div class="film-slot" data-intro-video="pending" aria-label="Apresentação audiovisual em preparação"><div class="film-middle"><span>APRESENTAÇÃO AUDIOVISUAL EM PREPARAÇÃO</span></div></div>'
    needle='<div class="film-slot" aria-label="Apresentação audiovisual indisponível"><div class="film-middle"><span>VÍDEO INDISPONÍVEL.</span></div></div>'
    assert source.count(needle)==1,"Missing introduction film slot"
    source=source.replace(needle,block,1)
    return source.replace("</head>",'<style>.lm-intro-film{padding:0}.lm-intro-film video{display:block;width:100%;height:100%;object-fit:contain}</style></head>',1)

areas={"manual.html":"simbolos","tipografia.html":"tipografia","cores.html":"cores","composicao.html":"composicao","laboratorio.html":"laboratorio","compor.html":"laboratorio","redes.html":"redes"}
if Path("public/inicio.html").exists():
 areas["inicio.html"]="introducao"
if Path("public/motion.html").exists():
 areas["motion.html"]="motion"
if len(sys.argv)>1:
 requested=set(sys.argv[1:])
 assert requested <= set(areas), "Unknown page for shared navigation"
 areas={name:area for name,area in areas.items() if name in requested}
for filename,area in areas.items():
 p=Path("public")/filename
 assert p.exists(),filename
 s=p.read_text(encoding="utf-8")
 if area=="composicao" and filename=="composicao.html":
  s=apply_composition_images(s)
 if area=="redes" and filename=="redes.html":
  s=apply_social_images(s)
 # Remove reviewed redundancies from the authored source rather than hiding
 # them with review-only CSS.
 if area=="introducao":
  s=s.replace('<p class="eyebrow">00 / INTRODUÇÃO</p>', '')
  s=s.replace('<a class="link" href="#sistemas">CONHECER OS SISTEMAS ↓</a>', '')
  s=s.replace('<p class="eyebrow">APRESENTAÇÃO AUDIOVISUAL</p>', '')
  s=s.replace('<h2>Apresentação <em>da identidade</em></h2>', '<h2>APRESENTAÇÃO <em>DA IDENTIDADE</em></h2>')
  replacements={
   'Esta plataforma reúne os elementos gráficos da identidade, suas regras de aplicação e ferramentas para estudar composições. O arquivo audiovisual e os materiais de referência serão incorporados nesta mesma área.':'Este manual reúne os elementos da identidade visual do LABMATTAR, seus princípios de construção, regras de aplicação e ferramentas de composição.',
   '<p>Espaço reservado para o vídeo de abertura. O material será incorporado aqui quando você selecionar o arquivo definitivo.</p><div class="film-slot" aria-label="Espaço reservado para vídeo de abertura"><p>LABMATTAR / APRESENTAÇÃO</p><div class="film-middle"><span class="play-icon" aria-hidden="true">▷</span></div><div class="film-bottom"><span>VÍDEO A INSERIR</span><span>SEM ARQUIVO PUBLICADO</span></div></div>':'<div class="film-slot" aria-label="Apresentação audiovisual indisponível"><div class="film-middle"><span>VÍDEO INDISPONÍVEL.</span></div></div>',
   'M e nove vasos do acervo':'M, LOGOTIPO E RECIPIENTES.',
   'Giros, transformações, assinaturas e transições':'GIROS, TRANSFORMAÇÕES E SEQUÊNCIAS DE MOVIMENTO.',
   'Fontes oficiais, hierarquia, exemplos e animação':'FAMÍLIAS TIPOGRÁFICAS, HIERARQUIA E REGRAS DE USO.',
   'Paleta, contraste e modos de aplicação':'PALETA CROMÁTICA, CONTRASTE E APLICAÇÕES.',
   'Construção, alinhamentos, M central e adaptação de formatos':'ESTRUTURA, ALINHAMENTOS E RELAÇÕES ENTRE ELEMENTOS.',
   'Criação de páginas, apresentações e exportações':'FERRAMENTAS DE CRIAÇÃO E APLICAÇÃO DA IDENTIDADE.',
   'Critérios editoriais, temporadas e formatos de publicação':'FORMATOS E APLICAÇÕES DA COMUNICAÇÃO DIGITAL.',
   'Recursos já disponíveis para consulta e aplicação da identidade.':'Acervo de materiais audiovisuais, documentos e estudos relacionados à identidade visual do LABMATTAR.',
   'NOVE VASOS EM VOLUME':'NOVE RECIPIENTES EM VOLUME',
   'Variações tridimensionais para observação':'PESQUISAS E EXPERIMENTAÇÕES GRÁFICAS.'
  }
  for old,new in replacements.items(): s=s.replace(old,new)
  s=re.sub(r'>(Símbolos|Motion|Tipografia|Cores|Composição|Laboratório|Mesa Unificada|Redes sociais) ↗<', lambda m:'>'+m.group(1).upper()+' ↗<', s)
  s=s.replace('>Ver capítulo<','>VER CAPÍTULO ↗<').replace('>Abrir ferramentas<','>ABRIR FERRAMENTAS ↗<')
  s=re.sub(r'<a class="archive-card" href="/aplicacoes-validadas\.html">.*?</a>', '', s, flags=re.S)
  intro_style='<style>main[aria-label="00 / Introdução"] .hero{justify-content:center;gap:0}main[aria-label="00 / Introdução"] .hero-end{display:block;margin-top:clamp(24px,4vw,55px)}main[aria-label="00 / Introdução"] .hero-end p{max-width:57ch}</style>'
  s=s.replace('</head>',intro_style+'</head>',1)
  s=apply_intro_media(s)
 # Replace any source-local menu by the one unified menu.
 s=re.sub(r'<nav class="lm-site-nav"[^>]*>.*?</nav>',"",s,flags=re.S)
 s=re.sub(r'<style id="lm-site-navigation-style">.*?</style>',"",s,flags=re.S)
 # Remove the earlier exploratory cross-navigation and its styling.
 s=re.sub(r'<nav class="lm-crossnav"[^>]*>.*?</nav>',"",s,flags=re.S)
 s=re.sub(r'<style>\.lm-crossnav\{.*?</style>',"",s,flags=re.S)
 assert "</head>" in s and "<body>" in s
 # The introduction keeps its authored opening; it shares the chapter menu.
 if area!="introducao":
  # All chapter H1 headings share exactly one typographic treatment.
  title_match = re.search(r'<h1\b[^>]*>', s, flags=re.I)
  assert title_match, f"Missing page-level H1 in {filename}"
  title_open = title_match.group(0)
  if 'class="' in title_open:
   title_open = re.sub(r'class="([^"]*)"', lambda m: 'class="' + ' '.join(dict.fromkeys(m.group(1).split()+['lm-manual-page-title'])) + '"', title_open, count=1)
  else:
   title_open = title_open[:-1] + ' class="lm-manual-page-title">'
  s = s[:title_match.start()] + title_open + s[title_match.end():]
  assert 'lm-manual-page-title' in s
  # Estrutural headings receive shared treatment; specimen / canvas headings do not.
  if area=="tipografia":
   s=s.replace('<h2 class="type-title"', '<h2 class="type-title lm-manual-section-title"')
   s=s.replace('<h2 class="type-title lm-manual-section-title" id="lm-motion-text"', '<h2 class="type-title" id="lm-motion-text"')
  if area=="composicao":
   s=s.replace('<h2>', '<h2 class="lm-manual-section-title">')
   s=s.replace('<h2 id="lmCompositionRulesTitle"', '<h2 class="lm-manual-section-title" id="lmCompositionRulesTitle"')
  assert s.count('href="/manual-headings.css')==1, f"Missing normative typography link: {filename}"
  assert s.count('href="/manual-layout.css')==1, f"Missing shared editorial layout: {filename}"
  assert s.count('lm-manual-cover')==1, f"Exactly one canonical cover is required: {filename}"
  assert s.count('src="/manual-type-roles.js')==1, f"Missing text-role classifier: {filename}"
 s=re.sub(r'<link\b(?=[^>]*\brel=["\'](?:shortcut\s+)?icon["\'])[^>]*>\s*',"",s,flags=re.I)
 s=s.replace("</head>",FAVICON+STYLE+"</head>",1)
 s=s.replace("<body>","<body>"+NAV.replace('data-area="'+area+'"','aria-current="page" data-area="'+area+'"'),1)
 s=add_chapter_footer(s,filename,area)
 p.write_text(s,encoding="utf-8")
 print(filename, "global navigation OK")
