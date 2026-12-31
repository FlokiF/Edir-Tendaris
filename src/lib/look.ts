// Тема та анімація запуску. Джерело правди — параметри акаунта; копія у вікні потрібна лише для того,
// щоб екран входу й заставка одразу виглядали так, як востаннє, ще до читання бази.
import { getPref, onPrefs, prefsLoaded } from './prefs';
import { introAllowed } from './motion';
import { amethystLook, isTheme, themeOf, type AmethystLook, type Theme } from './theme';

export type { Theme };

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* не критично */ } };

function show(theme: Theme, look: Partial<AmethystLook>) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  // Прозорість обмежена: навіть найбільша лишає під текстом досить темну основу.
  const vars: [string, number | undefined][] = [['--am-glow', look.glow], ['--am-light', look.light], ['--am-solid', look.glass === undefined ? undefined : 1 - look.glass * 0.42], ['--am-deco', look.deco]];
  for (const [k, v] of vars) { if (theme === 'amethyst' && typeof v === 'number') root.style.setProperty(k, String(Math.round(v * 1000) / 1000)); else root.style.removeProperty(k); }
  if (theme === 'amethyst') root.dataset.amMotion = look.motion === 'off' || look.motion === 'calm' ? look.motion : 'full';
  else delete root.dataset.amMotion;
}
/** Під час запуску, до входу. */
export function bootLook() {
  const theme = read('edir-theme');
  let look: Partial<AmethystLook> = {};
  try { look = JSON.parse(read('edir-amethyst') || '{}') || {}; } catch { /* типовий вигляд */ }
  show(isTheme(theme) ? theme : 'dark', look);
  onPrefs(applyLook);
}
export function applyLook() {
  if (!prefsLoaded()) return;
  const theme = themeOf(), look = amethystLook();
  show(theme, look);
  document.documentElement.dataset.accent = getPref<string>('accent', 'gold');
  write('edir-theme', theme);
  write('edir-amethyst', JSON.stringify(look));
  write('edir-intro', getPref('intro', true) ? 'on' : 'off');
}
/** Чи показувати анімацію запуску (за вибором того, хто заходив востаннє). */
export const introWanted = () => read('edir-intro') !== 'off' && introAllowed();
