// Маніфест доповнення: хто воно, з чим сумісне, що зберігає і до чого просить доступу.
// Перевірка сувора: невідомий дозвіл чи поле з помилкою — відмова, а не здогад.
import { CARD_KINDS, KIND_LABEL, type Kind } from '../model';
import { parseVersion, validRange } from '../semver';

/** Версія інтерфейсу між програмою й доповненнями. Зростає лише тоді, коли старі доповнення перестають працювати. */
export const HOST_API = 1;

export type Permission = 'library:read' | 'library:write' | 'links:write' | 'politics:read' | `module:${string}:read`;
export interface CollectionDef { label: string; /** Версія будови даних: зростання вимагає перенесення (ModulePackage.migrate). */ version: number; /** Чи можуть читати інші доповнення. */ shared: boolean; /** Сторінка, яка відкриває запис цієї збірки: тоді його знаходить загальний пошук. */ open: string }
/** Як запис іншої системи стає записом цього доповнення: поле тут → поле там. */
export interface AcceptRule { collection: string; fields: Record<string, string> }
export interface ViewDef { id: string; title: string; icon: string }
export interface SettingDef { label: string; initial: string | number | boolean; /** account — їде з користувачем, device — лишається на комп’ютері. */ scope: 'account' | 'device' }
export interface ModuleManifest {
  id: string; name: string; version: string; description: string; author: string; icon: string;
  api: number;
  /** Сумісні версії програми та потрібні доповнення: діапазони semver. */
  app: string; requires: Record<string, string>; optional: Record<string, string>;
  permissions: Permission[];
  collections: Record<string, CollectionDef>;
  /** Ключ — вид запису бібліотеки (character) або «доповнення/збірка». */
  accepts: Record<string, AcceptRule>;
  views: ViewDef[];
  settings: Record<string, SettingDef>;
}

export const MODULE_ID = /^(?=.{2,32}$)[a-z][a-z0-9]*(\.[a-z0-9]+)*$/;
const KEY = /^[a-z][A-Za-z0-9]{0,31}$/;
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

export function permissionLabel(p: Permission, nameOf: (id: string) => string = (x) => x): string {
  if (p === 'library:read') return 'читати записи бібліотеки';
  if (p === 'library:write') return 'створювати й змінювати записи бібліотеки';
  if (p === 'politics:read') return 'читати політичну мапу: відносини держав, їхню історію, ставлення знаті';
  if (p === 'links:write') return 'додавати зв’язки між записами';
  return `читати дані доповнення «${nameOf(p.split(':')[1])}»`;
}

export function parseManifest(raw: unknown): ModuleManifest {
  const bad = (what: string): never => { throw new Error(`Некоректний маніфест доповнення: ${what}.`); };
  if (!isObj(raw)) return bad('це не опис доповнення');
  const known = ['id', 'name', 'version', 'description', 'author', 'icon', 'api', 'app', 'requires', 'optional', 'permissions', 'collections', 'accepts', 'views', 'settings'];
  for (const k of Object.keys(raw)) if (!known.includes(k)) bad(`невідоме поле «${k}»`);
  const text = (k: string, max: number, required = true) => {
    const v = raw[k] ?? '';
    if (typeof v !== 'string' || v.length > max || (required && !v.trim())) bad(`поле «${k}»`);
    return (v as string).trim();
  };
  const id = text('id', 32);
  if (!MODULE_ID.test(id) || id === 'core') bad('ідентифікатор: малі латинські літери, цифри та крапки');
  const version = text('version', 20);
  if (!parseVersion(version)) bad('версія має вигляд 1.2.3');
  if (!Number.isInteger(raw.api) || raw.api < 1) bad('поле «api»');
  const app = text('app', 60);
  if (!validRange(app)) bad('діапазон версій програми');
  const deps = (k: 'requires' | 'optional') => {
    const v = raw[k] ?? {};
    if (!isObj(v)) bad(`поле «${k}»`);
    for (const [m, range] of Object.entries(v)) if (!MODULE_ID.test(m) || m === id || typeof range !== 'string' || !validRange(range)) bad(`залежність «${m}»`);
    return v as Record<string, string>;
  };
  const requires = deps('requires'), optional = deps('optional');
  const permissions = (raw.permissions ?? []) as Permission[];
  if (!Array.isArray(permissions)) bad('поле «permissions»');
  for (const p of permissions) {
    const other = /^module:([^:]+):read$/.exec(String(p))?.[1];
    if (!['library:read', 'library:write', 'links:write', 'politics:read'].includes(p) && !(other && (requires[other] || optional[other]))) bad(`невідомий дозвіл «${p}»`);
  }
  const table = <T>(k: string, check: (key: string, v: any) => T): Record<string, T> => {
    const v = raw[k] ?? {};
    if (!isObj(v)) bad(`поле «${k}»`);
    return Object.fromEntries(Object.entries(v).map(([key, x]) => [key, isObj(x) ? check(key, x) : bad(`«${k}.${key}»`)]));
  };
  const collections = table('collections', (key, v): CollectionDef => {
    if (!KEY.test(key) || typeof v.label !== 'string' || !Number.isInteger(v.version) || v.version < 1) bad(`збірка «${key}»`);
    if (v.open && !(Array.isArray(raw.views) && raw.views.some((x: any) => x?.id === v.open))) bad(`збірка «${key}»: немає сторінки «${v.open}»`);
    return { label: v.label, version: v.version, shared: !!v.shared, open: v.open || '' };
  });
  const accepts = table('accepts', (key, v): AcceptRule => {
    const [mod, coll] = key.split('/');
    const source = coll ? (requires[mod] || optional[mod]) && KEY.test(coll) : CARD_KINDS.includes(key as Kind);
    if (!source || !collections[v.collection] || !isObj(v.fields) || !Object.entries(v.fields).every(([a, b]) => KEY.test(a) && typeof b === 'string' && KEY.test(b))) bad(`правило імпорту «${key}»`);
    return { collection: v.collection, fields: v.fields };
  });
  const views = (raw.views ?? []) as ViewDef[];
  if (!Array.isArray(views) || views.some((v) => !isObj(v) || !/^[a-z0-9]{1,24}$/.test(v.id) || typeof v.title !== 'string' || !v.title.trim()) || new Set(views.map((v) => v.id)).size !== views.length) bad('поле «views»');
  const settings = table('settings', (key, v): SettingDef => {
    if (!KEY.test(key) || typeof v.label !== 'string' || !['string', 'number', 'boolean'].includes(typeof v.initial) || !['account', 'device'].includes(v.scope)) bad(`параметр «${key}»`);
    return { label: v.label, initial: v.initial, scope: v.scope };
  });
  return {
    id, version, app, requires, optional, permissions: [...new Set(permissions)], collections, accepts, settings, api: raw.api,
    name: text('name', 60), description: text('description', 400, false), author: text('author', 80, false), icon: text('icon', 24, false),
    views: views.map((v) => ({ id: v.id, title: v.title.trim(), icon: typeof v.icon === 'string' ? v.icon : '' })),
  };
}

export const acceptLabel = (key: string) => (key.includes('/') ? key : KIND_LABEL[key as Kind]);
