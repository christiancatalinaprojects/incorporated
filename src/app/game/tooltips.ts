/**
 * Tooltips for anything with data-tip: hover or keyboard focus on desktop, long-press on touch.
 * A long-press that shows a tip swallows the click that follows, so it never triggers a button.
 */
let el: HTMLDivElement | null = null;
let current: HTMLElement | null = null;
let pressTimer = 0;
let swallowClick = false;

function show(target: HTMLElement): void {
  const text = target.dataset.tip;
  if (!text) return;
  el ??= Object.assign(document.createElement('div'), { id: 'tip', role: 'tooltip' });
  if (!el.isConnected) document.body.appendChild(el);
  el.textContent = text;
  el.hidden = false;
  current = target;
  const r = target.getBoundingClientRect();
  const w = Math.min(320, window.innerWidth - 16);
  el.style.maxWidth = `${w}px`;
  const tw = el.offsetWidth;
  const th = el.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - tw / 2), window.innerWidth - tw - 8);
  let y = r.bottom + 6;
  if (y + th > window.innerHeight - 8) y = Math.max(8, r.top - th - 6);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

function hide(): void {
  if (el) el.hidden = true;
  current = null;
}

const tipTarget = (e: Event) => (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;

export function installTooltips(): void {
  document.addEventListener('pointerover', (e) => {
    if ((e as PointerEvent).pointerType === 'touch') return;
    const t = tipTarget(e);
    if (t && t !== current) show(t);
    else if (!t) hide();
  });
  document.addEventListener('focusin', (e) => {
    const t = tipTarget(e);
    if (t) show(t);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('pointerdown', (e) => {
    clearTimeout(pressTimer);
    if (e.pointerType !== 'touch') return hide();
    const t = tipTarget(e);
    if (current && !t) hide();
    if (!t) return;
    pressTimer = window.setTimeout(() => {
      show(t);
      swallowClick = true;
    }, 450);
  });
  const cancel = () => clearTimeout(pressTimer);
  document.addEventListener('pointerup', cancel);
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('pointermove', (e) => e.pointerType === 'touch' && Math.abs(e.movementX) + Math.abs(e.movementY) > 6 && cancel());
  document.addEventListener(
    'click',
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  document.addEventListener('contextmenu', (e) => tipTarget(e) && e.preventDefault());
}
