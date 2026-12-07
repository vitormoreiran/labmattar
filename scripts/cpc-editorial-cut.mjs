const investmentPage = 'cpc-pagina-74';
const projectPhoto = 'cpc-pagina-79';
const videoPage = 'cpc-pagina-133-97';
const closingPage = 'cpc-pagina-133';
const galleryChapter = 'Registros da experiência';

function selectPages(pages, idOf) {
  const end = pages.findIndex(page => idOf(page) === investmentPage);
  const closing = [projectPhoto, videoPage, closingPage].map(id =>
    pages.find(page => idOf(page) === id));
  if (pages.length !== 117 || end !== 69 || closing.some(page => !page)) {
    throw Error('A apresentação de origem não corresponde ao recorte de Como Penso Como.');
  }
  return [...pages.slice(0, end), ...closing];
}

function projectVideos(value) {
  const lines = value.split('\n').filter(line => /^(Gastroperformance|Manifesto) https:\/\//.test(line));
  if (lines.length !== 2) throw Error('Os dois vídeos de Como Penso Como não foram encontrados.');
  return lines.join('\n');
}

export function cutPresentationHTML(html) {
  const matchPages = /<section class="export-page" id="([^"]+)"[^>]*>[\s\S]*?<\/section>/g;
  const matches = [...html.matchAll(matchPages)];
  const selected = selectPages(matches, match => match[1]);
  const keep = new Set(selected.map(match => match[1]));
  return html.replace(matchPages, (page, id) => {
    if (!keep.has(id)) return '';
    if (id === projectPhoto) return page.replace('data-reader-chapter="Investimento"', `data-reader-chapter="${galleryChapter}"`);
    if (id !== videoPage) return page;
    return page.replace(/(<p>)([\s\S]*?)(<\/p>)/, (_, open, text, close) => open + projectVideos(text) + close)
      .replace(/(<g data-page-entrance="copy">)([\s\S]*?)(<\/g>)/, (_, open, content, close) => {
        const labels = [...content.matchAll(/<text\b[^>]* y="([^"]+)"[^>]*>(Gastroperformance|Manifesto)<\/text>/g)];
        const lines = new Set(labels.map(label => label[1]));
        if (lines.size !== 2) throw Error('As duas linhas de vídeo não foram encontradas na arte.');
        return open + content.replace(/<text\b[^>]* y="([^"]+)"[^>]*>[\s\S]*?<\/text>/g,
          (line, y) => lines.has(y) ? line : '') + close;
      });
  }).replace('<span id="page-count">1 / 117</span>', `<span id="page-count">1 / ${selected.length}</span>`);
}
