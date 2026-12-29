// Відкритий усесвіт і сервер: зв’язок між ними, черга, автоматичний обмін і чесний стан.
// Усе, що треба знати після перезапуску, лежить у базі самого всесвіту (службові ключі srv:*).
import { backend } from '../backend';
import { attachmentsOf } from '../richtext';
import { normalize, type Entity, type VV } from '../model';
import { compareVV } from '../merge';
import type { Role } from '../roles';
import { allRaw, canStore, flush, keepNewFields, loadAttachment, metaAtBoot, noteConflicts, onChange, poke, projectName, raw, settings, status, syncMerge, syncPut, universe } from '../store';
import { CHANGELOG } from '../../changelog';
import type { ApiError } from './contracts';
import { api, online, onOnline, refreshUser } from './online';
import { syncUniverse, type Known, type Replica } from './sync';

/** До якого всесвіту на якому сервері належить ця база. */
export interface Link { uid: string; server: string; epoch: string; cursor: number; role: Role; /** Версія програми: після оновлення вона може знати нові види записів. */ app: string; since: number }
export const LINK_KEY = 'srv:link';
const KNOWN = 'srv:known:', BUCKETS = 32;

export const world = {
  link: null as Link | null,
  running: false,
  /** Коли сервер востаннє підтвердив, що має все й нам нічого взяти. */
  confirmed: 0,
  error: '',
  /** Доступ закрито або всесвіт прибрано з сервера. */
  lost: false,
  lostFiles: 0, unknown: 0,
  last: null as { pulled: number; pushed: number; merged: number } | null,
};

/* ---------- Що сервер точно має ---------- */
const bucket = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) % BUCKETS; };
/** Записується частинами: одна правка не має переписувати відомості про тисячі записів. */
class KnownMap extends Map<string, Known> {
  dirty = new Set<number>();
  override set(id: string, k: Known) { this.dirty?.add(bucket(id)); return super.set(id, k); }
  override clear() { for (let i = 0; i < BUCKETS; i++) this.dirty.add(i); super.clear(); }
  async save() {
    const parts = [...this.dirty];
    this.dirty.clear();
    const out = new Map(parts.map((b) => [b, {} as Record<string, [number, VV]>]));
    for (const [id, k] of this) { const part = out.get(bucket(id)); if (part) part[id] = [k.seq, k.vv]; }
    try { for (const [b, v] of out) await backend.metaSet(KNOWN + b, JSON.stringify(v)); } catch (e) { parts.forEach((b) => this.dirty.add(b)); throw e; }
  }
}
const known = new KnownMap();
let files = new Set<string>();

async function save() {
  await flush();
  if (status.error) throw new Error(status.error);
  await known.save();
  await backend.metaSet(LINK_KEY, JSON.stringify(world.link));
}
const held = () => new Set(Object.entries(settings.conflicts).filter(([id, c]) => { const l = raw(id); return !l || !['newer', 'equal'].includes(compareVV(l.vv, c.remote.vv)); }).map(([id]) => id));
const replica: Replica = {
  get epoch() { return world.link!.epoch; }, set epoch(v) { world.link!.epoch = v; },
  get cursor() { return world.link!.cursor; }, set cursor(v) { world.link!.cursor = v; },
  known, held, save,
  // Програма друга, старіша за 1.6, не знає нових полів: їх відсутність — не те саме, що стирання.
  read: (e) => normalize(keepNewFields(e)),
  get: raw, all: allRaw, put: syncPut, merge: syncMerge,
  files: attachmentsOf, hasFile: (id) => files.has(id),
  async readFile(id) { const [a] = await backend.attachGet(id); return a ? { mime: a.mime, name: a.name, data: a.data } : null; },
  async writeFile(id, f) { await backend.attachPut({ id, ...f }); files.add(id); await loadAttachment(id); },
};

/* ---------- Скільки чекає ---------- */
/** Записи, звірені з відомою версією сервера. І запис, і версія незмінні, тож удруге порівнювати нічого. */
const clean = new WeakMap<Entity, Known>();
/** Записи, яких сервер ще не підтвердив (без тих, що чекають на рішення людини). Рахується під час кожного перемалювання панелі. */
export function pending(): number {
  if (!world.link) return 0;
  const h = held();
  let n = 0;
  for (const e of allRaw()) {
    const k = known.get(e.id);
    if (k && clean.get(e) === k) continue;
    const order = k ? compareVV(e.vv, k.vv) : 'newer';
    if (order === 'newer' || order === 'concurrent') { if (!h.has(e.id)) n++; } else clean.set(e, k!);
  }
  return n;
}

/* ---------- Прохід ---------- */
let repaired = false;
/** Зображення, які колись не дійшли: раз за сеанс звіряємо всі. */
async function repair(uid: string) {
  const all = [...new Set(allRaw().flatMap((e) => (e.purged ? [] : attachmentsOf(e))))];
  const absent = new Set<string>();
  for (let i = 0; i < all.length; i += 1000) for (const id of await api.attachments.missing(uid, all.slice(i, i + 1000))) absent.add(id);
  let lost = 0;
  for (const id of all) {
    if (!files.has(id) && !absent.has(id)) await replica.writeFile(id, await api.attachments.get(uid, id));
    else if (absent.has(id) && files.has(id) && world.link!.role !== 'viewer') { const f = await replica.readFile(id); if (f) await api.attachments.put(uid, id, f); }
    else if (absent.has(id) && !files.has(id)) lost++;
  }
  world.lostFiles = lost;
  repaired = true;
}
const ready = () => !!world.link && online.phase === 'signed' && online.serverId === world.link.server && canStore() && status.ready;

async function pass(): Promise<void> {
  const link = world.link!;
  await flush();
  if (status.error) throw new Error(status.error);
  const head = await api.sync.head(link.uid);
  setRole(head.role);
  // Нових змін немає в жодного з боків: сервер підтвердив стан, більше питати нічого.
  if (head.epoch === link.epoch && head.head <= link.cursor && (!pending() || head.role === 'viewer') && repaired) return;
  if (allRaw().length && (!link.cursor || head.epoch !== link.epoch)) await backend.snapshotCreate('before-server');
  files = new Set(await backend.attachIds());
  // Записи з дуже старих файлів копій не мали версій, а без версії сервер не зміг би їх порівняти.
  for (const e of allRaw()) if (!Object.keys(e.vv).length) syncMerge(e);
  const r = await syncUniverse(api, link.uid, replica);
  world.last = { pulled: r.pulled, pushed: r.pushed, merged: r.merged };
  world.unknown = r.unknown;
  await noteConflicts(r.conflicts.map((c) => ({ id: c.id, remote: c.server, from: c.from, base: c.base })));
  setRole(r.role);
  if (!repaired) await repair(link.uid);
  await save();
}
function setRole(role: Role) {
  if (universe.online === role && world.link!.role === role) return;
  world.link!.role = role;
  universe.online = role;
  void remember();
}

let fails = 0, timer: ReturnType<typeof setTimeout> | undefined, again = false;
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
const FRESH = 100_000;
function plan(ms: number) { clearTimeout(timer); timer = setTimeout(() => void syncServer(), ms); }
/** Один прохід обміну. Одночасних не буває: прохання під час роботи означає «ще раз одразу після». */
export async function syncServer(): Promise<void> {
  if (!ready()) { poke(); return; }
  if (world.running) { again = true; return; }
  world.running = true; again = false;
  poke();
  try {
    await pass();
    Object.assign(world, { confirmed: Date.now(), error: '', lost: false });
    fails = 0;
  } catch (e) {
    const code = (e as ApiError)?.code || '';
    fails++;
    world.lost = code === 'not-found';
    // «Немає зв’язку» — не помилка: про це каже online.offline, а зміни просто чекають.
    world.error = code === 'unavailable' || code === 'unauthorized' || world.lost ? '' : String((e as Error).message || e);
    if (code !== 'unavailable') world.confirmed = 0;
  } finally {
    world.running = false;
    poke();
  }
  plan(again ? 300 : fails ? Math.min(60_000, 5_000 * 2 ** Math.min(fails - 1, 4)) : hidden() ? 60_000 : 8_000);
}

/* ---------- Зв’язок із сервером ---------- */
/** Акаунт пам’ятає, які його всесвіти спільні: видно в головному меню без відкривання бази. */
async function remember() {
  const l = world.link;
  await backend.settings.set(`online:${universe.id}`, JSON.stringify(l ? { uid: l.uid, server: l.server, role: l.role } : null)).catch(() => {});
}
export const newLink = (uid: string, role: Role): Link => ({ uid, server: online.serverId, epoch: '', cursor: 0, role, app: CHANGELOG[0].version, since: Date.now() });
/** Зробити відкритий усесвіт спільним: створити місце на сервері й вивантажити все. */
export async function shareWorld() {
  // «legacy» — спільна позначка всіх баз 1.0.0, на сервері кожен усесвіт має власну.
  const fresh = () => `w${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  let uid = /^[A-Za-z0-9]{8,64}$/.test(universe.uid) ? universe.uid : fresh(), role: Role = 'owner';
  const name = projectName() || 'Всесвіт без назви';
  const there = (await api.universes.list()).find((x) => x.universe.uid === uid && !x.universe.deletedAt);
  if (there) role = there.membership.role;
  else {
    try { await api.universes.create(uid, name); }
    catch (e) { if ((e as ApiError).code !== 'conflict') throw e; uid = fresh(); await api.universes.create(uid, name); }
  }
  await attach(newLink(uid, role));
}
async function attach(link: Link | null) {
  world.link = link;
  known.clear();
  repaired = false;
  Object.assign(world, { confirmed: 0, error: '', lost: false, lostFiles: 0, last: null });
  universe.online = link?.role ?? null;
  await save();
  await remember();
  if (link) await syncServer(); else poke();
}
/** Від’єднати: записи лишаються тут, на сервері нічого не змінюється. */
export async function detachWorld() {
  clearTimeout(timer);
  while (world.running) await new Promise((r) => setTimeout(r, 100));
  await attach(null);
}

/** Прочитати збережений зв’язок і почати стежити. Викликається раз, коли всесвіт відкрито. */
export function startServerSync() {
  try { world.link = JSON.parse(metaAtBoot.get(LINK_KEY) || 'null'); } catch { world.link = null; }
  for (let i = 0; i < BUCKETS; i++) {
    try { for (const [id, [seq, vv]] of Object.entries(JSON.parse(metaAtBoot.get(KNOWN + i) || '{}') as Record<string, [number, VV]>)) known.set(id, { seq, vv }); } catch { /* сервер скаже ще раз */ }
  }
  known.dirty.clear();
  if (world.link) {
    if (world.link.app !== CHANGELOG[0].version) { world.link.app = CHANGELOG[0].version; world.link.cursor = 0; }
    universe.online = world.link.role;
    void remember();
  }
  let stamp = 0, first = 0, soon: ReturnType<typeof setTimeout> | undefined;
  onChange(() => {
    if (!world.link) return;
    const newest = allRaw().reduce((m, e) => Math.max(m, e.u), 0);
    if (newest <= stamp) return;
    const start = !stamp;
    stamp = newest;
    if (start || world.running) return;
    // Невдовзі після останньої правки, але не довше пів хвилини, якщо людина пише без упину.
    first ||= Date.now();
    clearTimeout(soon);
    soon = setTimeout(() => { first = 0; if (!online.offline) void syncServer(); }, Math.max(0, Math.min(2_500, first + 30_000 - Date.now())));
  });
  onOnline(poke);
  // Прокинулися, повернулися до вікна чи з’явилася мережа — перевіряємо одразу.
  const now = () => { if (!hidden()) void syncServer(); };
  if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', now); window.addEventListener('online', now); }
  plan(400);
  setTimeout(() => { if (online.phase === 'signed') void refreshUser().catch(() => {}); }, 3_000);
}

/* ---------- Стан словами ---------- */
const forms = (n: number, one: string, few: string, many: string) => { const a = n % 10, b = n % 100; return `${n} ${a === 1 && b !== 11 ? one : a > 1 && a < 5 && (b < 12 || b > 14) ? few : many}`; };
export const waitingText = (n: number) => forms(n, 'зміна очікує синхронізації', 'зміни очікують синхронізації', 'змін очікують синхронізації');
const time = (ms: number) => new Date(ms).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

/** Зелений — лише коли сервер щойно підтвердив усе; сірий — сервера немає або обмін вимкнено. */
export function serverStatus(now = Date.now()): { state: 'off' | 'waiting' | 'ok' | 'error'; text: string } {
  const n = pending(), rest = n ? ` ${waitingText(n)}.` : '';
  if (!world.link) return { state: 'off', text: online.phase === 'none' ? 'Сервер не налаштовано. Усе зберігається лише на цьому комп’ютері.' : 'Цей усесвіт не спільний. Усе зберігається лише на цьому комп’ютері.' };
  if (online.phase !== 'signed') return { state: 'off', text: `Обмін зупинено: увійдіть на сервер.${rest}` };
  if (online.serverId !== world.link.server) return { state: 'off', text: `Цей усесвіт належить іншому серверу, ніж той, на який ви увійшли.${rest}` };
  if (!canStore()) return { state: 'off', text: 'Обмін недоступний: у цього акаунта доступ лише для перегляду.' };
  if (world.lost) return { state: 'error', text: 'Доступ до цього всесвіту на сервері закрито. Ваша копія лишилася на цьому комп’ютері.' };
  const conflicts = Object.keys(settings.conflicts).length;
  if (conflicts) return { state: 'waiting', text: `Виник конфлікт. Потрібне вирішення (${conflicts}).${rest}` };
  if (online.offline) return { state: 'off', text: `Сервер недоступний.${rest || ' Усе збережено на цьому комп’ютері.'}` };
  if (world.error) return { state: 'error', text: `Синхронізація не вдалася: ${world.error}${rest}` };
  if (n && world.link.role === 'viewer') return { state: 'waiting', text: `У вас доступ лише для перегляду, тому ваші попередні зміни (${n}) на сервер не підуть.` };
  if (n) return { state: 'waiting', text: `Локально збережено. Очікує відправлення на сервер: ${n}.` };
  if (!world.confirmed || now - world.confirmed > FRESH) return { state: 'waiting', text: 'Локально збережено. Перевіряю сервер…' };
  return { state: 'ok', text: `Синхронізовано. Сервер підтвердив усі зміни о ${time(world.confirmed)}.` };
}
