/**
 * Minimal DOM morphing (D-102). Screens are still written as HTML strings, but instead of
 * replacing the page we patch the live DOM to match: unchanged nodes stay put, so scroll
 * position, focus, text being typed, open <details> and the battle canvas all survive.
 *
 * Rules:
 *  - Elements match by tag name plus key (id or data-key). Unkeyed siblings match by position.
 *  - Attributes are synced; form state (value / checked / selected) is synced from the new
 *    markup except for the field the player is typing in.
 *  - <details> keeps the player's open/closed choice unless the markup sets data-force-open.
 *  - Elements marked data-morph="skip" (e.g. the battle canvas) are never touched once present.
 */

const keyOf = (n: Node): string | null => (n.nodeType === 1 ? (n as Element).id || (n as Element).getAttribute('data-key') : null);

function sameNode(a: Node, b: Node): boolean {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  return (a as Element).tagName === (b as Element).tagName && keyOf(a) === keyOf(b);
}

function syncAttributes(from: Element, to: Element): void {
  for (const { name } of Array.from(from.attributes)) {
    if (!to.hasAttribute(name) && !(from.tagName === 'DETAILS' && name === 'open')) from.removeAttribute(name);
  }
  for (const { name, value } of Array.from(to.attributes)) {
    if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  }
}

function syncFormState(from: Element, to: Element): void {
  if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) {
    if (from.type === 'checkbox' || from.type === 'radio') from.checked = to.hasAttribute('checked');
    else if (document.activeElement !== from) from.value = to.getAttribute('value') ?? '';
  } else if (from instanceof HTMLTextAreaElement && to instanceof HTMLTextAreaElement) {
    if (document.activeElement !== from) from.value = to.value;
  } else if (from instanceof HTMLDetailsElement && to instanceof HTMLDetailsElement) {
    if (to.hasAttribute('data-force-open')) from.open = true;
  }
}

function patch(from: Node, to: Node): void {
  if (from.nodeType === 3 || from.nodeType === 8) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return;
  }
  const fe = from as Element;
  const te = to as Element;
  if (fe.getAttribute('data-morph') === 'skip') return;
  syncAttributes(fe, te);
  patchChildren(fe, te);
  syncFormState(fe, te);
  if (fe instanceof HTMLSelectElement) {
    const sel = te.querySelector('option[selected]') as HTMLOptionElement | null;
    fe.value = sel ? sel.value : (fe.options[0]?.value ?? '');
  }
}

function patchChildren(from: Node, to: Node): void {
  const wanted = Array.from(to.childNodes);
  const keyed = new Map<string, Node>();
  for (const n of Array.from(from.childNodes)) {
    const k = keyOf(n);
    if (k) keyed.set(k, n);
  }
  let i = 0;
  for (const next of wanted) {
    let cur: Node | null = from.childNodes[i] ?? null;
    const k = keyOf(next);
    if (k && keyed.has(k)) {
      const match = keyed.get(k)!;
      if (match !== cur) from.insertBefore(match, cur);
      cur = match;
    }
    if (cur && sameNode(cur, next)) patch(cur, next);
    else from.insertBefore(next, cur); // moves the new node out of the template
    i++;
  }
  while (from.childNodes.length > wanted.length) from.removeChild(from.lastChild!);
}

/** Make `root`'s children match `html`, touching only what changed. */
export function morph(root: Element, html: string): void {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  patchChildren(root, tpl.content);
}
