// Ігрові дані на екрані. Усе читається й пишеться лише через посередника (host): бази модуль не бачить.
// Тут же — дії з персонажем: лист і журнал записуються разом, а останню дію можна скасувати.
import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { Host } from '../../lib/modules/host';
import { oops, toast } from '../../ui';
import { play, type SoundName } from '../../lib/sounds';
import { EntryShape, SHAPES, newKey, type Campaign, type Collection, type DataOf, type Entry, type Hero, type LogPage, type OwnRace } from './model';
import type { Done, Line } from './rules/actions';

export interface Doc<C extends Collection = Collection> { id: string; name: string; data: DataOf<C> }
interface World { uid: string; name: string; canEdit: boolean }
let host: Host | null = null;
let world: World = { uid: '', name: '', canEdit: false };
let docs = new Map<string, { collection: Collection; u: number; doc: Doc<any> }>();
let version = 0, loading: Promise<void> | null = null, again = false, off: (() => void) | null = null;
const subs = new Set<() => void>(), byKind = new Map<Collection, { v: number; list: Doc<any>[] }>();
const emit = () => { version++; subs.forEach((f) => f()); };
const fit = (collection: Collection, raw: { id: string; name: string; data: unknown }): Doc => ({ id: raw.id, name: raw.name, data: SHAPES[collection].fit(raw.data) as any });

async function pull() {
  if (!host) return;
  const info: World = await host.call('world.info');
  let changed = info.uid !== world.uid || info.canEdit !== world.canEdit || info.name !== world.name;
  if (info.uid !== world.uid) { docs = new Map(); pages.clear(); past.clear(); }
  world = info;
  const stamps: Record<string, number> = await host.call('data.stamps');
  for (const id of [...docs.keys()]) if (!(id in stamps)) { docs.delete(id); changed = true; }
  const fresh = Object.entries(stamps).filter(([id, u]) => docs.get(id)?.u !== u);
  for (const [id, u] of fresh) { const raw = await host.call('data.get', { id }); if (raw.collection in SHAPES) { docs.set(id, { collection: raw.collection, u, doc: fit(raw.collection, raw) }); changed = true; } }
  if (changed) emit();
}
function load(): Promise<void> {
  if (loading) { again = true; return loading; }
  loading = pull().catch((e) => { if (e?.code !== 'inactive') oops(e?.message || e); }).finally(() => { loading = null; if (again) { again = false; void load(); } });
  return loading;
}
/** Підключити сторінку до даних. Між сторінками модуля дані лишаються, тож нічого не блимає. */
export function useRpg(h: Host) {
  useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => version);
  useLayoutEffect(() => { host = h; off?.(); off = h.watch(() => void load()); void load(); return () => { off?.(); off = null; }; }, [h]);
}
/** Лише для перевірок. */
export async function attach(h: Host) { host = h; off?.(); off = h.watch(() => void load()); await load(); }
export const refresh = load;
export const useVersion = () => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => version);
export const canEdit = () => world.canEdit;
export const worldName = () => world.name;
export function all<C extends Collection>(collection: C): Doc<C>[] {
  const c = byKind.get(collection);
  if (c?.v === version) return c.list;
  const list = [...docs.values()].filter((d) => d.collection === collection).map((d) => d.doc);
  byKind.set(collection, { v: version, list });
  return list;
}
export const find = <C extends Collection>(collection: C, id: string): Doc<C> | null => { const d = docs.get(id); return d?.collection === collection ? d.doc : null; };
export const raceOfHero = (h: Hero): OwnRace | null => (h.raceId ? find('races', h.raceId)?.data || null : null);

const nameIn = (data: any) => String(data.name ?? '').slice(0, 200);
/** Записати одразу на екран і в базу. */
export async function save<C extends Collection>(collection: C, id: string, data: DataOf<C>): Promise<boolean> {
  const d = docs.get(id);
  if (!host || !d) return false;
  data = SHAPES[collection].fit(data) as DataOf<C>;
  docs.set(id, { ...d, doc: { id, name: nameIn(data), data } }); emit();
  try { await host.call('data.put', { id, name: nameIn(data), data }); return true; } catch (e: any) { oops(e.message); docs.delete(id); await load(); return false; }
}
export async function create<C extends Collection>(collection: C, data: DataOf<C>, quiet = false): Promise<string> {
  try { const { id } = await host!.call('data.put', { collection, name: nameIn(data), data }); await load(); if (!quiet) play(collection === 'heroes' ? 'createCharacter' : 'create'); return id; } catch (e: any) { oops(e.message); return ''; }
}
export async function remove(id: string) { try { await host!.call('data.remove', { id }); play('remove'); await load(); } catch (e: any) { oops(e.message); } }
export const addEvent = (args: { fields: Record<string, unknown>; states?: string[] }): Promise<{ ref: string }> => host!.call('library.event', args);
export const setting = (key: string): Promise<any> => host!.call('settings.get', { key });

/* ---------- Журнал і дії ---------- */
const PAGE = 120;
/** Сторінки, які пише саме цей запуск програми: «персонаж|кампанія» → запис. */
const pages = new Map<string, string>();
let live = '';
/** Кампанія, сесія якої зараз триває. */
export const liveCampaign = () => (live && find('campaigns', live) ? live : '');
export const setLive = (id: string) => { live = id; emit(); };
export function campaignOf(heroId: string): string {
  const mine = all('campaigns').filter((c) => c.data.heroes.includes(heroId) && c.data.status === 'on');
  return mine.find((c) => c.id === live)?.id || (mine.length === 1 ? mine[0].id : '');
}
interface Put { id?: string; collection?: Collection; name: string; data: any }
/** Додати рядки до власної сторінки журналу. Повертає, що записати, і як запам’ятати нову сторінку. */
function logPut(hero: string, campaign: string, lines: (Line & Partial<Entry>)[], time: number | null): { put: Put; ids: string[]; keep: (id: string) => void } | null {
  if (!lines.length) return null;
  const entries = lines.map((l, i) => EntryShape.fit({ ...EntryShape.def(), at: Date.now() + i, time, game: campaign ? find('campaigns', campaign)?.data.now || '' : '', ...l, id: newKey() })), key = `${hero}|${campaign}`, page = find('journal', pages.get(key) || '');
  const keep = (id: string) => { pages.set(key, id); }, ids = entries.map((e) => e.id);
  if (page && page.data.entries.length + entries.length <= PAGE) return { put: { id: page.id, name: page.name, data: { ...page.data, entries: [...page.data.entries, ...entries] } }, ids, keep };
  const who = hero ? find('heroes', hero)?.name || '' : find('campaigns', campaign)?.name || '';
  return { put: { collection: 'journal', name: `Журнал: ${who || 'гра'}`, data: { hero, campaign, entries } as LogPage }, ids, keep };
}
interface Past { before: Hero; after: string; entries: string[]; label: string }
const past = new Map<string, Past[]>();
const same = (h: Hero) => JSON.stringify(h);
export const undoable = (id: string) => past.get(id)?.at(-1) || null;
export interface ActOptions { sound?: SoundName; quiet?: boolean; label?: string }
/** Дія з одним або двома персонажами: листи й журнал — одним записом, усе або нічого. */
export async function act(list: { id: string; done: Done }[], o: ActOptions = {}): Promise<boolean> {
  const puts: Put[] = [], after: ((id: string) => void)[] = [];
  for (const { id, done } of list) {
    const doc = find('heroes', id), hero = SHAPES.heroes.fit(done.hero); if (!doc) return false;
    puts.push({ id, name: nameIn(hero), data: hero }); after.push(() => {});
    const log = logPut(id, campaignOf(id), done.log, done.hero.time), stack = past.get(id) || [];
    past.set(id, [...stack.slice(-19), { before: doc.data, after: same(hero), entries: log?.ids || [], label: o.label || done.log[0]?.text || '' }]);
    if (log) { puts.push(log.put); after.push(log.keep); }
  }
  try {
    const { ids } = await host!.call('data.batch', { puts }); ids.forEach((id: string, i: number) => after[i](id));
    if (o.sound) play(o.sound); await load(); return true;
  } catch (e: any) { list.forEach(({ id }) => past.get(id)?.pop()); oops(e.message); await load(); return false; }
}
/** Повернути лист таким, яким він був до останньої дії. Якщо після неї лист змінили інакше, нічого не чіпаємо. */
export async function undo(id: string): Promise<boolean> {
  const stack = past.get(id) || [], last = stack.at(-1), doc = find('heroes', id);
  if (!last || !doc) return false;
  if (same(doc.data) !== last.after) { past.delete(id); toast('Після тієї дії лист уже змінили: скасувати її не можна.'); emit(); return false; }
  stack.pop();
  const puts: Put[] = [{ id, name: nameIn(last.before), data: last.before }];
  for (const p of all('journal')) if (p.data.entries.some((e) => last.entries.includes(e.id))) puts.push({ id: p.id, name: p.name, data: { ...p.data, entries: p.data.entries.filter((e) => !last.entries.includes(e.id)) } });
  try { await host!.call('data.batch', { puts }); play('windowClose'); await load(); toast('Останню дію скасовано'); return true; } catch (e: any) { oops(e.message); return false; }
}
/** Власний запис журналу. */
export async function note(o: { hero?: string; campaign?: string; lines: (Line & Partial<Entry>)[] }) {
  const log = logPut(o.hero || '', o.campaign || '', o.lines, o.hero ? find('heroes', o.hero)?.data.time ?? null : null); if (!log) return;
  try { const { ids } = await host!.call('data.batch', { puts: [log.put] }); log.keep(ids[0]); await load(); } catch (e: any) { oops(e.message); }
}
export interface Row extends Entry { page: string; hero: string; campaign: string }
export const entries = (f: { hero?: string; campaign?: string } = {}): Row[] => all('journal').filter((p) => (!f.hero || p.data.hero === f.hero) && (!f.campaign || p.data.campaign === f.campaign)).flatMap((p) => p.data.entries.map((e) => ({ ...e, page: p.id, hero: p.data.hero, campaign: p.data.campaign }))).sort((a, b) => b.at - a.at);
export const editEntry = (row: Row, change: Partial<Entry> | null) => { const p = find('journal', row.page); return p && save('journal', p.id, { ...p.data, entries: change ? p.data.entries.map((e) => (e.id === row.id ? { ...e, ...change } : e)) : p.data.entries.filter((e) => e.id !== row.id) }); };
export const membersOf = (c: Campaign) => c.heroes.map((id) => find('heroes', id)).filter(Boolean) as Doc<'heroes'>[];
