// Взаємні посилання між усіма сутностями та глобальний пошук.
import { plainText } from './richtext';
import { everything, get, list, nameOf, project } from './store';
import { ownerIds, holdingsOfPlace } from './geo';
import { parseYear } from './dates';
import { statesIn, periodOf } from './textLinks';
import { CARD_KINDS, type Entity, type Kind } from './model';

const SKIP = new Set(['id', 'kind', 'vv', 'u', 'c', 'del', 'name', 'title', 'categoryId']);
const alt = (e: Entity) => [nameOf(e), e.altNames, e.nicknames].filter(Boolean).join('\n');

/** Усі рядки запису: тексти та ідентифікатори посилань (включно з вкладеними). */
function strings(v: unknown, out: string[]) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}
// Належність місця державам беремо із записів володіння, а не зі старого поля.
const fields = (e: Entity) => strings(Object.entries(e).filter(([k]) => !SKIP.has(k) && !(e.kind === 'place' && k === 'stateIds')).map(([, v]) => v),
  e.kind === 'place' ? holdingsOfPlace(e.id).map((h) => h.stateId as string) : []);

export const cards = () => everything().filter((e) => !e.del && CARD_KINDS.includes(e.kind));

/** Хто посилається на запис: за зв’язком або через [[Назва]] у тексті. */
export function mentions(target: Entity): Entity[] {
  const wiki = [nameOf(target), ...String(target.altNames || target.nicknames || '').split(/[,;\n]/)]
    .map((s) => s.trim().toLocaleLowerCase('uk')).filter((s) => s.length > 1);
  return cards().filter((e) => e.id !== target.id && fields(e).some((s) => {
    if (s === target.id) return true;
    // Посилання з редактора: [напис](#маршрут-із-ідентифікатором).
    if (s.includes('](#') && new RegExp(`\\]\\(#[^)]*${target.id}(?![A-Za-z0-9])`).test(s)) return true;
    if (!s.includes('[[')) return false;
    return [...s.matchAll(/\[\[([^\]|#]+)/g)].some((m) => wiki.includes(m[1].trim().toLocaleLowerCase('uk')));
  }));
}

export interface Filters { q: string; kinds: Kind[]; stateId: string; dynastyId: string; periodId: string; from: string; to: string }

const statesOf = (e: Entity): string[] => [
  ...(e.kind === 'state' ? [e.id] : []), ...(e.kind === 'place' ? ownerIds(e.id) : statesIn(e)), e.stateId || '',
  ...list('rel').flatMap((r) => { const o = r.a === e.id ? get(r.b) : r.b === e.id ? get(r.a) : null; return o?.kind === 'state' ? [o.id] : []; }),
  ...(e.kind === 'people' ? list('state').filter((s) => s.peopleIds.includes(e.id)).map((s) => s.id) : []),
  ...(e.kind === 'religion' ? list('state').filter((s) => s.religions.some((r: any) => r.id === e.id)).map((s) => s.id) : []),
  ...(e.kind === 'dynasty' ? list('state').filter((s) => s.dynastyIds.includes(e.id)).map((s) => s.id) : []),
];
function inDynasty(e: Entity, d: Entity): boolean {
  return e.id === d.id || (e.sideAIds || []).includes(d.id) || (e.sideBIds || []).includes(d.id) || d.memberIds.includes(e.id) || d.founderId === e.id || (e.dynastyIds || []).includes(d.id)
    || (e.kind === 'event' && e.characterIds.some((c: string) => d.memberIds.includes(c)));
}
/** Роки, які охоплює запис (якщо їх можна визначити). */
export function yearsOf(e: Entity): [number, number] | null {
  const eras = project()?.eras || [];
  const start = parseYear(e.dateStart ?? e.fDate ?? e.born ?? e.start ?? e.founded ?? '', eras, e.sortYear || e.startYear || '');
  const end = parseYear(e.dateEnd ?? e.died ?? e.end ?? e.dissolved ?? '', eras, e.endYear || '');
  if (start === null && end === null) return null;
  return [start ?? end!, end ?? start!];
}

export function search(f: Filters): Entity[] {
  const q = f.q.trim().toLocaleLowerCase('uk');
  const eras = project()?.eras || [];
  let from = f.from.trim() === '' ? null : Number(f.from);
  let to = f.to.trim() === '' ? null : Number(f.to);
  const period = get(f.periodId);
  if (period) {
    from = parseYear(period.start, eras, period.startYear) ?? from;
    to = parseYear(period.end, eras, period.endYear) ?? to;
  }
  const dynasty = get(f.dynastyId);
  if (!q && !f.kinds.length && !f.stateId && !dynasty && !period && from === null && to === null) return [];
  const rank = (e: Entity) => {
    if (!q) return 1;
    if (alt(e).toLocaleLowerCase('uk').includes(q)) return 0;
    const dates = [e.dateStart, e.dateEnd, e.born, e.died, e.fDate, e.start, e.end].filter(Boolean).join('\n').toLocaleLowerCase('uk');
    if (dates.includes(q)) return 1;
    return fields(e).some((s) => (s.includes('](') ? plainText(s) : s).toLocaleLowerCase('uk').includes(q)) ? 2 : -1;
  };
  return cards()
    .filter((e) => {
      if (f.kinds.length && !f.kinds.includes(e.kind)) return false;
      if (f.stateId && !statesOf(e).includes(f.stateId)) return false;
      if (dynasty && !inDynasty(e, dynasty)) return false;
      if (from !== null || to !== null) {
        const y = yearsOf(e);
        const periodName = period && (e.kind === 'event' || e.kind === 'state') && periodOf(e).toLocaleLowerCase('uk') === nameOf(period).toLocaleLowerCase('uk');
        if (!periodName && (!y || (from !== null && y[1] < from) || (to !== null && y[0] > to))) return false;
      }
      return true;
    })
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || nameOf(a.e).localeCompare(nameOf(b.e), 'uk'))
    .map((x) => x.e);
}
