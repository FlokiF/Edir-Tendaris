// Обмін записами між системами. Три види, які не можна плутати:
//   link   — посилання: даних не копіюємо, завжди видно нинішній оригінал;
//   follow — копія, що пам’ятає оригінал і може оновитися з нього з вашого дозволу;
//   copy   — незалежна копія: оригінал більше на неї не впливає.
// Повторний імпорт того самого запису повертає вже наявний, а не створює другий.
import { createWithId, get, list, nameOf, newId, patch, raw, restore } from '../store';
import { SCHEMA, type Entity, type Kind } from '../model';
import { formatRef, parseRef, refOf, resolveRef, type EntityRef } from '../entityRef';
import type { ModuleManifest } from './manifest';

export type ImportMode = 'link' | 'follow' | 'copy';
export interface Origin { mode: ImportMode; ref: string; name: string; at: number; /** Значення оригіналу під час останнього оновлення (лише follow). */ base: Record<string, unknown> }

/** Зміст запису без службових полів: саме його бачать інші системи. */
export function contentOf(e: Entity): Record<string, unknown> {
  if (e.kind === 'mod') return structuredClone(e.data);
  return structuredClone(Object.fromEntries(Object.keys(SCHEMA[e.kind]).map((k) => [k, e[k]])));
}
const typeOf = (r: EntityRef) => (r.system === 'core' ? r.kind : `${r.system}/${r.kind}`);
function mapped(manifest: ModuleManifest, ref: EntityRef, source: Entity): Record<string, unknown> {
  const rule = manifest.accepts[typeOf(ref)];
  const from = contentOf(source);
  return Object.fromEntries(Object.entries(rule.fields).filter(([, theirs]) => theirs in from).map(([mine, theirs]) => [mine, from[theirs]]));
}

/** Однаковий на всіх комп’ютерах ідентифікатор імпорту: друг, що імпортує той самий запис, не створить дубліката. */
function stableId(...parts: string[]): string {
  const text = parts.join('|');
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 16777619); b = (Math.imul(b, 33) ^ text.charCodeAt(i)) >>> 0; }
  return `mo_${(a >>> 0).toString(36)}_${b.toString(36)}_${text.length}`;
}

export const docsOf = (moduleId: string, collection?: string) => list('mod').filter((d) => d.moduleId === moduleId && (!collection || d.collection === collection));
export const originOf = (doc: Entity): Origin | null => (doc.origin?.mode ? (doc.origin as Origin) : null);

export interface ImportResult { id: string; created: boolean }
/** again — справді потрібна ще одна незалежна копія. */
export function importEntity(manifest: ModuleManifest, ref: EntityRef, mode: ImportMode, again = false): ImportResult {
  const found = resolveRef(ref);
  if (found.state !== 'ok') throw new Error(found.state === 'other-universe' ? 'Цей запис належить іншому всесвіту.' : 'Запис для імпорту не знайдено.');
  const rule = manifest.accepts[typeOf(ref)];
  if (!rule) throw new Error(`«${manifest.name}» не приймає записів цього виду.`);
  const key = formatRef(ref);
  const same = docsOf(manifest.id, rule.collection).find((d) => originOf(d)?.ref === key && originOf(d)!.mode === mode);
  if (same && !(mode === 'copy' && again)) return { id: same.id, created: false };
  const fields = mapped(manifest, ref, found.entity);
  const origin: Origin = { mode, ref: key, name: found.name, at: Date.now(), base: mode === 'follow' ? fields : {} };
  const id = mode === 'copy' ? newId('m') : stableId(manifest.id, rule.collection, mode, key);
  // Прибраний у кошик імпорт повертається зі своїми правками, а не перезаписується.
  const old = raw(id);
  if (old?.del && !old.purged) { restore(id); return { id, created: false }; }
  return { id: createWithId('mod', id, { moduleId: manifest.id, collection: rule.collection, v: manifest.collections[rule.collection].version, name: found.name, data: mode === 'link' ? {} : fields, origin }), created: true };
}

export interface FieldChange { field: string; was: unknown; now: unknown; mine: unknown; /** Поле змінили і тут, і в оригіналі: вибирає людина. */ clash: boolean }
export type ImportStatus = { state: 'own' | 'independent' | 'current' | 'live' | 'trashed' | 'missing' } | { state: 'changed'; changes: FieldChange[] };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function importStatus(manifest: ModuleManifest, doc: Entity): ImportStatus {
  const o = originOf(doc);
  if (!o) return { state: 'own' };
  if (o.mode === 'copy') return { state: 'independent' };
  const ref = parseRef(o.ref), found = resolveRef(o.ref);
  if (!ref || found.state !== 'ok') return { state: found.state === 'trashed' ? 'trashed' : 'missing' };
  if (o.mode === 'link') return { state: 'live' };
  const now = manifest.accepts[typeOf(ref)] ? mapped(manifest, ref, found.entity) : {};
  const changes = Object.keys(now).filter((f) => !same(now[f], o.base[f]) && !same(now[f], doc.data[f]))
    .map((field) => ({ field, was: o.base[field], now: now[field], mine: doc.data[field], clash: !same(doc.data[field], o.base[field]) }));
  return changes.length ? { state: 'changed', changes } : { state: 'current' };
}
/** Взяти зміни оригіналу. Поля, які змінювали й тут, беруться лише якщо вони названі в take. */
export function applyUpdates(manifest: ModuleManifest, doc: Entity, take: string[] = []): number {
  const s = importStatus(manifest, doc);
  if (s.state !== 'changed') return 0;
  const chosen = s.changes.filter((c) => !c.clash || take.includes(c.field));
  if (!chosen.length) return 0;
  const o = originOf(doc)!;
  const next = Object.fromEntries(chosen.map((c) => [c.field, c.now]));
  const found = resolveRef(o.ref);
  patch(doc.id, { data: { ...doc.data, ...next }, origin: { ...o, at: Date.now(), name: found.name || o.name, base: { ...o.base, ...next } } });
  return chosen.length;
}
/** Що показувати: для посилання — живі поля оригіналу, доповнені власними. */
export function viewOf(manifest: ModuleManifest, doc: Entity): { name: string; data: Record<string, unknown>; source: ImportStatus['state'] } {
  const o = originOf(doc), status = importStatus(manifest, doc).state;
  if (o?.mode !== 'link' || status !== 'live') return { name: nameOf(doc), data: contentOf(doc), source: status };
  const ref = parseRef(o.ref)!, e = get(ref.id)!;
  return { name: nameOf(e), data: { ...(manifest.accepts[typeOf(ref)] ? mapped(manifest, ref, e) : {}), ...contentOf(doc) }, source: status };
}

/* ---------- Файл обміну ---------- */
export const EXCHANGE_VERSION = 1;
export interface ExchangeItem { ref: string; name: string; v: number; data: Record<string, unknown>; origin: Origin | null }
/** Дані доповнення одним файлом: перед видаленням або для перенесення в інший усесвіт. */
export const exportModuleData = (moduleId: string): string => JSON.stringify({
  app: 'edir-tendaris-exchange', version: EXCHANGE_VERSION, module: moduleId, exportedAt: new Date().toISOString(),
  items: docsOf(moduleId).map((d): ExchangeItem => ({ ref: formatRef(refOf(d)), name: nameOf(d), v: d.v, data: d.data, origin: originOf(d) })),
}, null, 1);
export function readExchange(text: string): { module: string; items: ExchangeItem[] } {
  let raw: any;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { raw = null; }
  if (raw?.app !== 'edir-tendaris-exchange' || !Array.isArray(raw.items)) throw new Error('Це не файл даних доповнення.');
  if (Number(raw.version) > EXCHANGE_VERSION) throw new Error('Файл створено новішою версією програми.');
  return { module: String(raw.module), items: raw.items.filter((i: any) => i && parseRef(i.ref)?.system === raw.module && i.data && typeof i.data === 'object' && !Array.isArray(i.data)) };
}
/** Повернути дані з файлу. Наявні записи не перезаписуються. */
export function importModuleData(text: string): number {
  const file = readExchange(text);
  let n = 0;
  for (const i of file.items) {
    const ref = parseRef(i.ref)!;
    if (raw(ref.id) && !raw(ref.id)!.purged) continue;
    if (createWithId('mod', ref.id, { moduleId: file.module, collection: ref.kind, v: Number(i.v) || 1, name: String(i.name || ''), data: i.data, origin: i.origin || {} })) n++;
  }
  return n;
}
