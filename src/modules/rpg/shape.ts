// Опис будови даних в одному місці. З нього виходять: типи TypeScript, перевірка чужих файлів, заповнення
// відсутніх полів типовими значеннями та JSON-схеми в docs/rpg/. Тож файл, код і документація не розходяться.
type Json = null | string | number | boolean | Json[] | { [k: string]: Json };
export interface Shape<T> { def: () => T; /** Привести до будови: зайве відкинути, відсутнє заповнити. */ fit: (v: unknown) => T; /** Що не так: шлях і пояснення. */ check: (v: unknown, path: string, out: string[]) => void; schema: () => Json }
export type Of<S> = S extends Shape<infer T> ? T : never;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export const text = (max = 200, def = ''): Shape<string> => ({
  def: () => def, fit: (v) => (typeof v === 'string' ? v.slice(0, max) : def),
  check: (v, p, out) => { if (typeof v !== 'string') out.push(`${p}: має бути текст`); else if (v.length > max) out.push(`${p}: довше за ${max} знаків`); },
  schema: () => ({ type: 'string', maxLength: max }),
});
export const num = (min: number, max: number, def: number, int = true): Shape<number> => ({
  def: () => def, fit: (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, int ? Math.round(v) : v)) : def),
  check: (v, p, out) => { if (typeof v !== 'number' || !Number.isFinite(v) || (int && !Number.isInteger(v))) out.push(`${p}: має бути ${int ? 'ціле ' : ''}число`); else if (v < min || v > max) out.push(`${p}: має бути від ${min} до ${max}`); },
  schema: () => ({ type: int ? 'integer' : 'number', minimum: min, maximum: max }),
});
export const flag = (def = false): Shape<boolean> => ({ def: () => def, fit: (v) => (typeof v === 'boolean' ? v : def), check: (v, p, out) => { if (typeof v !== 'boolean') out.push(`${p}: має бути true або false`); }, schema: () => ({ type: 'boolean' }) });
export const oneOf = <K extends string>(keys: readonly K[], def: K): Shape<K> => ({
  def: () => def, fit: (v) => (keys.includes(v as K) ? (v as K) : def),
  check: (v, p, out) => { if (!keys.includes(v as K)) out.push(`${p}: невідоме значення «${String(v).slice(0, 40)}»`); }, schema: () => ({ enum: [...keys] }),
});
export const maybe = <T>(s: Shape<T>, def: T | null = null): Shape<T | null> => ({ def: () => def, fit: (v) => (v === null ? null : v === undefined ? def : s.fit(v)), check: (v, p, out) => { if (v !== null) s.check(v, p, out); }, schema: () => ({ anyOf: [s.schema(), { type: 'null' }] }) });
export const many = <T>(s: Shape<T>, max = 500): Shape<T[]> => ({
  def: () => [], fit: (v) => (Array.isArray(v) ? v.slice(0, max).map(s.fit) : []),
  check: (v, p, out) => { if (!Array.isArray(v)) out.push(`${p}: має бути перелік`); else { if (v.length > max) out.push(`${p}: більше ніж ${max}`); v.slice(0, max).forEach((x, i) => s.check(x, `${p}[${i}]`, out)); } },
  schema: () => ({ type: 'array', maxItems: max, items: s.schema() }),
});
/** Словник: keys — дозволені ключі, або будь-які сталі ідентифікатори. */
export const dict = <T>(s: Shape<T>, keys?: readonly string[]): Shape<Record<string, T>> => {
  const ok = (k: string) => (keys ? keys.includes(k) : /^[^\u0000-\u001f]{1,60}$/.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k));
  return {
    def: () => ({}), fit: (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => ok(k)).slice(0, 300).map(([k, x]) => [k, s.fit(x)])) : {}),
    check: (v, p, out) => { if (!isObj(v)) out.push(`${p}: має бути словник`); else for (const [k, x] of Object.entries(v)) { if (!ok(k)) out.push(`${p}: невідомий ключ «${k.slice(0, 40)}»`); else s.check(x, `${p}.${k}`, out); } },
    schema: () => (keys ? { type: 'object', additionalProperties: false, properties: Object.fromEntries(keys.map((k) => [k, s.schema()])) } : { type: 'object', additionalProperties: s.schema() }) as Json,
  };
};
type Fields = Record<string, Shape<any>>;
/** need — поля, без яких файл не приймається. Решта відсутніх полів отримує типові значення: так читаються старіші файли. */
export const rec = <F extends Fields>(fields: F, need: (keyof F & string)[] = []): Shape<{ [K in keyof F]: Of<F[K]> }> => ({
  def: () => Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, s.def()])) as any,
  fit: (v) => { const o = isObj(v) ? v : {}; return Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, own(o, k) && o[k] !== undefined ? s.fit(o[k]) : s.def()])) as any; },
  check: (v, p, out) => { if (!isObj(v)) { out.push(`${p}: має бути запис`); return; } for (const k of need) if (!own(v, k)) out.push(`${p}.${k}: поля немає`); for (const [k, s] of Object.entries(fields)) if (own(v, k)) s.check(v[k], `${p}.${k}`, out); },
  schema: () => ({ type: 'object', required: need, properties: Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, s.schema()])) }),
});
export function problems(s: Shape<any>, v: unknown, name: string): string[] { const out: string[] = []; s.check(v, name, out); return out; }
