// Стан програми в пам'яті + запис у локальну базу. Інтерфейс працює лише через ці функції.
import { useSyncExternalStore } from 'react';
import { backend, type Attachment } from './backend';
import { Entity, Kind, SCHEMA, normalize, migrateLegacy, nameOf, okId, KIND_LABEL } from './model';
import { mergeOne, maxVV, compareVV } from './merge';

export { nameOf, KIND_LABEL };
export { LINK_TYPES, SCHEMA } from './model';
export type { Entity, Kind };

export interface Conflict { remote: Entity; from: string; at: number }
export interface DeviceSettings {
  deviceId: string; deviceName: string; syncFolder: string; syncAuto: boolean; syncSkip: string[]; lastSync: number;
  vault: string; obsFiles: Record<string, { id: string; hash: string }>; conflicts: Record<string, Conflict>;
}

let ents: Record<string, Entity> = {};
let version = 0;
const subs = new Set<() => void>();
const dirty = new Set<string>();

export const settings: DeviceSettings = {
  deviceId: '', deviceName: '', syncFolder: '', syncAuto: true, syncSkip: [], lastSync: 0, vault: '', obsFiles: {}, conflicts: {},
};
export const status = { saving: false, error: '', dataDir: '', ready: false, loadError: '' };

function emit() { version++; subs.forEach((f) => f()); }
const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export function useStore() { return useSyncExternalStore(subscribe, () => version); }
export const onChange = subscribe;

export async function setSetting<K extends keyof DeviceSettings>(key: K, value: DeviceSettings[K]) {
  settings[key] = value;
  emit();
  await backend.metaSet(key, JSON.stringify(value));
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
  const id = kind === 'project' ? 'project' : newId(kind === 'record' ? 'x' : kind);
  const u = stamp(ents[id]);
  commit(normalize({ ...SCHEMA[kind], ...data, id, kind, u, c: u, vv: ents[id]?.vv || {} })!);
  emit();
  return id;
}
export function patch(id: string, changes: Record<string, unknown>) {
  const e = ents[id];
  if (!e) return;
  commit({ ...e, ...changes, u: stamp(e) });
  emit();
}
export function patchMany(pairs: [string, Record<string, unknown>][]) {
  pairs.forEach(([id, ch]) => { const e = ents[id]; if (e) commit({ ...e, ...ch, u: stamp(e) }); });
  emit();
}
export const trash = (id: string) => patch(id, { del: Date.now() });
export function restore(id: string) {
  const e = ents[id];
  if (!e) return;
  const next = { ...e, u: stamp(e) };
  delete next.del;
  commit(next);
  emit();
}
const tombstone = (e: Entity): Entity => ({ id: e.id, kind: e.kind, u: stamp(e), c: e.c, vv: e.vv, purged: true });
export function purge(id: string) {
  const e = ents[id];
  if (!e) return;
  const live = Object.values(ents).filter((x) => !x.purged);
  if (e.kind === 'state') {
    // Спільні події переходять до іншої держави, решта видаляються разом із цією.
    live.filter((x) => x.kind === 'event' && x.stateId === id).forEach((ev) => {
      const next = (ev.stateIds as string[]).find((s) => get(s));
      commit(next ? { ...ev, stateId: next, stateIds: ev.stateIds.filter((s: string) => s !== next), u: stamp(ev) } : tombstone(ev));
    });
  }
  live.filter((x) => (x.kind === 'link' && (x.from === id || x.to === id)) || (x.kind === 'kin' && (x.a === id || x.b === id))
    || (x.kind === 'reign' && (x.characterId === id || x.dynastyId === id)) || (x.kind === 'record' && x.categoryId === id))
    .forEach((x) => commit(tombstone(x)));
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
  const id = newId('a');
  await backend.attachPut({ ...a, id });
  urls.set(id, `data:${a.mime};base64,${a.data}`);
  return id;
}

/* ---------- Запуск ---------- */
export async function boot() {
  try {
    const data = await backend.load();
    status.dataDir = data.data_dir;
    for (const s of data.entities) {
      try { const e = normalize(JSON.parse(s)); if (e) ents[e.id] = e; } catch { /* пропустити пошкоджений запис */ }
    }
    for (const [k, v] of data.meta) {
      try { if (k in settings) (settings as any)[k] = JSON.parse(v); } catch { /* залишити типове */ }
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
export async function backup(): Promise<string> {
  await flush();
  return JSON.stringify({ app: 'edir-tendaris', schema: 2, exportedAt: new Date().toISOString(), entities: Object.values(ents), attachments: await backend.attachGet(null) }, null, 1);
}
export interface Parsed { items: Entity[]; attachments: Attachment[]; skipped: number; exportedAt: string; legacy: boolean }
export function parseBackup(text: string): Parsed {
  let data: any;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Це не коректний JSON. Перевірте, що файл або текст повний.'); }
  const legacy = data?.app === 'kingdom-chronicle';
  if ((!legacy && data?.app !== 'edir-tendaris') || !Array.isArray(data.entities)) throw new Error('Це не резервна копія Едір - Тендаріс чи Kingdom Chronicle.');
  if (data.schema > 2) throw new Error('Копію створено новішою версією програми. Спершу оновіть Едір - Тендаріс.');
  let items = data.entities.map(normalize).filter((e: Entity | null) => e && !e.purged) as Entity[];
  const skipped = data.entities.filter((x: any) => !x?.purged).length - items.length;
  if (legacy) items = migrateLegacy(items);
  const attachments = Array.isArray(data.attachments) ? data.attachments.filter((a: any) => okId(a?.id) && typeof a.data === 'string') : [];
  return { items, attachments, skipped, exportedAt: String(data.exportedAt || ''), legacy };
}
/** merge — додати відсутнє й оновити старіше; replace — повернути стан із копії, зайве перенести в кошик. */
export async function importBackup(parsed: Pick<Parsed, 'items' | 'attachments'>, mode: 'merge' | 'replace') {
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
  if (!old || old.purged) return false;
  commit({ ...old, vv: ents[old.id]?.vv || old.vv, u: stamp(ents[old.id]) });
  emit();
  return true;
}

/* ---------- Злиття з іншими пристроями ---------- */
export function applyRemote(items: Entity[], from: string): { taken: number; conflicts: number } {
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
  if (!c) return;
  const local = ents[id];
  commit({ ...result, vv: maxVV(local.vv, c.remote.vv), u: stamp(local) });
  const rest = { ...settings.conflicts };
  delete rest[id];
  emit();
  await flush();
  await setSetting('conflicts', rest);
}
