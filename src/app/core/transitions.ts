/**
 * Subtle screen transitions (D-103): ~150 ms fade/slide when the screen or floor phase changes.
 * Purely cosmetic and never delays input. Off with Reduced Motion (setting or OS preference).
 */
let lastKey = '';

export function transition(root: Element, key: string, reduced: boolean): void {
  if (key === lastKey) return;
  const first = !lastKey;
  lastKey = key;
  if (first || reduced || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = root.querySelector<HTMLElement>('[data-transition]') ?? (root.firstElementChild as HTMLElement | null);
  if (!target) return;
  target.classList.remove('t-enter');
  void target.offsetWidth; // restart the animation
  target.classList.add('t-enter');
}

export function resetTransition(): void {
  lastKey = '';
}
