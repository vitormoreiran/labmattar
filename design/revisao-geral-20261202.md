# LABMATTAR — revisão transversal antes da curadoria

Revisão de 02/12/2026, base 73fed2c24393c204e47af042ed533b7c4b2fc95a. A versão base passou em Validar LABMATTAR e Publicar previa LABMATTAR. Este registro separa estrutura, decisões vigentes e curadoria pendente. Não é autorização de publicação oficial.

| Capítulo | Fonte | Conferência / condição de fechamento |
| --- | --- | --- |
| 00 Introdução | design/inicio.html | Abertura e índice preservados; inserção do filme preparada em design/introducao-midia.json. O filme é pendente de curadoria. |
| 01 Tipografia | design/tipografia.html | Univers LT Std 45 Light, Perpetua Titling MT Light, quatro tratamentos e hierarquia. Conferir os exemplos no tamanho de leitura. |
| 02 Cores | design/cores.html | Base neutra, cinco cores da paleta, branco puro sobre vermelho, azul sem foto, contraste e tratamento de leitura de 40% como ponto inicial. CMYK é estimativa, não especificação de gráfica. |
| 03 Símbolos | public/manual.html + design/revise-symbols-hierarchy.py | M e MATTAR autônomos, recipientes, variantes 3D, limites de redução e área de proteção. Normalização de vocabulário sem modificar vetores ou modelos. |
| 04 Motion | design/motion.html + scripts/prepare-motion.mjs | Roteiros e fontes originais preservados. M Expandido somente estático; movimento iniciado pelo leitor. |
| 05 Composição | design/composicao.html | Seis seções; 21 campos de mídia. Estrutura e geometria permanecem; curadoria em design/composicao-imagens.json. |
| 06 Redes Sociais | design/redes.html | Cinco seções, 17 superfícies e um perfil; 16 campos de mídia e vídeo de registro opcional. Curadoria em design/redes-imagens.json. |
| 07 Laboratório | design/laboratorio.html | Entrada única para a Mesa Unificada, cuja prévia foi conferida no navegador. Ferramentas, apresentações e arquivos antigos preservados nas rotas diretas. URL definitiva pendente. |

## Inserções
- Introdução: vídeo e poster opcional em `design/introducao-midia.json`.
- Composição: 21 campos em `design/composicao-imagens.json`, incluindo A compartilhado, B01–B15 e C01–C05.
- Redes Sociais: 16 campos em `design/redes-imagens.json`, incluindo R01 (poster e vídeo opcional).
- Conferir autoria, crédito, coerência dos projetos, foco, contraste e leitura. Referências existentes não são aprovação de imagens definitivas.

## Verificações
O build insere navegação e rodapé compartilhados sem alterar as páginas de documentos. Testes da revisão preservam as rotas antigas, arquivos de apresentação, identidade e estrutura. As verificações do novo commit precisam terminar antes de considerar a prévia atualizada. Conferência humana desktop/mobile e revisão das mídias são condições da entrega; não foram substituídas por validação de código.

Mesa Unificada mantida separadamente; nenhum arquivo da Mesa, domínio oficial ou site institucional foi alterado.
