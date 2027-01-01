// Посередник між доповненням і програмою. Доповнення не отримує ні бази, ні файлів, ні мережі: лише call(метод, дані).
// Туди й назад ідуть звичайні дані (JSON), тож той самий посередник зможе обслуговувати й ізольоване вікно (iframe)
// стороннього доповнення. Кожен виклик перевіряє, чи доповнення ввімкнене, чи має дозвіл і чи дані очікуваної форми.
import { canEdit, create, get, list, nameOf, newId, createWithId, onChange, patch, trash, universe } from '../store';
import { CARD_KINDS, SCHEMA, okId, type Entity, type Kind } from '../model';
import { formatRef, parseRef, refOf, resolveRef } from '../entityRef';
import { relate } from '../relations';
import { politicsSnapshot } from '../politics';
import { orderForDate } from '../eventOrder';
import { getPref, setPref } from '../prefs';
import { applyUpdates, contentOf, docsOf, importEntity, importStatus, originOf, viewOf, type ImportMode } from './exchange';
import { installedOf, isActive, packageOf } from './registry';
import type { ModuleManifest, Permission } from './manifest';

export type HostErrorCode = 'inactive' | 'denied' | 'invalid' | 'not-found' | 'read-only' | 'unknown-method';
export class HostError extends Error { constructor(readonly code: HostErrorCode, message: string) { super(message); this.name = 'HostError'; } }
export interface Host { id: string; call(method: string, args?: Record<string, unknown>): Promise<any>; /** Сповіщення, що дані всесвіту змінилися: варто перечитати своє. Самих даних не несе. */ watch(f: () => void): () => void }

/** Найбільший запис доповнення: довгі тексти вміщаються, а базу не роздути. */
const MAX_DOC = 512 * 1024, MAX_TEXT = 200_000, MAX_LIST = 500;
const invalid = (what: string): never => { throw new HostError('invalid', what); };
const str = (v: unknown, what: string, max = 200): string => (typeof v === 'string' && v.length <= max ? v : invalid(what));

type Ctx = { m: ModuleManifest; allow(p: Permission): void; write(): void };
const own = (c: Ctx, id: unknown): Entity => {
  const d = get(str(id, 'id'));
  if (!d || d.kind !== 'mod' || d.moduleId !== c.m.id) throw new HostError('not-found', 'У цього доповнення немає такого запису.');
  return d;
};
const core = (ref: unknown): Entity => {
  const r = parseRef(str(ref, 'ref', 300)), found = r?.system === 'core' ? resolveRef(r) : null;
  if (found?.state !== 'ok') throw new HostError('not-found', 'Запис бібліотеки не знайдено.');
  return found.entity;
};
const collection = (c: Ctx, name: unknown) => { const k = str(name, 'collection'); return c.m.collections[k] ? k : invalid(`невідома збірка «${k}»`); };
const object = (v: unknown, what: string): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return invalid(what);
  if (JSON.stringify(v).length > MAX_DOC) return invalid(`${what}: завеликий запис`);
  return v as Record<string, unknown>;
};
/** Лише наявні текстові поля та переліки посилань: службові поля, видалення й чужа будова недосяжні. */
function libraryFields(kind: Kind, raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(object(raw, 'fields'))) {
    const def = Object.prototype.hasOwnProperty.call(SCHEMA[kind], k) ? SCHEMA[kind][k] : undefined;
    if (typeof def === 'string') out[k] = str(v, `поле «${k}»`, MAX_TEXT);
    else if (Array.isArray(def) && k.endsWith('Ids') && Array.isArray(v) && v.every(okId)) out[k] = v;
    else invalid(`поле «${k}» недоступне`);
  }
  return out;
}
const refs = (v: unknown, kind: Kind): string[] => (v === undefined ? [] : Array.isArray(v) ? v.map((r) => core(r)).filter((e) => e.kind === kind).map((e) => e.id) : invalid(kind));
const doc = (d: Entity) => ({ id: d.id, ref: formatRef(refOf(d)), collection: d.collection, name: nameOf(d), data: contentOf(d), origin: originOf(d) });

const METHODS: Record<string, (c: Ctx, a: Record<string, unknown>) => unknown> = {
  'library.list': (c, a) => {
    c.allow('library:read');
    const kind = str(a.kind, 'kind') as Kind, q = str(a.query ?? '', 'query').trim().toLocaleLowerCase('uk');
    if (!CARD_KINDS.includes(kind)) return invalid(`невідомий вид «${kind}»`);
    return list(kind).filter((e) => !q || nameOf(e).toLocaleLowerCase('uk').includes(q)).slice(0, MAX_LIST).map((e) => ({ ref: formatRef(refOf(e)), kind, name: nameOf(e) }));
  },
  'library.get': (c, a) => { c.allow('library:read'); const e = core(a.ref); return { ref: formatRef(refOf(e)), kind: e.kind, name: nameOf(e), fields: contentOf(e) }; },
  'library.create': (c, a) => {
    c.allow('library:write'); c.write();
    const kind = str(a.kind, 'kind') as Kind;
    if (!CARD_KINDS.includes(kind)) return invalid(`невідомий вид «${kind}»`);
    return { ref: formatRef(refOf(get(create(kind, libraryFields(kind, a.fields)))!)) };
  },
  'library.update': (c, a) => { c.allow('library:write'); c.write(); const e = core(a.ref); patch(e.id, libraryFields(e.kind, a.fields)); return null; },
  // Подія в загальній хронології: стає на своє місце за датою. Лише коли людина сама про це попросила в доповненні.
  'library.event': (c, a) => {
    c.allow('library:write'); c.write();
    const fields = libraryFields('event', a.fields), states = refs(a.states, 'state'), first = states[0] || '';
    return { ref: formatRef(refOf(get(create('event', { ...fields, stateId: first, stateIds: states.slice(1), order: orderForDate(String(fields.dateStart || ''), states) }))!)) };
  },
  'world.info': () => ({ uid: universe.uid, name: nameOf(get('project')), canEdit: canEdit() }),
  'library.link': (c, a) => { c.allow('links:write'); c.write(); return { linked: !!relate(core(a.a).id, core(a.b).id, str(a.label ?? '', 'label')) }; },
  // Для майбутньої карти: лише читання, лише посилання на записи. Про саму карту політика нічого не знає.
  'politics.read': (c) => { c.allow('politics:read'); return politicsSnapshot(); },
  'data.list': (c, a) => docsOf(c.m.id, collection(c, a.collection)).map(doc),
  // Дешева відповідь на «що змінилося»: ідентифікатор → час зміни. Самі записи доповнення перечитує лише потрібні.
  'data.stamps': (c) => Object.fromEntries(docsOf(c.m.id).map((d) => [d.id, d.u])),
  'data.get': (c, a) => doc(own(c, a.id)),
  'data.view': (c, a) => viewOf(c.m, own(c, a.id)),
  'data.put': (c, a) => {
    c.write();
    const data = object(a.data, 'data');
    if (a.id !== undefined) { const d = own(c, a.id); patch(d.id, { data, ...(a.name !== undefined ? { name: str(a.name, 'name') } : {}) }); return { id: d.id }; }
    const k = collection(c, a.collection);
    return { id: createWithId('mod', newId('m'), { moduleId: c.m.id, collection: k, v: c.m.collections[k].version, name: str(a.name ?? '', 'name'), data }) };
  },
  // Кілька записів разом (передати предмет, дія з журналом): спершу перевіряється все, потім усе й записується.
  'data.batch': (c, a) => {
    c.write();
    if (!Array.isArray(a.puts) || a.puts.length > 200) return invalid('puts');
    const ready = a.puts.map((raw) => {
      const p = object(raw, 'puts'), data = object(p.data, 'data'), name = str(p.name ?? '', 'name');
      return p.id !== undefined ? { d: own(c, p.id), data, name, k: '' } : { d: null, data, name, k: collection(c, p.collection) };
    });
    return { ids: ready.map((x) => { if (x.d) { patch(x.d.id, { data: x.data, name: x.name }); return x.d.id; } return createWithId('mod', newId('m'), { moduleId: c.m.id, collection: x.k, v: c.m.collections[x.k].version, name: x.name, data: x.data }); }) };
  },
  'data.remove': (c, a) => { c.write(); trash(own(c, a.id).id); return null; },
  'import.run': (c, a) => {
    c.write();
    const ref = parseRef(str(a.ref, 'ref', 300)) ?? invalid('ref'), mode = str(a.mode, 'mode') as ImportMode;
    if (!['link', 'follow', 'copy'].includes(mode)) return invalid('mode');
    readable(c, ref.system, ref.kind);
    return importEntity(c.m, ref, mode, a.again === true);
  },
  'import.status': (c, a) => importStatus(c.m, own(c, a.id)),
  'import.apply': (c, a) => { c.write(); return { applied: applyUpdates(c.m, own(c, a.id), Array.isArray(a.take) ? a.take.filter((x): x is string => typeof x === 'string') : []) }; },
  'module.read': (c, a) => { const id = str(a.module, 'module'), k = str(a.collection, 'collection'); if (id !== c.m.id) readable(c, id, k); return docsOf(id, k).map(doc); },
  'settings.get': (c, a) => { const k = setting(c, a.key); return getPref(prefKey(c.m, k), c.m.settings[k].initial); },
  'settings.set': (c, a) => { const k = setting(c, a.key); if (typeof a.value !== typeof c.m.settings[k].initial) invalid(`параметр «${k}»`); setPref(prefKey(c.m, k), a.value); return null; },
};
const setting = (c: Ctx, key: unknown) => { const k = str(key, 'key'); return Object.prototype.hasOwnProperty.call(c.m.settings, k) ? k : invalid(`невідомий параметр «${k}»`); };
/** Параметри доповнення: у назві видно, чи їдуть вони з акаунтом. */
export const prefKey = (m: ModuleManifest, key: string) => `mod:${m.id}:${m.settings[key].scope}:${key}`;
/** Бібліотека — за дозволом; чуже доповнення — за дозволом і лише збірки, які воно відкрило. */
function readable(c: Ctx, system: string, kind: string) {
  if (system === 'core') return c.allow('library:read');
  if (system === c.m.id) return;
  c.allow(`module:${system}:read`);
  if (!isActive(system) || !packageOf(system)?.manifest.collections[kind]?.shared) throw new HostError('denied', `Доповнення «${system}» не відкриває цих даних.`);
}

const plain = <T,>(v: T): T => (v === undefined || v === null ? (null as T) : JSON.parse(JSON.stringify(v)));
export function hostFor(id: string): Host {
  return {
    id,
    watch: (f) => onChange(f),
    async call(method, args = {}) {
      const run = Object.prototype.hasOwnProperty.call(METHODS, method) ? METHODS[method] : null;
      if (!run) throw new HostError('unknown-method', `Невідома дія «${method}».`);
      const p = packageOf(id);
      if (!p || !isActive(id)) throw new HostError('inactive', 'Доповнення вимкнено.');
      const grants = installedOf(id)?.grants || [];
      const c: Ctx = {
        m: p.manifest,
        allow: (perm) => { if (!grants.includes(perm)) throw new HostError('denied', `Доповнення «${p.manifest.name}» не має дозволу «${perm}».`); },
        write: () => { if (!canEdit()) throw new HostError('read-only', 'У вас доступ лише для перегляду.'); },
      };
      return plain(run(c, plain(args) || {}));
    },
  };
}
