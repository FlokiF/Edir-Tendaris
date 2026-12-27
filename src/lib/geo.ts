// Географія: місця, їх вкладеність і належність державам у часі.
// Джерело правди про належність — записи «holding»: колишні володіння не стираються.
import { get, list, raw, allRaw, createWithId, newId, patch, trash, nameOf, canEdit } from './store';
import type { Entity } from './model';

export const PLACE_TYPES = ['Континент', 'Край', 'Провінція', 'Місто', 'Фортеця', 'Гори', 'Річка', 'Море', 'Ліс', 'Острів'];

export const holdings = () => list('holding').filter((h) => get(h.placeId) && get(h.stateId));
export const holdingsOfPlace = (placeId: string) => holdings().filter((h) => h.placeId === placeId);
export const holdingsOfState = (stateId: string) => holdings().filter((h) => h.stateId === stateId);
export const ownerIds = (placeId: string) => [...new Set(holdingsOfPlace(placeId).filter((h) => !h.ended).map((h) => h.stateId as string))];
export const placeIdsOf = (stateId: string) => [...new Set(holdingsOfState(stateId).filter((h) => !h.ended).map((h) => h.placeId as string))];

const pairId = (placeId: string, stateId: string) => `hold_${placeId}_${stateId}`.slice(0, 80);
const free = (id: string) => { const e = raw(id); return !e || !!e.del || !!e.purged; };

/** Місце тепер належить державі. Повертає запис володіння. */
export function hold(placeId: string, stateId: string): string {
  const current = holdingsOfPlace(placeId).find((h) => h.stateId === stateId && !h.ended);
  if (current) return current.id;
  // Перше володіння пари має сталий ідентифікатор (щоб пристрої не створили два), повторне — новий.
  const id = free(pairId(placeId, stateId)) ? pairId(placeId, stateId) : newId('holding');
  return createWithId('holding', id, { placeId, stateId });
}
/** Володіння закінчилося, але лишається в історії. */
export const endHolding = (id: string) => patch(id, { ended: '1' });
export const resumeHolding = (id: string) => patch(id, { ended: '', end: '' });
/** Зв'язок додали помилково: в кошик. */
export const removeHolding = (id: string) => trash(id);

/** Зв'язки «місце — держава» з версії 1.0.0 стають записами володіння. Самі місця не змінюються. */
export function adoptLegacy(): number {
  if (!canEdit()) return 0;
  const known = new Set(allRaw().filter((h) => h.kind === 'holding' && h.placeId).map((h) => `${h.placeId}|${h.stateId}`));
  let n = 0;
  for (const p of list('place')) {
    for (const s of p.stateIds as string[]) {
      if (!get(s) || known.has(`${p.id}|${s}`) || raw(pairId(p.id, s))) continue;
      createWithId('holding', pairId(p.id, s), { placeId: p.id, stateId: s });
      n++;
    }
  }
  return n;
}

/* ---------- Столиця: зв'язок держави з місцем ---------- */
// capitalId — зв'язок із записом географії; capital — текст із попередніх версій, він не стирається.
const NOT_CAPITAL = new Set(['континент', 'край', 'провінція', 'гори', 'річка', 'море', 'ліс', 'острів']);
const low = (s: unknown) => String(s || '').trim().toLocaleLowerCase('uk');
/** Місто, фортеця, власний тип чи місце без типу. Материки, моря тощо столицею не бувають. */
export const canBeCapital = (p: Entity) => p.kind === 'place' && !NOT_CAPITAL.has(low(p.type));
export const capitalOf = (s: Entity): Entity | null => { const p = get(s.capitalId); return p?.kind === 'place' ? p : null; };
export const capitalName = (s: Entity): string => { const p = capitalOf(s); return p ? nameOf(p) : String(s.capital || ''); };
export const statesWithCapital = (placeId: string) => list('state').filter((s) => s.capitalId === placeId);

/** Призначити столицю. Місто заодно стає землею держави; повертає id нового володіння, якщо воно з'явилося. */
export function setCapital(stateId: string, placeId: string): string {
  const place = get(placeId);
  if (!place || !canBeCapital(place)) return '';
  patch(stateId, { capitalId: placeId });
  return placeIdsOf(stateId).includes(placeId) ? '' : hold(placeId, stateId);
}
/** Єдине місто з такою назвою серед нічиїх і власних земель держави; інакше — нічого. */
export function matchCapital(s: Entity, text = String(s.capital || '')): Entity | null {
  const wanted = low(text);
  if (!wanted) return null;
  const hits = list('place').filter((p) => canBeCapital(p)
    && (low(p.name) === wanted || String(p.altNames || '').split(/[,;\n]/).some((a) => low(a) === wanted))
    && ownerIds(p.id).every((o) => o === s.id));
  return hits.length === 1 ? hits[0] : null;
}
/** Перехід на 1.1.1: пов'язати ті текстові столиці, для яких місто визначається однозначно. */
export function capitalMatches(): [string, string][] {
  return list('state').flatMap((s) => {
    const p = !s.capitalId && matchCapital(s);
    return p ? [[s.id, p.id] as [string, string]] : [];
  });
}

/** Від найбільшого: континент, край, … безпосередній «батько». */
export function ancestors(place: Entity): Entity[] {
  const out: Entity[] = [];
  const seen = new Set([place.id]);
  for (let p = get(place.parentId); p && !seen.has(p.id); p = get(p.parentId)) {
    seen.add(p.id);
    out.unshift(p);
  }
  return out;
}
export const childrenOf = (id: string) => list('place').filter((p) => p.parentId === id);
export function descendantIds(id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    for (const c of childrenOf(stack.pop()!)) {
      if (c.id !== id && !out.has(c.id)) { out.add(c.id); stack.push(c.id); }
    }
  }
  return out;
}
export const pathOf = (place: Entity) => ancestors(place).map(nameOf).join(' › ');

const rank = (p: Entity) => { const i = PLACE_TYPES.indexOf(p.type); return i < 0 ? PLACE_TYPES.length : i; };
export const byTypeThenName = (a: Entity, b: Entity) => rank(a) - rank(b) || nameOf(a).localeCompare(nameOf(b), 'uk');

/** Усе, що посилається на місце. */
export function placeRefs(placeId: string) {
  const has = (e: Entity) => (e.placeIds as string[] | undefined)?.includes(placeId);
  return {
    events: list('event').filter(has), conflicts: list('conflict').filter(has), characters: list('character').filter(has),
    orgs: list('org').filter(has), periods: list('period').filter(has),
  };
}
