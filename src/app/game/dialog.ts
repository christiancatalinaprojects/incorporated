/**
 * In-page dialogs. The hosted playtest build runs in a sandboxed frame where the browser's
 * confirm()/prompt() are ignored, so every question is asked with our own modal instead.
 */
import { esc } from './fmt';

function open(html: string, focus: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'modal-bg';
  wrap.innerHTML = `<div class="win modal" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap);
  wrap.querySelector<HTMLElement>(focus)?.focus();
  return wrap;
}

export function askConfirm(message: string, okLabel = 'Yes', danger = false, items: string[] = [], title = 'Please confirm'): Promise<boolean> {
  return new Promise((resolve) => {
    const w = open(`<div class="titlebar">${esc(title)}</div><div class="modal-body"><p>${esc(message)}</p>${items.length ? `<ul class="remind">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
      <div class="row"><span class="grow"></span><button data-m="no">Cancel</button><button class="${danger ? 'danger' : 'primary'}" data-m="yes">${esc(okLabel)}</button></div></div>`, '[data-m="no"]');
    const done = (v: boolean) => {
      w.remove();
      document.removeEventListener('keydown', key);
      resolve(v);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') done(false);
    };
    document.addEventListener('keydown', key);
    w.addEventListener('click', (e) => {
      const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m;
      if (m) done(m === 'yes');
    });
  });
}

export function askText(title: string, placeholder = ''): Promise<string | null> {
  return new Promise((resolve) => {
    const w = open(`<div class="titlebar">${esc(title)}</div><div class="modal-body">
      <textarea id="m-text" rows="4" maxlength="500" placeholder="${esc(placeholder)}"></textarea>
      <div class="row"><span class="grow"></span><button data-m="no">Cancel</button><button class="primary" data-m="yes">Save</button></div></div>`, '#m-text');
    const done = (v: string | null) => {
      w.remove();
      resolve(v);
    };
    w.addEventListener('click', (e) => {
      const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m;
      if (m) done(m === 'yes' ? (w.querySelector<HTMLTextAreaElement>('#m-text')!.value ?? '') : null);
    });
    w.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done(null);
    });
  });
}
