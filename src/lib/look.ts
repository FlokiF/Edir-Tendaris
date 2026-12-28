// Тема та анімація запуску. Джерело правди — параметри акаунта; копія у вікні потрібна лише для того,
// щоб екран входу й заставка одразу виглядали так, як востаннє, ще до читання бази.
import { getPref, onPrefs, prefsLoaded } from './prefs';
import { introAllowed } from './motion';

export type Theme = 'dark' | 'parchment';

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* не критично */ } };

function show(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}
/** Під час запуску, до входу. */
export function bootLook() {
  show(read('edir-theme') === 'parchment' ? 'parchment' : 'dark');
  onPrefs(applyLook);
}
export function applyLook() {
  if (!prefsLoaded()) return;
  const theme: Theme = getPref<string>('theme', 'dark') === 'parchment' ? 'parchment' : 'dark';
  show(theme);
  document.documentElement.dataset.accent = getPref<string>('accent', 'gold');
  write('edir-theme', theme);
  write('edir-intro', getPref('intro', true) ? 'on' : 'off');
}
/** Чи показувати анімацію запуску (за вибором того, хто заходив востаннє). */
export const introWanted = () => read('edir-intro') !== 'off' && introAllowed();
