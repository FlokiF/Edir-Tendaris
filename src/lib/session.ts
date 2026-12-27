// Сеанс: хто увійшов і який всесвіт відкрито. Будь-яке перемикання спершу дописує зміни,
// а потім перезавантажує вікно, тож стан одного акаунта чи всесвіту не потрапляє в інший.
import { backend, type Account, type Universe } from './backend';
import { boot, flush, status, canEdit, onChange, projectName, setProject, backupText, keepNewFields, parseBackup, accountKey } from './store';
import { loadPrefs, migrateOldPrefs, getPref } from './prefs';
import { applyLook } from './look';
import { syncState, findShared, type Shared } from './sync';
import { migrate110 } from './migrate';
import { adoptLegacy } from './geo';
import { upgrade111 } from './upgrade';

export type Phase = 'loading' | 'auth' | 'choose' | 'ready' | 'error';
export const session = {
  phase: 'loading' as Phase,
  account: null as Account | null,
  accounts: [] as Account[],
  universe: null as Universe | null,
  universes: [] as Universe[],
  error: '',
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
    const wanted = auth.opened || has('lastUniverse');
    const target = session.universes.find((u) => u.id === wanted && !u.archived);
    if (!target) { loadPrefs(all, ''); applyScale(); session.phase = 'choose'; emit(); return; }
    const open = await backend.library.open(target.id);
    session.universe = open;
    loadPrefs(all, open.uid);
    applyScale();
    await boot(open);
    if (!status.ready) throw new Error(status.loadError);
    await migrate110();
    adoptLegacy();
    await upgrade111();
    // Записи зі старих копій чи пристроїв з’являються й пізніше (синхронізація, імпорт).
    let timer: ReturnType<typeof setTimeout> | undefined;
    onChange(() => { clearTimeout(timer); timer = setTimeout(() => adoptLegacy(), 500); });
    await followName();
    onChange(() => void followName());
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
  while (syncState.running && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
  await flush();
  if (status.error) throw new Error(status.error);
}

function reload(route = 'home') {
  location.hash = route;
  location.reload();
}

export async function switchUniverse(id: string) {
  if (id === session.universe?.id) { location.hash = 'home'; return; }
  await settle();
  await backend.library.open(id);
  reload();
}
export async function signOut() {
  await settle();
  await backend.auth.logout();
  reload();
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
  if (current && archived) reload('universes');
  else await refreshUniverses();
}
export async function deleteUniverse(u: Universe, confirm: string) {
  const current = u.id === session.universe?.id;
  if (current) await settle();
  const path = await backend.library.remove(u.id, confirm);
  if (current) reload('universes');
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
  reload();
}

/** Підключити всесвіт зі спільної папки: створюється локальна копія, дані приходять синхронізацією. */
export async function joinShared(folder: string, shared: Shared) {
  await settle();
  const u = await backend.library.create(shared.name, shared.uid, shared.layout);
  await backend.settings.set(accountKey('syncFolder', u.uid), JSON.stringify(folder));
  await switchUniverse(u.id);
}
export { findShared };
