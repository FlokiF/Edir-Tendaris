// Особисті параметри вигляду. Зберігаються в акаунті, тож перемикання акаунтів їх не змішує.
import { backend } from './backend';

const values = new Map<string, unknown>();
let universe = '';
let loaded = false;
let changedAt: Record<string, number> = {};
const subs = new Set<() => void>();

/** Параметри, які залежать від записів конкретного всесвіту (згорнуті гілки, приховані держави). */
const PER_UNIVERSE = new Set(['tree-collapsed', 'atlas-hidden', 'atlas-filter']);
const full = (key: string) => (PER_UNIVERSE.has(key) ? `pref:${universe}:${key}` : `pref:${key}`);

export function loadPrefs(all: [string, string][], uid: string) {
  values.clear();
  changedAt = {};
  universe = uid;
  loaded = true;
  for (const [k, v] of all) {
    if (k === 'prefsAt') { try { changedAt = { ...JSON.parse(v) }; } catch { /* почнемо спочатку */ } }
    if (!k.startsWith('pref:')) continue;
    try { values.set(k, JSON.parse(v)); } catch { /* типове значення */ }
  }
  subs.forEach((f) => f());
}
export const prefsLoaded = () => loaded;
export function getPref<T>(key: string, initial: T): T {
  const k = full(key);
  return values.has(k) ? (values.get(k) as T) : initial;
}
export function setPref(key: string, value: unknown) {
  const k = full(key);
  values.set(k, value);
  subs.forEach((f) => f());
  void backend.settings.set(k, JSON.stringify(value)).catch(() => {});
  touchPrefs([k]);
}
/** Коли який параметр міняли: знадобиться, щоб об’єднувати налаштування з різних пристроїв. */
export function touchPrefs(keys: string[]) {
  const at = Date.now();
  for (const k of keys) changedAt[k] = at;
  void backend.settings.set('prefsAt', JSON.stringify(changedAt)).catch(() => {});
}
/** Прийняти параметри з іншого комп’ютера разом із їхнім часом: інакше вони щоразу виглядали б щойно зміненими. */
export async function takePrefs(items: [string, { value: string; at: number }][]) {
  for (const [k, v] of items) { await backend.settings.set(k, v.value); changedAt[k] = v.at; try { values.set(k, JSON.parse(v.value)); } catch { /* типове */ } }
  await backend.settings.set('prefsAt', JSON.stringify(changedAt));
  subs.forEach((f) => f());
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
