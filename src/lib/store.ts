// Стан програми в пам'яті + запис у локальну базу. Інтерфейс працює лише через ці функції.
import { useSyncExternalStore } from 'react';
import { backend, type Attachment, type Universe } from './backend';
import { Entity, Kind, SCHEMA, TEXT_LINKS, normalize, migrateLegacy, nameOf, okId, KIND_LABEL } from './model';
import { mergeOne, maxVV, compareVV } from './merge';

export { nameOf, KIND_LABEL };
export { LINK_TYPES, SCHEMA, CARD_KINDS } from './model';
export type { Entity, Kind };

export interface Conflict { remote: Entity; from: string; at: number; /** Спільний предок: за ним видно, хто що змінив. */ base?: Entity | null }
export interface DeviceSettings {
  deviceId: string; deviceName: string; syncFolder: string; syncAuto: boolean; syncSkip: string[]; lastSync: number;
  vault: string; obsFiles: Record<string, { id: string; hash: string }>; conflicts: Record<string, Conflict>;
  /** Коли зроблено знімок перед першим відкриттям у 1.3.0. */
  upgrade130: number;
  upgrade140: number;
  upgrade160: number;
  /** Перше відкриття у 1.7.0: коли й скільки записаних текстом назв стали посиланнями. */
  upgrade170: { at: number; linked: number; seen: boolean } | null;
  /** Звіт про перенесення ролей батьків (один раз на всесвіт). */
  /** Коли всесвіт уперше відкрили у 1.1.1 і скільки столиць зіставлено. */
  upgrade111: { at: number; capitals: number } | null;
  migration110: { at: number; fixed: { kin: string; parent: string; child: string; from: string; to: string }[]; seen: boolean } | null;
}

let ents: Record<string, Entity> = {};
let version = 0;
const subs = new Set<() => void>();
const dirty = new Set<string>();

export const settings: DeviceSettings = {
  deviceId: '', deviceName: '', syncFolder: '', syncAuto: true, syncSkip: [], lastSync: 0, vault: '', obsFiles: {}, conflicts: {}, migration110: null, upgrade111: null, upgrade130: 0, upgrade140: 0, upgrade160: 0, upgrade170: null,
};
export const status = { saving: false, error: '', dataDir: '', ready: false, loadError: '' };

/** Відкритий всесвіт і права на нього. online — роль на сервері, якщо всесвіт спільний: сервер однаково не прийняв би чужих правок. */
export const universe = { id: 'main', uid: 'legacy', layout: 'legacy' as Universe['layout'], role: 'owner' as Universe['role'], online: null as Universe['role'] | null };
/** Чи може цей акаунт писати в локальну базу (обмін пише й тоді, коли людині доступний лише перегляд). */
export const canStore = () => universe.role !== 'viewer';
export const canEdit = () => canStore() && universe.online !== 'viewer';
let denied = () => {};
export const onDenied = (f: () => void) => { denied = f; };
const refuse = () => { if (canEdit()) return false; denied(); return true; };

/** Ці налаштування належать акаунту, решта — самому всесвіту на цьому комп’ютері. */
const ACCOUNT_KEYS = ['syncFolder', 'syncAuto', 'syncSkip', 'vault', 'deviceName', 'lastSync'];
export const accountKey = (key: string, uid = universe.uid) => `u:${uid}:${key}`;

function emit() { version++; subs.forEach((f) => f()); }
const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export function useStore() { return useSyncExternalStore(subscribe, () => version); }
export const onChange = subscribe;
/** Стан поза записами (обмін) змінився: перемалювати. */
export const poke = () => emit();

/** Для відгуку інтерфейсу: що людина створила чи прибрала і коли правки лягли в базу. */
let act: (what: 'create' | 'remove', kind: Kind) => void = () => {};
export const onAct = (f: typeof act) => { act = f; };
let saved = () => {};
export const onSaved = (f: () => void) => { saved = f; };

export async function setSetting<K extends keyof DeviceSettings>(key: K, value: DeviceSettings[K]) {
  settings[key] = value;
  emit();
  if (ACCOUNT_KEYS.includes(key)) await backend.settings.set(accountKey(key), JSON.stringify(value));
  else if (canStore()) await backend.metaSet(key, JSON.stringify(value));
}

export const get = (id: string | null | undefined): Entity | null => {
  const e = id ? ents[id] : undefined;
  return e && !e.del && !e.purged ? e : null;
};
export const raw = (id: string): Entity | undefined => ents[id];
const cache = new Map<string, { v: number; list: Entity[] }>();
export function list(kind: Kind): Entity[] {
  const c = cache.get(kind);
  if (c && c.v === version) return c.list;
  const out = Object.values(ents).filter((e) => e.kind === kind && !e.del && !e.purged).sort((a, b) => a.c - b.c);
  cache.set(kind, { v: version, list: out });
  return out;
}
export const trashed = () => Object.values(ents).filter((e) => e.del && !e.purged).sort((a, b) => b.del! - a.del!);
export const everything = () => Object.values(ents).filter((e) => !e.purged);
export const allRaw = () => Object.values(ents);
export const alive = (ids: string[]) => ids.map((i) => get(i)).filter(Boolean) as Entity[];

const stamp = (prev?: Entity) => Math.max(Date.now(), (prev?.u || 0) + 1);
const bump = (vv: Record<string, number>) => ({ ...vv, [settings.deviceId]: (vv[settings.deviceId] || 0) + 1 });
const random = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join('');
export const newId = (prefix: string) => prefix[0] + Date.now().toString(36) + random(6);

/* ---------- Запис у базу ---------- */
let timer: ReturnType<typeof setTimeout> | undefined;
let chain: Promise<void> = Promise.resolve();
function schedule(delay = 250) {
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), delay);
  status.saving = true;
}
export function flush(): Promise<void> {
  clearTimeout(timer);
  chain = chain.then(async () => {
    if (!dirty.size) { if (status.saving) { status.saving = false; emit(); } return; }
    const ids = [...dirty];
    dirty.clear();
    try {
      await backend.save(ids.map((id) => ({ id, kind: ents[id].kind, u: ents[id].u, data: JSON.stringify(ents[id]) })));
      status.error = '';
      saved();
    } catch (e) {
      ids.forEach((id) => dirty.add(id));
      status.error = `Не вдалося записати в базу: ${e}`;
      schedule(3000);
    }
    status.saving = dirty.size > 0;
    emit();
  });
  return chain;
}

/** Записати готовий запис як є (для синхронізації). */
function put(e: Entity) {
  ents[e.id] = e;
  dirty.add(e.id);
  schedule();
}
/** Локальна правка: новий час і крок версії цього пристрою. */
function commit(e: Entity) {
  put({ ...e, vv: bump(e.vv || {}) });
}

export function create(kind: Kind, data: Record<string, unknown> = {}): string {
  const id = createWithId(kind, kind === 'project' ? 'project' : newId(kind === 'record' ? 'x' : kind), data);
  if (id && kind !== 'project') act('create', kind);
  return id;
}
/** Запис зі сталим ідентифікатором (однаковим на всіх пристроях). */
export function createWithId(kind: Kind, id: string, data: Record<string, unknown> = {}): string {
  if (refuse()) return '';
  const u = stamp(ents[id]);
  commit(normalize({ ...SCHEMA[kind], ...data, id, kind, u, c: u, vv: ents[id]?.vv || {} })!);
  emit();
  return id;
}
export function patch(id: string, changes: Record<string, unknown>) {
  const e = ents[id];
  if (!e || refuse()) return;
  commit({ ...e, ...changes, u: stamp(e) });
  emit();
}
export function patchMany(pairs: [string, Record<string, unknown>][]) {
  if (refuse()) return;
  pairs.forEach(([id, ch]) => { const e = ents[id]; if (e) commit({ ...e, ...ch, u: stamp(e) }); });
  emit();
}
export function trash(id: string) {
  patch(id, { del: Date.now() });
  if (ents[id]?.del) act('remove', ents[id].kind);
}
export function restore(id: string) {
  const e = ents[id];
  if (!e || refuse()) return;
  const next = { ...e, u: stamp(e) };
  delete next.del;
  commit(next);
  emit();
}
const tombstone = (e: Entity): Entity => ({ id: e.id, kind: e.kind, u: stamp(e), c: e.c, vv: e.vv, purged: true });
export function purge(id: string) {
  const e = ents[id];
  if (!e || refuse()) return;
  const live = Object.values(ents).filter((x) => !x.purged);
  if (e.kind === 'state') {
    // Спільні події переходять до іншої держави, решта видаляються разом із цією.
    live.filter((x) => x.kind === 'event' && x.stateId === id).forEach((ev) => {
      const next = (ev.stateIds as string[]).find((s) => get(s));
      commit(next ? { ...ev, stateId: next, stateIds: ev.stateIds.filter((s: string) => s !== next), u: stamp(ev) } : tombstone(ev));
    });
  }
  // Зникле назавжди місто лишає в держави свою назву текстом.
  if (e.kind === 'place') live.filter((x) => x.kind === 'state' && x.capitalId === id)
    .forEach((s) => commit({ ...s, capitalId: '', capital: String(s.capital || '').trim() || nameOf(e), u: stamp(s) }));
  // Історія артефакту не губить власника, якого стерто назавжди: лишається його ім'я.
  live.filter((x) => x.kind === 'possession' && x.artifactId !== id && (x.ownerId === id || x.placeId === id))
    .forEach((x) => commit({ ...x, ...(x.ownerId === id ? { ownerId: '', ownerText: String(x.ownerText || '').trim() || nameOf(e) } : {}), ...(x.placeId === id ? { placeId: '' } : {}), u: stamp(x) }));
  // Так само назва не зникає з полів, які посилалися на стертий запис: лишається текстом.
  for (const t of TEXT_LINKS) {
    if (!t.targets.includes(e.kind)) continue;
    const had = (x: Entity) => (t.rel ? live.some((r) => r.kind === 'rel' && !r.del && ((r.a === id && r.b === x.id) || (r.b === id && r.a === x.id))) : t.many ? (x[t.field!] as string[]).includes(id) : x[t.field!] === id);
    live.filter((x) => x.kind === t.kind && x.id !== id && had(x)).forEach((x) => {
      const now = ents[x.id], text = String(now[t.text] || '').trim();
      commit({ ...now, ...(t.rel ? {} : { [t.field!]: t.many ? (now[t.field!] as string[]).filter((i) => i !== id) : '' }), [t.text]: [text, nameOf(e)].filter(Boolean).join(', '), u: stamp(now) });
    });
  }
  const pacts = new Set(live.filter((x) => x.kind === 'pact' && (x.a === id || x.b === id)).map((x) => x.id));
  live.filter((x) => (x.kind === 'link' && (x.from === id || x.to === id)) || (x.kind === 'kin' && (x.a === id || x.b === id))
    || (x.kind === 'reign' && (x.characterId === id || x.dynastyId === id)) || (x.kind === 'record' && x.categoryId === id)
    || (x.kind === 'rel' && (x.a === id || x.b === id)) || (x.kind === 'possession' && x.artifactId === id)
    || (x.kind === 'holding' && (x.placeId === id || x.stateId === id))
    || (x.kind === 'seat' && x.pantheonId === id) || (x.kind === 'bond' && (x.pantheonId === id || x.a === id || x.b === id))
    || (x.kind === 'pactlog' && (x.pactId === id || pacts.has(x.pactId))) || (x.kind === 'polnode' && x.stateId === id)
    || (x.kind === 'mood' && (x.stateId === id || x.subjectId === id)) || pacts.has(x.id))
    .forEach((x) => commit(tombstone(x)));
  // Місце в пантеоні лишається вільним, а не зникає разом із богом.
  live.filter((x) => x.kind === 'seat' && x.godId === id).forEach((x) => commit({ ...x, godId: '', u: stamp(x) }));
  commit(tombstone(e));
  emit();
}

export const project = () => get('project');
export const projectName = () => (project()?.name as string) || '';
export function setProject(changes: Record<string, unknown>) {
  if (ents.project) patch('project', changes);
  else create('project', changes);
}

/* ---------- Вкладення (портрети) ---------- */
const urls = new Map<string, string>();
export const attachmentUrl = (id: string) => urls.get(id) || '';
export async function loadAttachment(id: string) {
  if (!id || urls.has(id)) return;
  const [a] = await backend.attachGet(id);
  if (a) { urls.set(id, `data:${a.mime};base64,${a.data}`); emit(); }
}
export async function addAttachment(a: Omit<Attachment, 'id'>): Promise<string> {
  if (refuse()) return '';
  const id = newId('a');
  await backend.attachPut({ ...a, id });
  urls.set(id, `data:${a.mime};base64,${a.data}`);
  return id;
}

/** Службові дані всесвіту, прочитані під час відкриття (стан обміну з сервером). */
export const metaAtBoot = new Map<string, string>();

/* ---------- Запуск ---------- */
export async function boot(open?: Pick<Universe, 'id' | 'uid' | 'layout' | 'role'>) {
  try {
    if (open) Object.assign(universe, { id: open.id, uid: open.uid, layout: open.layout, role: open.role });
    backend.bind(universe.id);
    const data = await backend.load();
    status.dataDir = data.data_dir;
    for (const s of data.entities) {
      try { const e = normalize(JSON.parse(s)); if (e) ents[e.id] = e; } catch { /* пропустити пошкоджений запис */ }
    }
    for (const [k, v] of data.meta) {
      metaAtBoot.set(k, v);
      // Налаштування акаунта з бази 1.0.0 читаються з акаунта, а не звідси.
      try { if (k in settings && !ACCOUNT_KEYS.includes(k)) (settings as any)[k] = JSON.parse(v); } catch { /* залишити типове */ }
    }
    const mine = new Map(await backend.settings.all());
    for (const k of ACCOUNT_KEYS) {
      try { const v = mine.get(accountKey(k)); if (v !== undefined) (settings as any)[k] = JSON.parse(v); } catch { /* залишити типове */ }
    }
    if (!okId(settings.deviceId)) await setSetting('deviceId', `d${random(12)}`);
    if (!settings.deviceName) await setSetting('deviceName', 'Мій комп’ютер');
    status.ready = true;
  } catch (e) {
    // База не відкрилась: нічого не записуємо, щоб не нашкодити.
    status.loadError = String(e);
  }
  emit();
}

/* ---------- Резервна копія ---------- */
/** Версія формату файлів копій і обміну. 4 — столиця як зв’язок і зображення всередині описів. */
export const FILE_SCHEMA = 4;
const NEW_FIELDS: Partial<Record<Kind, string[]>> = { character: ['placeIds', 'portraitSourceId', 'portraitCrop'], org: ['placeIds'], period: ['placeIds'], state: ['capitalId', 'portraitId', 'portraitSourceId', 'portraitCrop', 'rulerId', 'fPeriodId'], project: ['about'], kin: ['twin'], religion: ['founderIds'], seat: ['sign'], event: ['periodId'], conflict: ['sideAIds', 'sideBIds'] };
/** Файл старої програми не знає нових полів: не даємо йому стерти те, що вже є тут. */
export function keepNewFields(raw: any): any {
  const local = ents[raw?.id];
  const fields = local && !local.purged ? NEW_FIELDS[local.kind] : undefined;
  if (!fields || raw.purged) return raw;
  const out = { ...raw };
  for (const f of fields) {
    if (f in raw) continue;
    if (f.startsWith('portrait') && 'portraitId' in raw && raw.portraitId !== local.portraitId) continue;
    out[f] = local[f];
  }
  return out;
}
export const backupText = (entities: unknown[], attachments: Attachment[]) =>
  JSON.stringify({ app: 'edir-tendaris', schema: FILE_SCHEMA, exportedAt: new Date().toISOString(), entities, attachments }, null, 1);
export async function backup(): Promise<string> {
  await flush();
  return backupText(Object.values(ents), await backend.attachGet(null));
}
export interface Parsed { items: Entity[]; attachments: Attachment[]; skipped: number; exportedAt: string; legacy: boolean }
export function parseBackup(text: string): Parsed {
  let data: any;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Це не коректний JSON. Перевірте, що файл або текст повний.'); }
  const legacy = data?.app === 'kingdom-chronicle';
  if ((!legacy && data?.app !== 'edir-tendaris') || !Array.isArray(data.entities)) throw new Error('Це не резервна копія Едір - Тендаріс чи Kingdom Chronicle.');
  if (data.schema > FILE_SCHEMA) throw new Error('Копію створено новішою версією програми. Спершу оновіть Едір - Тендаріс.');
  const source = !legacy ? data.entities.map(keepNewFields) : data.entities;
  let items = source.map(normalize).filter((e: Entity | null) => e && !e.purged) as Entity[];
  const skipped = data.entities.filter((x: any) => !x?.purged).length - items.length;
  if (legacy) items = migrateLegacy(items);
  const attachments = Array.isArray(data.attachments) ? data.attachments.filter((a: any) => okId(a?.id) && typeof a.data === 'string') : [];
  return { items, attachments, skipped, exportedAt: String(data.exportedAt || ''), legacy };
}
/** merge — додати відсутнє й оновити старіше; replace — повернути стан із копії, зайве перенести в кошик. */
export async function importBackup(parsed: Pick<Parsed, 'items' | 'attachments'>, mode: 'merge' | 'replace') {
  if (refuse()) throw new Error('У вас доступ лише для перегляду.');
  await flush();
  await backend.snapshotCreate('before-import');
  for (const a of parsed.attachments) await backend.attachPut(a);
  const before: Record<string, Entity> = { ...ents };
  const inFile = new Set(parsed.items.map((e) => e.id));
  if (mode === 'replace') everything().forEach((e) => { if (!inFile.has(e.id) && !e.del) commit({ ...e, del: Date.now(), u: stamp(e) }); });
  parsed.items.forEach((e) => {
    const cur = ents[e.id];
    // Під час додавання старіша копія не замінює новішу правку.
    if (mode === 'merge' && cur && !cur.purged && cur.u > e.u) return;
    commit({ ...e, vv: maxVV(e.vv, cur?.vv || {}), u: stamp(cur) });
  });
  emit();
  await flush();
  return function undo() {
    for (const id of new Set([...Object.keys(ents), ...Object.keys(before)])) {
      const cur = ents[id], old = before[id];
      if (cur === old) continue;
      if (old) commit({ ...old, vv: cur.vv, u: stamp(cur) });
      else commit(tombstone(cur));
    }
    emit();
  };
}
/** Повернути запис до версії з журналу. */
export function restoreVersion(json: string): boolean {
  let old: Entity | null = null;
  try { old = normalize(JSON.parse(json)); } catch { return false; }
  if (!old || old.purged || refuse()) return false;
  commit({ ...old, vv: ents[old.id]?.vv || old.vv, u: stamp(ents[old.id]) });
  emit();
  return true;
}

/* ---------- Злиття з іншими пристроями ---------- */
/** Версія із сервера: лягає як є. Перемальовує вже запис у базу: сторінка на сотні записів — один раз. */
export function syncPut(e: Entity) { put(e); }
/** Об’єднана версія: новий крок цього пристрою, щоб її отримали й інші. */
export function syncMerge(e: Entity) { commit({ ...e, u: stamp(ents[e.id]) }); }
/** Додати нові конфлікти й прибрати ті, які вже враховано. */
export async function noteConflicts(found: { id: string; remote: Entity; from: string; base?: Entity | null }[]) {
  const next = { ...settings.conflicts };
  for (const { id, remote, from, base } of found) next[id] = { remote, from, at: Date.now(), base: base ?? next[id]?.base ?? null };
  for (const [id, c] of Object.entries(next)) { const l = ents[id]; if (l && ['newer', 'equal'].includes(compareVV(l.vv, c.remote.vv))) delete next[id]; }
  if (Object.keys(next).join() !== Object.keys(settings.conflicts).join() || found.length) await setSetting('conflicts', next);
}
export function applyRemote(items: Entity[], from: string): { taken: number; conflicts: number } {
  if (!canEdit()) return { taken: 0, conflicts: 0 };
  let taken = 0;
  const conflicts = { ...settings.conflicts };
  for (const r of items) {
    const res = mergeOne(ents[r.id], r);
    if (res.action === 'take') { put(res.entity); taken++; }
    else if (res.action === 'conflict') {
      const known = conflicts[r.id];
      if (!known || compareVV(r.vv, known.remote.vv) === 'newer' || compareVV(r.vv, known.remote.vv) === 'concurrent') conflicts[r.id] = { remote: r, from, at: Date.now() };
    }
  }
  // Конфлікт вважається розв'язаним, якщо наша версія вже враховує віддалену.
  for (const [id, c] of Object.entries(conflicts)) {
    const local = ents[id];
    if (local && ['newer', 'equal'].includes(compareVV(local.vv, c.remote.vv))) delete conflicts[id];
  }
  const count = Object.keys(conflicts).length;
  void setSetting('conflicts', conflicts);
  emit();
  return { taken, conflicts: count };
}
export async function resolveConflict(id: string, result: Entity) {
  const c = settings.conflicts[id];
  if (!c || refuse()) return;
  const local = ents[id];
  commit({ ...result, vv: maxVV(local.vv, c.remote.vv), u: stamp(local) });
  const rest = { ...settings.conflicts };
  delete rest[id];
  emit();
  await flush();
  await setSetting('conflicts', rest);
}
