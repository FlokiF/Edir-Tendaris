// Особисті параметри вигляду. Зберігаються в акаунті, тож перемикання акаунтів їх не змішує.
import { backend } from './backend';

const values = new Map<string, unknown>();
let universe = '';
const subs = new Set<() => void>();

/** Параметри, які залежать від записів конкретного всесвіту (згорнуті гілки, приховані держави). */
const PER_UNIVERSE = new Set(['tree-collapsed', 'atlas-hidden', 'atlas-filter']);
const full = (key: string) => (PER_UNIVERSE.has(key) ? `pref:${universe}:${key}` : `pref:${key}`);

export function loadPrefs(all: [string, string][], uid: string) {
  values.clear();
  universe = uid;
  for (const [k, v] of all) {
    if (!k.startsWith('pref:')) continue;
    try { values.set(k, JSON.parse(v)); } catch { /* типове значення */ }
  }
  subs.forEach((f) => f());
}
export function getPref<T>(key: string, initial: T): T {
  const k = full(key);
  return values.has(k) ? (values.get(k) as T) : initial;
}
export function setPref(key: string, value: unknown) {
  const k = full(key);
  values.set(k, value);
  subs.forEach((f) => f());
  void backend.settings.set(k, JSON.stringify(value)).catch(() => {});
}
export const onPrefs = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };

/** Параметри 1.0.0 лежали у сховищі вікна; переносимо їх власникові старих даних один раз. */
export async function migrateOldPrefs() {
  const found: [string, string][] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i) || '';
      if (!name.startsWith('kc-pref:')) continue;
      const key = name.slice('kc-pref:'.length);
      found.push([PER_UNIVERSE.has(key) ? `pref:legacy:${key}` : `pref:${key}`, localStorage.getItem(name) || '']);
    }
  } catch { return; }
  for (const [k, v] of found) await backend.settings.set(k, v);
  await backend.settings.set('prefsMigrated', 'true');
}
