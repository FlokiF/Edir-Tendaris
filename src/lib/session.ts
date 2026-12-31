// Сеанс: хто увійшов і який всесвіт відкрито. Будь-яке перемикання спершу дописує зміни,
// а потім перезавантажує вікно, тож стан одного акаунта чи всесвіту не потрапляє в інший.
import { backend, type Account, type Universe } from './backend';
import { boot, flush, status, canEdit, onChange, projectName, project, setProject, backupText, keepNewFields, parseBackup, accountKey } from './store';
import { loadPrefs, migrateOldPrefs, getPref } from './prefs';
import { applyLook } from './look';
import { hush, startAmbient, openArea } from './sounds';
import { areaOf } from './sections';
import { syncState, findShared, type Shared } from './sync';
import { migrate110 } from './migrate';
import { adoptLegacy } from './geo';
import { adoptRefs } from './textLinks';
import { upgrade111, upgrade130, upgrade140, upgrade160, upgrade170 } from './upgrade';
import { loadRegistry, prepareModules, register } from './modules/registry';
import { BUILTIN } from '../modules';
import { CHANGELOG } from '../changelog';
import { loadOnline, online } from './online/online';
import { LINK_KEY, newLink, startServerSync, world } from './online/world';
import type { Role } from './roles';

export type Phase = 'loading' | 'auth' | 'menu' | 'ready' | 'error';
export const session = {
  phase: 'loading' as Phase,
  account: null as Account | null,
  accounts: [] as Account[],
  universe: null as Universe | null,
  universes: [] as Universe[],
  error: '',
  /** Що відомо про всесвіти без відкривання їхніх баз: коли заходив цей акаунт і короткий опис. */
  notes: {} as Record<string, { opened?: number; about?: string; online?: { uid: string; server: string; role: Role } | null }>,
};

const subs = new Set<() => void>();
let version = 0;
export const sessionVersion = () => version;
export const onSession = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
const emit = () => { version++; subs.forEach((f) => f()); };

export async function refreshUniverses() {
  session.universes = await backend.library.list();
  if (session.universe) session.universe = session.universes.find((u) => u.id === session.universe!.id) || session.universe;
  emit();
}

export async function start() {
  try {
    const auth = await backend.auth.state();
    session.accounts = auth.accounts;
    session.account = auth.current;
    if (!auth.current) { session.phase = 'auth'; emit(); return; }
    let all = await backend.settings.all();
    const has = (k: string) => all.find(([key]) => key === k)?.[1];
    if (has('legacyOwner') && !has('prefsMigrated')) { await migrateOldPrefs(); all = await backend.settings.all(); }
    await refreshUniverses();
    BUILTIN.forEach((p) => register(p));
    await loadRegistry(CHANGELOG[0].version);
    session.notes = readNotes(all);
    await loadOnline(all);
    // Відкритий всесвіт лишається відкритим після перезавантаження вікна; новий запуск — за вибором акаунта.
    const last = !menuAsked() && has('pref:start') === '"last"' ? has('lastUniverse') : '';
    const wanted = auth.opened || last;
    const target = session.universes.find((u) => u.id === wanted && !u.archived);
    if (!target) { loadPrefs(all, ''); applyScale(); openArea('menu'); startAmbient(auth.current.id); session.phase = 'menu'; emit(); return; }
    const open = await backend.library.open(target.id);
    session.universe = open;
    loadPrefs(all, open.uid);
    applyScale();
    openArea(areaOf(location.hash.slice(1) || 'home') || 'realm');
    startAmbient(auth.current.id);
    note(open.id, 'opened', Date.now());
    await boot(open);
    if (!status.ready) throw new Error(status.loadError);
    await migrate110();
    adoptLegacy();
    await upgrade111();
    await upgrade130();
    await upgrade140();
    await upgrade160();
    await upgrade170();
    await prepareModules();
    // Записи зі старих копій чи пристроїв з’являються й пізніше (синхронізація, імпорт).
    let timer: ReturnType<typeof setTimeout> | undefined;
    onChange(() => { clearTimeout(timer); timer = setTimeout(() => { adoptLegacy(); adoptRefs(); }, 500); });
    await followName();
    onChange(() => void followName());
    followAbout();
    onChange(followAbout);
    startServerSync();
    session.phase = 'ready';
  } catch (e) {
    session.error = String(e);
    session.phase = 'error';
  }
  emit();
}

export function applyScale() {
  applyLook();
  void backend.setZoom(getPref('ui-scale', 1)).catch(() => {});
}

/* Короткий опис і час відкриття для головного меню: ключі opened:<id> та about:<id> у налаштуваннях акаунта. */
function readNotes(all: [string, string][]) {
  const out: typeof session.notes = {};
  for (const [k, v] of all) {
    const m = /^(opened|about|online):(.+)$/.exec(k);
    if (!m) continue;
    try { (out[m[2]] ??= {})[m[1] as 'opened'] = JSON.parse(v); } catch { /* пропустити */ }
  }
  return out;
}
function note(id: string, key: 'opened' | 'about', value: number | string) {
  session.notes[id] = { ...session.notes[id], [key]: value };
  void backend.settings.set(`${key}:${id}`, JSON.stringify(value)).catch(() => {});
}
/** Опис живе у самому всесвіті; у меню показується його копія. */
let aboutTimer: ReturnType<typeof setTimeout> | undefined;
function followAbout() {
  clearTimeout(aboutTimer);
  aboutTimer = setTimeout(() => {
    const u = session.universe;
    const about = String(project()?.about || '').trim();
    if (u && about !== (session.notes[u.id]?.about || '')) note(u.id, 'about', about);
  }, 400);
}

/** Назва всесвіту в переліку та назва всередині нього мають збігатися. */
async function followName() {
  const u = session.universe;
  if (!u) return;
  if (u.pending_name && canEdit()) {
    if (projectName() !== u.name) setProject({ name: u.name });
    u.pending_name = false;
    await backend.library.setTitle(u.id, u.name);
    return;
  }
  const inner = projectName().trim();
  if (inner && inner !== u.name && !u.pending_name) {
    u.name = inner.slice(0, 120);
    await backend.library.setTitle(u.id, u.name);
    await refreshUniverses();
  }
}

/** Дочекатися синхронізації та записати все незбережене. */
export async function settle() {
  const end = Date.now() + 30000;
  while ((syncState.running || world.running) && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
  await flush();
  if (status.error) throw new Error(status.error);
}

async function reload(route = 'home') {
  await hush();
  location.hash = route;
  location.reload();
}

const MENU = 'edir-menu';
const menuAsked = () => {
  try { const asked = !!sessionStorage.getItem(MENU); sessionStorage.removeItem(MENU); return asked; } catch { return false; }
};
/** Повернутися до головного меню: акаунт лишається, всесвіт дописується й закривається. */
export async function toMenu() {
  await settle();
  await backend.library.close();
  try { sessionStorage.setItem(MENU, '1'); } catch { /* меню відкриється, якщо не ввімкнено автовідкриття */ }
  await reload('home');
}

export async function switchUniverse(id: string, route = 'home') {
  if (id === session.universe?.id) { location.hash = route; return; }
  await settle();
  await backend.library.open(id);
  await reload(route);
}
export async function signOut() {
  await settle();
  await backend.auth.logout();
  await reload();
}
/** Після входу чи реєстрації. */
export const enter = () => reload();

export async function createUniverse(name: string, open = true) {
  await settle();
  const u = await backend.library.create(name);
  if (open) await switchUniverse(u.id);
  else await refreshUniverses();
  return u;
}

export async function renameUniverse(u: Universe, name: string) {
  await backend.library.rename(u.id, name);
  if (u.id === session.universe?.id) {
    setProject({ name: name.trim() });
    session.universe.name = name.trim();
    await flush();
    await backend.library.setTitle(u.id, name.trim());
  }
  await refreshUniverses();
}

/** Архівувати чи видалити відкритий всесвіт можна лише з поверненням до вибору. */
export async function archiveUniverse(u: Universe, archived: boolean) {
  const current = u.id === session.universe?.id;
  if (current) await settle();
  await backend.library.archive(u.id, archived);
  if (current && archived) await reload();
  else await refreshUniverses();
}
export async function deleteUniverse(u: Universe, confirm: string) {
  const current = u.id === session.universe?.id;
  if (current) await settle();
  const path = await backend.library.remove(u.id, confirm);
  if (current) await reload();
  else await refreshUniverses();
  return path;
}

export async function exportText(u: Universe) {
  if (u.id === session.universe?.id) await settle();
  const data = await backend.library.exportData(u.id);
  return backupText(data.entities.map((x) => JSON.parse(x)), data.attachments);
}

/** Новий всесвіт із файлу копії. Наявні всесвіти не змінюються. */
export async function importUniverse(name: string, text: string) {
  const parsed = parseBackup(text);
  await settle();
  const u = await backend.library.create(name);
  await backend.library.open(u.id);
  const data = backend.dataFor(u.id);
  for (const a of parsed.attachments) await data.attachPut(a);
  await data.save(parsed.items.map((raw) => {
    const e = keepNewFields(raw);
    const item = e.kind === 'project' ? { ...e, name } : e;
    return { id: item.id, kind: item.kind, u: item.u, data: JSON.stringify(item) };
  }));
  await reload();
}

/** Підключити всесвіт зі спільної папки: створюється локальна копія, дані приходять синхронізацією. */
export async function joinShared(folder: string, shared: Shared) {
  await settle();
  const u = await backend.library.create(shared.name, shared.uid, shared.layout);
  await backend.settings.set(accountKey('syncFolder', u.uid), JSON.stringify(folder));
  await switchUniverse(u.id);
}
/** Завантажити спільний усесвіт із сервера: створюється локальна копія, записи приходять першим обміном. */
export async function joinOnline(uid: string, name: string, role: Role) {
  await settle();
  const taken = session.universes.some((u) => u.uid === uid);
  const u = await backend.library.create(name, taken ? `w${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('')}` : uid, 'v2');
  await backend.library.open(u.id);
  await backend.dataFor(u.id).metaSet(LINK_KEY, JSON.stringify(newLink(uid, role)));
  await backend.settings.set(`online:${u.id}`, JSON.stringify({ uid, server: online.serverId, role }));
  await reload();
}
export { findShared };
