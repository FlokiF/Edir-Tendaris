// Універсальне посилання на будь-який запис: «edir:<всесвіт>/<система>/<вид>/<запис>».
// Система — core (основна бібліотека) або ідентифікатор доповнення. Усі частини сталі: перейменування,
// обмін між комп’ютерами чи відновлення з копії посилання не ламають.
import { get, raw, nameOf, universe } from './store';
import { CARD_KINDS, okId, type Entity, type Kind } from './model';
import { MODULE_ID } from './modules/manifest';

export interface EntityRef { universe: string; system: string; kind: string; id: string }

export function refOf(e: Entity): EntityRef {
  return e.kind === 'mod' ? { universe: universe.uid, system: e.moduleId, kind: e.collection, id: e.id } : { universe: universe.uid, system: 'core', kind: e.kind, id: e.id };
}
export const formatRef = (r: EntityRef) => `edir:${r.universe}/${r.system}/${r.kind}/${r.id}`;
export function parseRef(text: string): EntityRef | null {
  const m = /^edir:([A-Za-z0-9]{1,64})\/([a-z0-9.]{2,32})\/([A-Za-z0-9]{1,32})\/([A-Za-z0-9_]{1,80})$/.exec(String(text));
  if (!m || (m[2] !== 'core' && !MODULE_ID.test(m[2])) || (m[2] === 'core' && !CARD_KINDS.includes(m[3] as Kind))) return null;
  return { universe: m[1], system: m[2], kind: m[3], id: m[4] };
}

export type Resolved = { state: 'ok'; entity: Entity; name: string } | { state: 'trashed'; name: string } | { state: 'missing' | 'other-universe'; name: '' };
/** Знайти запис за посиланням. Запис іншого всесвіту не відкривається: у ньому свої права. */
export function resolveRef(ref: EntityRef | string): Resolved {
  const r = typeof ref === 'string' ? parseRef(ref) : ref;
  if (!r || !okId(r.id)) return { state: 'missing', name: '' };
  if (r.universe !== universe.uid) return { state: 'other-universe', name: '' };
  const e = raw(r.id);
  const fits = e && !e.purged && (r.system === 'core' ? e.kind === r.kind : e.kind === 'mod' && e.moduleId === r.system && e.collection === r.kind);
  if (!fits) return { state: 'missing', name: '' };
  return get(r.id) ? { state: 'ok', entity: e, name: nameOf(e) } : { state: 'trashed', name: nameOf(e) };
}
