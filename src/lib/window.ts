// Повний екран: типовий стан під час запуску, F11 і кнопки, які заміняють рамку вікна, коли її не видно.
import { backend } from './backend';

let full = false, start = true;
const subs = new Set<() => void>();
export const onWindow = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export const isFull = () => full;
function show(next: boolean) {
  if (next === full) return;
  full = next;
  document.documentElement.dataset.full = full ? 'on' : 'off';
  subs.forEach((f) => f());
}
const win = async () => (await import('@tauri-apps/api/window')).getCurrentWindow();
async function look() { show(await (await win()).isFullscreen()); }

export async function toggleFull() {
  if (!backend.native) return;
  const w = await win(), next = !(await w.isFullscreen());
  await w.setFullscreen(next);
  show(next);
}
export const minimize = async () => (await win()).minimize();
/** Звичайне закриття: спершу допишеться незбережене (див. main.tsx). */
export const close = async () => (await win()).close();

/** Як відкривати програму: належить комп’ютеру, бо вікно з’являється ще до входу в акаунт. */
export const startsFull = () => start;
export async function loadStart(): Promise<boolean> { start = (await backend.shared.get('window')) !== 'window'; return start; }
export async function setStartsFull(v: boolean) { start = v; await backend.shared.set('window', v ? 'full' : 'window'); }

export function installWindow() {
  if (!backend.native) return;
  let held = false;
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F11' || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    // Утримана клавіша не блимає вікном.
    if (!held) { held = true; void toggleFull().catch(() => {}); }
  }, true);
  window.addEventListener('keyup', (e) => { if (e.key === 'F11') held = false; }, true);
  window.addEventListener('blur', () => { held = false; });
  // Стан міг змінитися й повз нас: засобами системи або під час запуску.
  void look().catch(() => {});
  void win().then((w) => w.onResized(() => void look().catch(() => {}))).catch(() => {});
}
