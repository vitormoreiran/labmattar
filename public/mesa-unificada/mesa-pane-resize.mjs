export function resizePane(handle, {key, initial, min, max, direction, apply}) {
  const storage = handle.ownerDocument.defaultView.localStorage;
  let size = initial;
  try { size = Number(storage.getItem(key)) || initial; } catch {}
  function setSize(value, save = false) {
    size = Math.max(min, Math.min(max(), Math.round(value)));
    apply(size);
    handle.setAttribute('aria-valuemax', max());
    handle.setAttribute('aria-valuenow', size);
    if (save) try { storage.setItem(key, String(size)); } catch {}
  }
  handle.setAttribute('aria-valuemin', min);
  setSize(size);
  let drag;
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {id:event.pointerId, x:event.clientX, size};
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) setSize(drag.size + direction * (event.clientX - drag.x));
  });
  handle.addEventListener('lostpointercapture', () => {
    drag = null;
    setSize(size, true);
  });
  handle.addEventListener('keydown', event => {
    const change = {ArrowLeft:-16 * direction, ArrowRight:16 * direction}[event.key];
    if (change === undefined && !['Home','End'].includes(event.key)) return;
    event.preventDefault();
    setSize(event.key === 'Home' ? min : event.key === 'End' ? max() : size + change, true);
  });
}
