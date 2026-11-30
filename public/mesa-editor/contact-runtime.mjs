import { i as loadReact } from '/assets/framework-CXnKph_e.js';
import { getLanguage, setLanguage } from '/assets/i18n.js';
import { siteVersionEndpoint } from './site-version.mjs';

const React = loadReact();
const embedded = window.parent !== window && new URLSearchParams(location.search).get('mesa') === '1';
const selector = '[data-contact-field]';
const linkLabels = {pt:'Abrir link',en:'Open link',es:'Abrir enlace'};

export function contactLink(kind,value) {
  value = value?.trim();
  if (!value) return undefined;
  if (kind === 'email') return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) ? 'mailto:'+value : undefined;
  if (kind === 'url') {
    const url = URL.parse(value);
    return url && ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  }
  const digits = value.replace(/\D/g,'');
  if (!/^\+?[0-9 ().-]+$/.test(value) || !/^\d{8,15}$/.test(digits)) return undefined;
  if (kind === 'whatsapp') return value.startsWith('+') ? 'https://wa.me/'+digits : undefined;
  return 'tel:'+(value.startsWith('+')?'+':'')+digits;
}

export function renderContactEntries({entries,language}) {
  const h = React.createElement;
  const cards = (entries ?? []).map(entry=>{
    const local = entry.copy[language];
    const fallback = Object.values(entry.copy).find(value=>value.label.trim());
    if (!fallback) return null;
    const field = name => ({'data-contact-field':name,'data-contact-entry':entry.id});
    const link = (kind,label) => {
      const href = contactLink(kind,entry[kind]);
      return href ? h('a',{...field(kind),href,key:kind},label) : null;
    };
    const label = local.label.trim() || fallback.label;
    const body = local.body.trim() || (local.label.trim() ? '' : fallback.body);
    const channels = entry.type === 'contact'
      ? [link('email',entry.email),link('phone',entry.phone),link('whatsapp','WhatsApp · '+entry.whatsapp)]
      : [link('url',linkLabels[language])];
    return h('section',{className:'chapter5-entry',key:entry.id},
      h('h3',field('label'),label),
      body ? h('p',field('body'),body) : null,
      channels.some(Boolean) ? h('div',{className:'chapter5-entry-links'},channels) : null,
    );
  }).filter(Boolean);
  return cards.length ? React.createElement('div',{className:'chapter5-entries'},cards) : null;
}

export function useContactDraft() {
  const [state,setState] = React.useState(null);
  const [language,setCurrentLanguage] = React.useState(getLanguage);
  React.useEffect(() => {
    const endpoint = siteVersionEndpoint('/mesa-api/contact');
    let mounted = true;
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/mesa-editor/contact-preview.css';
    document.head.append(style);
    const report = (type,detail) => window.parent.postMessage({type,...detail},location.origin);
    function notifyLanguage(event) {
      const next = event.detail?.language || getLanguage();
      setCurrentLanguage(next);
      if (embedded) report('mesa:contact-language',{language:next});
    }
    function receive(event) {
      if (event.source !== window.parent || event.origin !== location.origin || event.data?.type !== 'mesa:contact-draft') return;
      const {state,language} = event.data;
      if (!state?.copy?.[language]) return;
      setState(state);
      setCurrentLanguage(language);
      if (getLanguage() !== language) setLanguage(language);
    }
    function activate(event) {
      if (event.type === 'keydown' && event.key === 'Escape') {
        report('mesa:contact-dismiss');
        return;
      }
      if (event.type === 'keydown' && !['Enter',' '].includes(event.key)) return;
      if (!(event.target instanceof Element)) return;
      const field = event.target.closest(selector);
      if (!field) {
        if (event.target.closest('a[href]')) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      if (event.type === 'click' && getSelection()?.toString()) return;
      event.preventDefault();
      report('mesa:contact-edit',{field:field.dataset.contactField,entryId:field.dataset.contactEntry});
    }
    function prepareTargets() {
      for(const field of document.querySelectorAll(selector)) {
        field.tabIndex = field.textContent.trim() ? 0 : -1;
        field.title = 'Clique para editar';
      }
    }
    window.addEventListener('mattar:language-changed',notifyLanguage);
    if (!embedded) {
      fetch(endpoint,{cache:'no-store'}).then(r=>r.ok?r.json():null).then(value=>{
        if(mounted && value) setState(value.state);
      }).catch(()=>{});
      return () => {
        mounted = false;
        style.remove();
        window.removeEventListener('mattar:language-changed',notifyLanguage);
      };
    }
    const panel = document.querySelector('.chapter5-contact');
    const observer = new MutationObserver(prepareTargets);
    observer.observe(panel,{childList:true,characterData:true,subtree:true});
    prepareTargets();
    window.addEventListener('message',receive);
    document.addEventListener('click',activate,true);
    document.addEventListener('keydown',activate,true);
    report('mesa:contact-ready',{language:getLanguage()});
    return () => {
      observer.disconnect();
      style.remove();
      window.removeEventListener('mattar:language-changed',notifyLanguage);
      window.removeEventListener('message',receive);
      document.removeEventListener('click',activate,true);
      document.removeEventListener('keydown',activate,true);
    };
  },[]);
  const copy = state?.copy?.[language];
  return copy ? {pages:{'cap5-contato':{...copy,email:state.email,phone:state.phone,entries:state.entries,language}}} : null;
}
