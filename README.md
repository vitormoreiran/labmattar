# LABMATTAR — identidade, Motion e Laboratório

Este repositório contém código de dois produtos com **deploys independentes**: site institucional/portfólio em labmattar.com e manual de identidade/ferramentas em identidade.labmattar.com. O código pode conviver no GitHub; os Workers e artefatos publicados não devem ser misturados. As instruções de publicação estão em [site-oficial/README.md](site-oficial/README.md).

## Separação das publicações

- **https://identidade.labmattar.com/inicio**: manual, capítulos, símbolos, Matriz, Laboratório, editor de composição, cartão de e-mail e todo material da identidade. Serviço separado `labmattar-identidade`, gerado de `dist/client` e `dist/server` pelo `scripts/build-identity.mjs`.
- **https://labmattar.com/**: site institucional, portfólio e apresentações, sem páginas, assets ou API exclusivos do manual. Serviço histórico `mattar-portfolio`, gerado da base recuperada de `site-oficial/` com as publicações institucionais.
- Os Workers, as configurações, os artefatos e os fluxos de publicação são independentes, embora compartilhem um repositório.
- A transferência do domínio oficial da identidade não é automática: veja `docs/domain-separation.md` antes de qualquer alteração Cloudflare.

## Fonte canônica e revisão

- `main` é a única fonte vigente para a prévia compartilhada. Branches de trabalho passam por integração; não publicam a prévia nem os domínios oficiais.
- A prévia expõe `/preview-release.json` com o SHA exato. Não reutilizar builds anteriores sem conferir a revisão.
- As capas normativas apresentam apenas Título e Corpo. A Introdução preserva a abertura autoral. O teste de coerência impede a reintrodução dos metadados removidos.
- Os fluxos oficiais permanecem separados e manuais. Nenhum merge do manual autoriza publicação em produção.

## Referências vigentes

- Manual: capítulos 00 Introdução, 01 Tipografia, 02 Cores, 03 Símbolos, 04 Motion, 05 Composição, 06 Redes Sociais e 07 Mesa Unificada. A ordem vem de [design/identity-system.json](design/identity-system.json).
- Matriz atual: /motion/matriz/index.html; código em tools/matriz-vetorial/. Os oito roteiros aprovados e suas geometrias são a referência. A interface não é reconstruída pelo Laboratório.
- /editor/ e o editor de contornos são legados preservados para abrir trabalhos anteriores. Não são o acesso principal à Matriz atual.
- Mesa Unificada: /laboratorio.html é a entrada única do capítulo 07 para o ambiente de trabalho mantido separadamente. O caminho histórico é preservado. A prévia atual é https://labmattar-mesa-previa.vitormoreiran.workers.dev/mesa-unificada#portfolio. O endereço definitivo deverá ser confirmado antes da entrega oficial.
- Compor: /compor.html?studio=1. O acesso direto preserva a ferramenta e os trabalhos anteriores; não constitui uma segunda mesa no manual.
- Cartão MATTAR: /assinatura-email.html, preservado no endereço direto e no menu Ferramentas do editor. Composição personalizada em PNG e GIF, com formatos para cartão digital e Gmail / Google Workspace. Começa com fundo Papel, texto e marca em Preto e forma em Vermelho. A paleta permite escolher as três tintas separadamente. O menu abre outras ferramentas em outra aba para preservar a edição atual.
- Fontes vigentes: Univers LT Std 45 Light e Perpetua Titling MT Light. O manifesto content/identity-fonts.json registra os arquivos exatos; scripts/prepare-identity-kit.py verifica e prepara /identidade-kit/fontes-vigentes.zip.
- Tipografia: Título, Subtítulo, Corpo e Detalhe, definidos em public/manual-headings.css. A Introdução e o índice preservam as aberturas autorais; suas exceções são explicitadas no contrato de layout.

## Aplicações validadas

O manifesto registra as referências e os estados do sistema; o CSS executa a tipografia e a grade. As verificações devem detectar divergências entre esses arquivos. Recursos disponíveis não tornam uma aplicação aprovada.

O tratamento preto de leitura é ajustável de 0% a 80%, com atalhos 0%, 20%, 40% e 60%. Novas composições começam em 40%; projetos anteriores conservam o valor salvo ou o padrão legado de 20%. A intensidade acompanha a fotografia e seu recorte; não substitui a conferência de leitura no tamanho real. Novas composições recomendam branco puro sobre vermelho; projetos anteriores conservam seu perfil de cor até o usuário escolher novamente a cor do fundo ou Padrão.

As 12 escolhas do autor estão registradas em content/application-review-approved.json e em /aplicacoes-validadas.html. Azul editorial, marrom de apoio e redução digital permanecem definidos. A revisão de 04/12/2026 substitui H/4 pelo módulo X, a profundidade da reentrância superior do M, apenas para a assinatura; as superfícies e formas cromáticas substituem a antiga lógica de acentos. O manifesto vigente prevalece sobre o caderno histórico. O M Elemento aceita posição vertical e legenda; o título permite escolher a fonte de cada palavra. A assinatura vale para todo o documento. Contraste baixo pede confirmação para exportação como estudo. Os motions na galeria do capítulo Motion reproduzem automaticamente em loop silencioso quando visíveis; clicar no quadro pausa ou retoma, sem botões sobre o vídeo. Respeitar movimento reduzido e manter a pausa individual. Nas demais aplicações, a reprodução permanece iniciada pelo leitor. O papel continua removido da exibição e das composições. /validacao-identidade.html conserva o caderno original de comparação.

## Produção e publicação

PNG, PDF, HTML e MP4 usam a cena lógica do Laboratório. PDF incorpora fontes e preserva texto e vetores; PNG/PDF capturam o quadro escolhido do motion. HTML conserva os movimentos. MP4 usa H.264, 30 fps e não contém áudio. A exportação não publica o projeto.

Para o capítulo 4, exporte HTML, prepare um pacote com scripts/prepare-chapter4-publication.mjs, revise as mídias, marque o manifesto como published e envie por PR. Consulte as instruções completas em site-oficial/README.md.

Projetos ficam no navegador e podem ser transferidos por JSON. Fotografias locais são incorporadas ao JSON; vídeos locais dependem do original ou do HTML com mídia incorporada. O acervo público usa um índice de 19 projetos; atualizar arquivos no Drive exige atualizar o índice. PPTX, intercâmbio After Effects, perfis de gráfica e o formato 4:5 são desenvolvimento futuro.

## Desenvolvimento

Use Node 22.13+ e terminal Bash/WSL para a compilação principal. Execute npm ci. A preparação das páginas está descrita em .github/workflows/preview-cloudflare.yml; os scripts de design/ continuam necessários. Não editar saídas compiladas para corrigir o conteúdo.

Na Matriz: npm ci --prefix tools/matriz-vetorial, npm test --prefix tools/matriz-vetorial e npm run build --prefix tools/matriz-vetorial. Depois execute node scripts/prepare-motion.mjs. O catálogo, os JSONs e a galeria são gerados dos mesmos projetos; vídeos divergentes bloqueiam a preparação.

## Preservação

- Preservar os SVGs, modelos, roteiros e interface aprovados da Matriz.
- Preservar site-oficial/: é a base congelada de recuperação, protegida por hashes.
- Validar em prévia antes de integrar ao main. A publicação oficial ocorre pelo workflow autorizado, sem substituir rotas existentes.
- O ZIP antigo e as branches anteriores são históricos. O build usa os fontes versionados.
- Original, estudo, export e cache têm funções diferentes. Limpeza do acervo exige conferência de dependências e não faz parte dos blocos 1–3.
