// Єдина система анімацій. Самі рухи описано в styles.css через змінну --k (швидкість);
// тут вирішується, чи рухатися взагалі, і доігрується зникнення того, що React уже прибрав.
import { useLayoutEffect, type RefObject } from 'react';
import { getPref, onPrefs, prefsLoaded } from './prefs';

/** less — лише м'яка поява без зсувів і масштабування. */
export type Motion = 'system' | 'on' | 'less' | 'off';
export const SPEED: Record<string, number> = { slow: 1.7, normal: 1, fast: 0.55 };

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* не критично */ } };
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Система просить менше руху (у Windows — вимкнені «Ефекти анімації»). */
export const systemReduced = () => !!reduced?.matches;
export const moving = () => document.documentElement.dataset.motion !== 'off';
const speed = () => Number(document.documentElement.style.getPropertyValue('--k')) || 1;

function apply() {
  const known = prefsLoaded();
  const motion = known ? getPref<Motion>('motion', 'system') : (read('edir-motion') as Motion) || 'system';
  const lite = known ? getPref('lite', false) : read('edir-lite') === 'on';
  const root = document.documentElement;
  root.dataset.motion = motion === 'off' || (motion !== 'on' && systemReduced()) ? 'off' : motion === 'less' ? 'less' : 'on';
  root.dataset.decor = !lite && (!known || getPref('decor', true)) && root.dataset.motion === 'on' ? 'on' : 'off';
  root.dataset.lite = lite ? 'on' : 'off';
  root.style.setProperty('--k', String(SPEED[known ? getPref('speed', 'normal') : 'normal'] || 1));
  if (known) { write('edir-motion', motion); write('edir-lite', lite ? 'on' : 'off'); }
}
export function installMotion() {
  apply();
  onPrefs(apply);
  reduced?.addEventListener('change', apply);
}
/** «Усі анімації вимкнено» стосується й заставки; системне налаштування — ні, для неї є свій перемикач. */
export const introAllowed = () => (prefsLoaded() ? getPref<Motion>('motion', 'system') : read('edir-motion')) !== 'off';

/** Коротка анімація елемента; нічого не робить, якщо рух вимкнено. */
export function animate(el: Element | null | undefined, frames: Keyframe[], ms: number, easing = 'cubic-bezier(.2, .7, .3, 1)') {
  if (!el || !moving() || (document.documentElement.dataset.motion === 'less' && frames.some((f) => 'transform' in f)) || typeof el.animate !== 'function') return;
  el.animate(frames, { duration: ms * speed(), easing });
}

/** Копія, що плавно зникає на місці вже прибраного елемента. Сама програма на неї не чекає. */
function ghost(el: HTMLElement) {
  if (!moving() || el.getElementsByTagName('*').length > 900) return;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  copy.removeAttribute('role');
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
  copy.className = copy.className.replace(/\b(dialog-scrim|pick-scrim|portrait-scrim|select-pop)\b/g, '$1-ghost');
  copy.classList.add('fading');
  document.body.append(copy);
  copy.scrollTop = el.scrollTop;
  setTimeout(() => copy.remove(), 150 * speed());
}
export function useLeave(ref: RefObject<HTMLElement | null>, active: unknown = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    return () => ghost(el);
  }, [!!active]);
}
