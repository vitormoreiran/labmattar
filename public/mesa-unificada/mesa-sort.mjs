export const gripMarkup = '<span class="mesa-sort-grip" aria-hidden="true" title="Arraste para reordenar"></span>';

export function sortGrip() {
  const template = document.createElement('template');
  template.innerHTML = gripMarkup;
  return template.content.firstElementChild;
}

export function relativeIndex(from,to,after) {
  return to + Number(after) - Number(from < to);
}

function scrollParent(root,axis) {
  for (let parent = root; parent && parent !== document.body; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const vertical = /(auto|scroll)/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight;
    const horizontal = axis === 'x' && /(auto|scroll)/.test(style.overflowX) && parent.scrollWidth > parent.clientWidth;
    if (vertical || horizontal) return parent;
  }
  return document.scrollingElement;
}

export function sortable(root,{
  selector, key = row => row.id, group = () => '', allowed = () => true,
  layout = 'y', disabled = () => false, sticky, move,
}) {
  if (!document.querySelector('link[data-mesa-sort]')) {
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = '/mesa-unificada/mesa-sort.css';
    sheet.dataset.mesaSort = '';
    document.head.append(sheet);
  }
  let drag;
  const rows = () => [...root.querySelectorAll(selector)];
  const matches = (source,row) => allowed(row) && group(source) === group(row);
  const focusTarget = row => row?.matches('button') ? row : row?.querySelector(':scope > summary, :scope > button, [data-sort-focus]');
  const flow = () => typeof layout === 'function' ? layout() : layout;

  function cancel() {
    if (!drag) return;
    const {source,handle,target,id,frame} = drag;
    drag = null;
    cancelAnimationFrame(frame);
    delete source.dataset.sortDragging;
    if (target) delete target.dataset.sortDrop;
    if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
  }

  function refresh() {
    if (drag && !root.contains(drag.source)) cancel();
    const list = rows();
    for (const row of list) {
      row.dataset.sortItem = '';
      const enabled = allowed(row) && list.some(other=>other!==row && matches(row,other));
      row.toggleAttribute('data-sortable',enabled);
      const focus = focusTarget(row);
      if (enabled) focus?.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight');
      else focus?.removeAttribute('aria-keyshortcuts');
    }
  }

  function update(scroll) {
    const {x,y,source,scroller,axis} = drag;
    if (drag.target) delete drag.target.dataset.sortDrop;
    drag.target = null;
    const pageScroll = scroller === document.scrollingElement;
    const screen = pageScroll
      ? {left:0,top:0,right:innerWidth,bottom:innerHeight} : scroller.getBoundingClientRect();
    const area = root.getBoundingClientRect();
    const top = Math.max(0,screen.top,sticky?.()?.getBoundingClientRect().bottom ?? 0);
    const bottom = Math.min(screen.bottom,innerHeight);
    const left = Math.max(0,screen.left,area.left-12), right = Math.min(innerWidth,screen.right,area.right+12);
    const minY = pageScroll ? Math.max(top,area.top-14) : top;
    const maxY = pageScroll ? Math.min(bottom,area.bottom+14) : bottom;
    if (x < left || x > right || y < minY || y > maxY) return false;
    const startX = scroller.scrollLeft, startY = scroller.scrollTop;
    const speed = (p,min,max) => {
      const zone = Math.min(48,(max-min)/3);
      const edge = p < min+zone ? p-min-zone : Math.max(0,p-max+zone);
      return Math.sign(edge)*Math.min(18,Math.ceil(Math.abs(edge)/3));
    };
    if (scroll) {
      if (axis === 'x' && scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft += speed(x,left,right);
      else scroller.scrollTop += speed(y,top,bottom);
    }
    let nearest, closest = Infinity;
    for (const row of rows()) {
      const box = row.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const dx = Math.max(box.left-x,0,x-box.right), dy = Math.max(box.top-y,0,y-box.bottom);
      const distance = Math.hypot(dx,dy);
      if (distance < closest) {
        nearest = {row,box};
        closest = distance;
      }
    }
    if (nearest && nearest.row !== source && matches(source,nearest.row)) {
      const {box,row} = nearest;
      const after = axis === 'y' ? y >= box.top+box.height/2
        : y > box.bottom || (y >= box.top && x >= box.left+box.width/2);
      drag.target = row;
      drag.after = after;
      row.dataset.sortDrop = (axis === 'y' ? 'y-' : 'x-')+(after ? 'after' : 'before');
    }
    return scroller.scrollLeft !== startX || scroller.scrollTop !== startY;
  }

  function schedule() {
    if (drag.frame) return;
    drag.frame = requestAnimationFrame(()=>{
      drag.frame = 0;
      if (update(true)) schedule();
    });
  }

  function finish(source,target,after,keyboard = false) {
    const from = key(source), to = key(target);
    const list = rows().filter(row=>matches(source,row));
    const index = list.indexOf(source), targetIndex = list.indexOf(target);
    if (targetIndex < 0 || relativeIndex(index,targetIndex,after) === index) return;
    Promise.resolve(move(from,to,after)).then(result=>{
      if (result === false) return;
      const settled = rows().find(row=>key(row)===(typeof result === 'string' ? result : from));
      if (keyboard) focusTarget(settled)?.focus({preventScroll:true});
      settled?.scrollIntoView({block:'nearest',inline:'nearest'});
    });
  }

  root.addEventListener('pointerdown',event=>{
    const handle = event.target.closest('.mesa-sort-grip');
    const source = handle?.closest(selector);
    if (!source?.hasAttribute('data-sortable') || handle.closest('[data-sort-item]') !== source ||
        drag || !event.isPrimary || event.button !== 0 || disabled()) return;
    const axis = flow();
    drag = {source,handle,axis,scroller:scrollParent(source,axis),id:event.pointerId,startX:event.clientX,startY:event.clientY};
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  });
  root.addEventListener('pointermove',event=>{
    if (drag?.id !== event.pointerId) return;
    if (!drag.active && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) < 5) return;
    drag.active = true;
    drag.source.dataset.sortDragging = '';
    drag.x = event.clientX;
    drag.y = event.clientY;
    schedule();
  });
  root.addEventListener('pointerup',event=>{
    if (drag?.id !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.active) update(false);
    const {source,target,after} = drag;
    cancel();
    if (target && !disabled()) finish(source,target,after);
  });
  for (const type of ['pointercancel','lostpointercapture']) {
    root.addEventListener(type,event=>{ if (drag?.id === event.pointerId) cancel(); });
  }
  root.addEventListener('click',event=>{
    if (!event.target.closest('.mesa-sort-grip')) return;
    event.preventDefault();
    event.stopPropagation();
  },true);
  root.addEventListener('keydown',event=>{
    if (event.defaultPrevented || !event.altKey || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key) || disabled()) return;
    const source = event.target.closest(selector);
    if (!source?.hasAttribute('data-sortable') || event.target !== focusTarget(source)) return;
    event.preventDefault();
    event.stopPropagation();
    const list = rows().filter(row=>matches(source,row));
    const after = ['ArrowDown','ArrowRight'].includes(event.key);
    const target = list[list.indexOf(source)+(after ? 1 : -1)];
    if (target) finish(source,target,after,true);
  });
  window.addEventListener('keydown',event=>{
    if (!drag || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  },true);
  return {refresh,cancel};
}
