// Що їде з користувачем, а що лишається на комп’ютері. Єдиний опис для файлу налаштувань і майбутнього сервера.
// Невідомий ключ вважається пристроєвим: краще не перенести зайвого, ніж занести чужий шлях чи кеш.
export type Scope = 'account' | 'device' | 'private';

const DEVICE_PREFS = new Set(['ui-scale', 'lite', 'zoom', 'tree-zoom', 'dtree-zoom', 'motion-asked', 'server-copies', 'sync-profile', 'discord-app']);
const ACCOUNT_PREFS = new Set([
  'theme', 'accent', 'dir', 'atlas-dir', 'atlas-light', 'tree-light', 'tree-portraits', 'tree-years', 'tree-sibs', 'intro', 'motion', 'speed', 'decor', 'start', 'nav', 'nav-mode', 'modules',
  'snd', 'snd-volume', 'snd-buttons', 'snd-interface', 'snd-saves', 'snd-typing', 'snd-pen', 'snd-erasing', 'snd-politics', 'snd-politics-off', 'snd-game', 'snd-vol-game', 'snd-vol-politics', 'snd-vol-buttons', 'snd-vol-interface', 'snd-vol-saves', 'snd-vol-typing', 'snd-vol-erasing',
  'amb', 'amb-volume', 'amb-auto', 'amb-away', 'amb-context', 'amb-scenes', 'amb-scene',
  'am-glow', 'am-light', 'am-glass', 'am-deco', 'am-motion', 'am-volume', 'am-keys', 'am-scene',
  'pan-titles', 'pan-domain', 'pan-hover', 'pan-links', 'pan-empty', 'pol-labels', 'pol-ended', 'pol-mood', 'pol-event', 'pol-hidden',
  'discord-level', 'discord-last', 'discord-universe', 'discord-entity', 'discord-file', 'discord-action', 'discord-time', 'discord-image',
]);
/** Стан, прив’язаний до записів одного всесвіту: ключ містить його спільний ідентифікатор, тож переноситься. */
const UNIVERSE_PREFS = /^pref:[^:]*:(tree-collapsed|atlas-hidden|atlas-filter)$/;

export function scopeOf(key: string): Scope {
  if (key.startsWith('identity:')) return 'private';
  if (UNIVERSE_PREFS.test(key) || key.startsWith('pref:fold:')) return 'account';
  const mod = /^pref:mod:[a-z0-9.]+:(account|device):/.exec(key);
  if (mod) return mod[1] as Scope;
  if (key.startsWith('pref:')) { const k = key.slice(5); return ACCOUNT_PREFS.has(k) && !DEVICE_PREFS.has(k) ? 'account' : 'device'; }
  // Папки, Vault, назва комп’ютера, час обміну (u:…), останній всесвіт за місцевим номером, кеш описів.
  return 'device';
}
export const known = (pref: string): boolean => ACCOUNT_PREFS.has(pref) || DEVICE_PREFS.has(pref) || pref.startsWith('fold:') || ['tree-collapsed', 'atlas-hidden', 'atlas-filter'].includes(pref);

/* ---------- Знімок налаштувань акаунта ---------- */
export const PROFILE_SCHEMA = 1;
export interface SettingValue { value: string; at: number }
export interface SettingsSnapshot { schema: number; settings: Record<string, SettingValue>; /** Останній відкритий всесвіт за спільним ідентифікатором. */ lastUniverse: SettingValue | null }

/** Лише переносна частина. universes потрібні, щоб замінити місцевий номер всесвіту на спільний. */
export function snapshotOf(all: [string, string][], universes: { id: string; uid: string }[]): SettingsSnapshot {
  const map = new Map(all);
  let at: Record<string, number> = {};
  try { at = JSON.parse(map.get('prefsAt') || '{}'); } catch { /* без позначок часу */ }
  const last = universes.find((u) => u.id === map.get('lastUniverse'));
  let opened = 0;
  try { opened = Number(JSON.parse(map.get(`opened:${last?.id}`) || '0')) || 0; } catch { /* невідомо коли */ }
  return {
    schema: PROFILE_SCHEMA,
    settings: Object.fromEntries(all.filter(([k]) => scopeOf(k) === 'account').map(([k, value]) => [k, { value, at: Number(at[k]) || 0 }])),
    lastUniverse: last ? { value: last.uid, at: opened } : null,
  };
}
const newer = (a: SettingValue | null | undefined, b: SettingValue | null | undefined) => (!a ? b : !b ? a : b.at > a.at ? b : a) ?? null;
/** Об’єднати два знімки: кожен параметр окремо, діє пізніша зміна. Порядок аргументів важить лише за однакового часу. */
export function mergeSnapshots(mine: SettingsSnapshot, theirs: SettingsSnapshot): SettingsSnapshot {
  if (theirs.schema > PROFILE_SCHEMA) throw new Error('Налаштування збережено новішою версією програми.');
  const settings: Record<string, SettingValue> = {};
  for (const k of new Set([...Object.keys(mine.settings), ...Object.keys(theirs.settings)])) if (scopeOf(k) === 'account') settings[k] = newer(mine.settings[k], theirs.settings[k])!;
  return { schema: PROFILE_SCHEMA, settings, lastUniverse: newer(mine.lastUniverse, theirs.lastUniverse) };
}
