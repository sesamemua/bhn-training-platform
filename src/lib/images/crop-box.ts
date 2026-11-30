export type CropRect = { left: number; top: number; width: number; height: number };

/** One crop-box interaction for DOM-based and React review adapters. No saving or uploads. */
export function createCropBox(options: {
  host: HTMLElement; read(): CropRect; write(rect: CropRect): void;
  ratio?(): number | undefined; minimum?(): { width: number; height: number };
  disabled?(): boolean;
}) {
  const host = options.host, doc = host.ownerDocument, win = doc.defaultView!;
  const oldPosition = host.style.position, oldOverflow = host.style.overflow;
  host.style.position = 'relative'; host.style.overflow = 'hidden';
  const box = doc.createElement('div'); box.tabIndex = 0; box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Crop selection'); box.setAttribute('data-crop-box', '');
  box.style.cssText = 'position:absolute;border:2px solid #e3b85b;box-shadow:0 0 0 9999px #07172577;touch-action:none;cursor:move;box-sizing:border-box;z-index:3;outline-offset:-5px;';
  host.append(box);
  let drag: { rect: CropRect; x: number; y: number; corner: string; bounds: DOMRect } | null = null;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  function current() { return options.read(); }
  function refresh() {
    let r: CropRect; try { r = current(); } catch { return; }
    box.hidden = !!options.disabled?.();
    box.style.left = `${r.left * 100}%`; box.style.top = `${r.top * 100}%`;
    box.style.width = `${r.width * 100}%`; box.style.height = `${r.height * 100}%`;
    box.setAttribute('aria-description', `Move with arrow keys. Resize using the corner buttons. Left ${Math.round(r.left * 100)}%, top ${Math.round(r.top * 100)}%, width ${Math.round(r.width * 100)}%, height ${Math.round(r.height * 100)}%.`);
  }
  function update(r: CropRect, dx: number, dy: number, corner: string) {
    if (options.disabled?.()) return;
    const next = { ...r };
    if (!corner) { next.left = clamp(r.left + dx, 0, 1 - r.width); next.top = clamp(r.top + dy, 0, 1 - r.height); }
    else {
      const sx = corner.includes('e') ? 1 : -1, sy = corner.includes('s') ? 1 : -1;
      const ax = sx === 1 ? r.left : r.left + r.width, ay = sy === 1 ? r.top : r.top + r.height;
      const maxW = sx === 1 ? 1 - ax : ax, maxH = sy === 1 ? 1 - ay : ay;
      const min = options.minimum?.() ?? { width: .03, height: .03 }, ratio = options.ratio?.();
      if (ratio && ratio > 0) {
        const desired = Math.abs(dx) >= Math.abs(dy * ratio) ? r.width + sx * dx : (r.height + sy * dy) * ratio;
        const limit = Math.min(maxW, maxH * ratio);
        next.width = clamp(desired, Math.min(limit, Math.max(min.width, min.height * ratio)), limit); next.height = next.width / ratio;
      } else { next.width = clamp(r.width + sx * dx, Math.min(min.width, maxW), maxW); next.height = clamp(r.height + sy * dy, Math.min(min.height, maxH), maxH); }
      next.left = sx === 1 ? ax : ax - next.width; next.top = sy === 1 ? ay : ay - next.height;
    }
    options.write(next); refresh();
  }
  function down(event: PointerEvent, corner: string) {
    if (options.disabled?.() || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    drag = { rect: { ...current() }, x: event.clientX, y: event.clientY, corner, bounds: host.getBoundingClientRect() };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }
  function move(event: PointerEvent) {
    if (!drag || !drag.bounds.width || !drag.bounds.height) return;
    event.preventDefault(); update(drag.rect, (event.clientX - drag.x) / drag.bounds.width, (event.clientY - drag.y) / drag.bounds.height, drag.corner);
  }
  function end() { drag = null; }
  function keys(event: KeyboardEvent, corner: string) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) || options.disabled?.()) return;
    event.preventDefault(); event.stopPropagation(); const step = event.shiftKey ? .05 : .01;
    update(current(), event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0, event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0, corner);
  }
  box.addEventListener('pointerdown', event => down(event, ''));
  box.addEventListener('keydown', event => keys(event, ''));
  for (const corner of ['nw', 'ne', 'sw', 'se']) {
    const handle = doc.createElement('button'); handle.type = 'button'; handle.setAttribute('data-crop-handle', corner);
    handle.setAttribute('aria-label', `Resize crop from ${corner.includes('n') ? 'top' : 'bottom'} ${corner.includes('w') ? 'left' : 'right'}`);
    handle.style.cssText = `position:absolute;width:22px;height:22px;min-width:22px;min-height:22px;padding:0;background:#e3b85b;border:2px solid #173b4c;border-radius:3px;touch-action:none;cursor:${corner}-resize;${corner.includes('n') ? 'top:-2px' : 'bottom:-2px'};${corner.includes('w') ? 'left:-2px' : 'right:-2px'};`;
    handle.addEventListener('pointerdown', event => down(event, corner));
    handle.addEventListener('keydown', event => keys(event, corner)); box.append(handle);
  }
  win.addEventListener('pointermove', move); win.addEventListener('pointerup', end); win.addEventListener('pointercancel', end); refresh();
  return { refresh, destroy() { win.removeEventListener('pointermove', move); win.removeEventListener('pointerup', end); win.removeEventListener('pointercancel', end); box.remove(); host.style.position = oldPosition; host.style.overflow = oldOverflow; } };
}
