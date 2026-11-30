import { assetURL } from './acervo-reference.mjs';

const target = document.getElementById('gallery-preview');
const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};
const mediaURL = (folder, file) => '/mesa-media/' + [folder, ...file.split('/')].map(encodeURIComponent).join('/');

function image(project, slide) {
  const img = element('img');
  img.src = slide.asset_key ? assetURL(slide.asset_key) : mediaURL(project.folder, slide.display_file || slide.file);
  img.alt = slide.alt || project.title;
  img.loading = 'lazy';
  return img;
}

function renderProject(project, index) {
  const article = element('article');
  const detail = element('p', [project.category, project.year].filter(Boolean).join(' · '));
  article.append(detail, element(index === 0 ? 'h1' : 'h2', project.title));
  const intro = element('div');
  intro.className = 'portfolio-intro';
  intro.append(element('p', project.summary), ...project.body.map(text => element('p', text)));
  article.append(intro);
  const slides = project.slides.filter(slide => slide.included);
  const cover = slides.find(slide => slide.type === 'image' && slide.file === project.cover);
  const sequence = project.cover_mode === 'sequence' ? (project.cover_sequence ?? []).map(file=>
    project.slides.find(slide=>slide.file===file&&slide.type==='image'&&!slide.missing&&!slide.sync_error)).filter(Boolean) : [];
  if (sequence.length > 1) {
    const reel = element('div');
    reel.className = 'portfolio-cover portfolio-cover-sequence';
    const covers = sequence.map((slide,index)=>{
      const img = image(project,slide);
      img.classList.toggle('is-active',index===0);
      if (index) img.alt = '';
      return img;
    });
    reel.append(...covers);
    article.append(reel);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let active = 0;
      setInterval(()=>{
        if (document.hidden) return;
        covers[active].classList.remove('is-active');
        active = (active+1)%covers.length;
        covers[active].classList.add('is-active');
      },1000*(project.cover_interval ?? 5));
    }
  } else if (cover) {
    const img = image(project, cover);
    img.className = 'portfolio-cover';
    article.append(img);
  }
  const gallery = element('ul');
  for (const slide of slides) {
    const item = element('li'), figure = element('figure');
    if (slide.type === 'youtube') {
      const player = element('iframe');
      player.title = slide.alt || 'Vídeo do YouTube';
      player.src = 'https://www.youtube-nocookie.com/embed/' + slide.youtube_id;
      player.loading = 'lazy'; player.allowFullscreen = true;
      figure.append(player);
    } else {
      figure.append(image(project, slide));
    }
    figure.append(element('figcaption', slide.caption_official));
    item.append(figure); gallery.append(item);
  }
  article.append(gallery);
  return article;
}

try {
  const response = await fetch('/mesa-api/portfolio/state');
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  const projects = data.state.projects.filter(p => p.active !== false);
  target.replaceChildren(...projects.map(renderProject));
  if (!projects.length) target.append(element('p', 'Nenhuma obra ativa na prévia.'));
} catch (error) {
  document.getElementById('error').textContent = error.message || 'Prévia indisponível.';
}
