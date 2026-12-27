// Розрахунок глобального атласу часу: доріжки держав, події, розгалуження, періоди.
// Лише читає записи; порядок і дані хронологій держав не змінюються.
import { plainText } from './richtext';
import { parseYear, type Era } from './dates';
import { nameOf, type Entity } from './model';

export type Category = 'war' | 'found' | 'fall' | 'dynasty' | 'faith' | 'discovery' | 'pact' | 'other';
export const CATEGORY_LABEL: Record<Category, string> = {
  war: 'війни та повстання', found: 'заснування й об’єднання', fall: 'розпади й катастрофи', dynasty: 'династичні',
  faith: 'релігійні', discovery: 'відкриття', pact: 'угоди', other: 'інші',
};
export function categoryOf(type: string): Category {
  const t = type.toLocaleLowerCase('uk');
  if (/розпад|катастроф|падінн|занепад|знищ|епідем|голод/.test(t)) return 'fall';
  if (/війн|битв|повстан|револ|облог|завоюв|похід|бунт/.test(t)) return 'war';
  if (/заснув|об.єдн|віднов|незалежн|створ|проголош/.test(t)) return 'found';
  if (/династ|коронац|престол|шлюб|спадк|правл/.test(t)) return 'dynasty';
  if (/реліг|церк|культ|хрещ|пророц/.test(t)) return 'faith';
  if (/відкрит|винах|наук/.test(t)) return 'discovery';
  if (/угод|мир|союз|договір|пакт/.test(t)) return 'pact';
  return 'other';
}

/** Зв'язки, після яких держава-попередник припиняє існування. */
const ENDING = new Set(['Розпад', 'Об’єднання', 'Поглинання', 'Завоювання', 'Спадкоємність']);
export const WORLD = 'world';

export interface AtlasEvent {
  id: string; year: number; end: number | null; title: string; type: string; cat: Category; date: string; desc: string; ownerId: string;
}
export interface Lane {
  key: string; stateId: string; label: string; sub: string; thread: boolean; events: AtlasEvent[];
  /** Перший відомий рік; рік припинення (якщо відомий); останній відомий рік. */
  start: number | null; endedAt: number | null; last: number | null;
}
export interface AtlasLink { id: string; from: number; to: number; year: number; type: string; ends: boolean }
export interface AtlasPeriod { id: string; name: string; a: number; b: number; open: boolean; lanes: number[] | null; row: number }
export interface Model {
  lanes: Lane[]; links: AtlasLink[]; periods: AtlasPeriod[]; periodRows: number; min: number; max: number; empty: boolean;
  undated: { id: string; title: string }[];
}

export interface Source {
  states: Entity[]; events: Entity[]; links: Entity[]; periods: Entity[]; eras: Era[];
  only?: string; hiddenStates: Set<string>; hiddenTypes: Set<string>; world: boolean; showPeriods: boolean;
}

export const dateText = (e: Entity) => [String(e.dateStart || '').trim(), String(e.dateEnd || '').trim()].filter(Boolean).join(' — ');

/** Усі держави, пов'язані з цією гілками. */
export function familyOfState(id: string, links: Entity[]): Set<string> {
  const family = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of links) if (family.has(l.from) !== family.has(l.to)) { family.add(l.from); family.add(l.to); grew = true; }
  }
  return family;
}

/** Нащадки стоять поруч із попередниками, окремі роди — за часом виникнення. */
export function orderStates(states: Entity[], links: Entity[], eras: Era[]): Entity[] {
  const byId = new Map(states.map((s) => [s.id, s]));
  const year = (s: Entity) => parseYear(s.fDate, eras) ?? Infinity;
  const sorted = [...states].sort((a, b) => year(a) - year(b) || a.c - b.c);
  const live = links.filter((l) => byId.has(l.from) && byId.has(l.to) && l.from !== l.to);
  const hasParent = new Set(live.map((l) => l.to));
  const out: Entity[] = [];
  const seen = new Set<string>();
  const visit = (s: Entity) => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    out.push(s);
    live.filter((l) => l.from === s.id).map((l) => byId.get(l.to)!).sort((a, b) => year(a) - year(b) || a.c - b.c).forEach(visit);
  };
  sorted.filter((s) => !hasParent.has(s.id)).forEach(visit);
  sorted.forEach(visit); // кола без кореня
  return out;
}

export function buildModel(src: Source): Model {
  const { eras } = src;
  const stateById = new Map(src.states.map((s) => [s.id, s]));
  const links = src.links.filter((l) => stateById.has(l.from) && stateById.has(l.to));
  const family = src.only ? familyOfState(src.only, links) : null;
  const states = orderStates(src.states, links, eras).filter((s) => (family ? family.has(s.id) : !src.hiddenStates.has(s.id)));
  const eventYear = (e: Entity) => parseYear(e.dateStart, eras, e.sortYear);
  const linkYear = (l: Entity) => parseYear(l.date, eras) ?? parseYear(stateById.get(l.to)!.fDate, eras);
  const toAtlas = (e: Entity, year: number): AtlasEvent => {
    const end = parseYear(e.dateEnd, eras);
    return {
      id: e.id, year, end: end !== null && end > year ? end : null, title: nameOf(e), type: String(e.type || '').trim(), cat: categoryOf(e.type || ''),
      date: dateText(e), desc: plainText(String(e.desc || '')).trim(), ownerId: stateById.has(e.stateId) ? e.stateId : '',
    };
  };
  const visibleType = (e: Entity) => !src.hiddenTypes.has(String(e.type || '').trim());
  const undated = new Map<string, string>();
  const dated = (list: Entity[]) => list.filter(visibleType).flatMap((e) => {
    const y = eventYear(e);
    if (y === null) { undated.set(e.id, nameOf(e)); return []; }
    return [toAtlas(e, y)];
  }).sort((a, b) => a.year - b.year);
  const bounds = (ys: (number | null)[]) => {
    const n = ys.filter((v): v is number => v !== null);
    return n.length ? { start: Math.min(...n), last: Math.max(...n) } : { start: null, last: null };
  };

  const lanes: Lane[] = [];
  for (const s of states) {
    const own = src.events.filter((e) => e.stateId === s.id || (e.stateIds as string[]).includes(s.id));
    const ending = links.filter((l) => l.from === s.id && ENDING.has(l.type)).map(linkYear).filter((v): v is number => v !== null);
    const endedAt = ending.length ? Math.min(...ending) : null;
    const threads = ['', ...new Set(own.map((e) => String(e.line || '').trim()).filter(Boolean))];
    for (const t of threads) {
      const events = dated(own.filter((e) => String(e.line || '').trim() === t));
      const years = events.flatMap((e) => [e.year, e.end]);
      if (!t) years.push(parseYear(s.fDate, eras), ...links.filter((l) => l.from === s.id || l.to === s.id).map(linkYear));
      lanes.push({ key: `${s.id}|${t}`, stateId: s.id, label: t || nameOf(s), sub: t ? nameOf(s) : '', thread: !!t, events, endedAt: t ? null : endedAt, ...bounds(years) });
    }
  }
  if (!src.only && src.world) {
    const loose = dated(src.events.filter((e) => !stateById.has(e.stateId) && !(e.stateIds as string[]).some((i) => stateById.has(i))));
    if (loose.length) lanes.push({ key: WORLD, stateId: '', label: 'Світові події', sub: '', thread: false, events: loose, endedAt: null, ...bounds(loose.flatMap((e) => [e.year, e.end])) });
  }

  const main = new Map(lanes.map((l, i) => [l.thread ? l.key : l.stateId, i]));
  const atlasLinks: AtlasLink[] = links.flatMap((l) => {
    const from = main.get(l.from), to = main.get(l.to), year = linkYear(l);
    return from === undefined || to === undefined || year === null ? [] : [{ id: l.id, from, to, year, type: l.type, ends: ENDING.has(l.type) }];
  });

  const periods: AtlasPeriod[] = (src.showPeriods ? src.periods : []).flatMap((p) => {
    const a = parseYear(p.start, eras, p.startYear), b = parseYear(p.end, eras, p.endYear);
    if (a === null) return [];
    const ids = p.stateIds as string[];
    const rows = ids.length ? lanes.map((l, i) => (ids.includes(l.stateId) ? i : -1)).filter((i) => i >= 0) : null;
    if (rows && !rows.length) return [];
    return [{ id: p.id, name: nameOf(p), a, b: b === null || b < a ? a : b, open: b === null, lanes: rows, row: 0 }];
  }).sort((x, y) => x.a - y.a || y.b - x.b);

  const years = [...lanes.flatMap((l) => [l.start, l.last]), ...periods.flatMap((p) => [p.a, p.b])].filter((v): v is number => v !== null);
  const min = years.length ? Math.min(...years) : 0;
  const max = years.length ? Math.max(...years) : 1;
  // Періоди, що перетинаються в часі, отримують окремі рядки підписів.
  const ends: number[] = [];
  for (const p of periods) {
    if (p.open) p.b = max;
    let row = ends.findIndex((e) => e <= p.a);
    if (row < 0) row = ends.length;
    ends[row] = p.b;
    p.row = row;
  }
  return { lanes, links: atlasLinks, periods, periodRows: ends.length, min, max: Math.max(max, min + 1), empty: !years.length, undated: [...undated].map(([id, title]) => ({ id, title })) };
}

export interface Placed {
  events: AtlasEvent[];
  /** Позиція вздовж осі часу в пікселях від початку шкали. */
  t: number;
  /** Зсув поперек доріжки, щоб близькі точки не накладалися. */
  off: number;
  /** Бік підпису: -1 перед лінією, 1 після; 0 — підпис не вміщується (є у підказці). */
  side: -1 | 0 | 1;
  /** Позиція центру підпису вздовж осі та його відступ, щоб не лягти на сусідні вузли. */
  labelAt: number;
  lift: number;
}

const NODE_GAP = 17, STEP = 16;
export const shorten = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…` : s);

/** Розміщення подій однієї доріжки за поточного масштабу. */
export function placeLane(events: AtlasEvent[], k: number, min: number, opts: { vertical: boolean; labelChars: number; selected?: string; length?: number }): Placed[] {
  const out: Placed[] = [];
  const last = [-Infinity, -Infinity, -Infinity];
  const offsets = [0, -STEP, STEP];
  for (const e of events) {
    const t = (e.year - min) * k;
    const level = last.findIndex((x) => t - x >= NODE_GAP);
    if (level < 0) {
      // Надто щільно: збираємо в один вузол із лічильником.
      const prev = out[out.length - 1];
      prev.events = [...prev.events, e];
      continue;
    }
    last[level] = t;
    out.push({ events: [e], t, off: offsets[level], side: 0, labelAt: t, lift: 0 });
  }
  const ends: Record<number, number> = { [-1]: -Infinity, 1: -Infinity };
  const ordered = [...out].sort((a, b) => Number(b.events.some((e) => e.id === opts.selected)) - Number(a.events.some((e) => e.id === opts.selected)) || a.t - b.t);
  const taken: { side: number; a: number; b: number }[] = [];
  for (const p of ordered) {
    if (p.events.length > 1) continue;
    const size = opts.vertical ? 17 : shorten(p.events[0].title, opts.labelChars).length * 7.3 + 8;
    // Біля країв шкали підпис зсувається всередину, щоб не обрізатися.
    const rightEdge = (opts.length ?? Infinity) + 76;
    const centre = opts.vertical ? p.t : Math.max(size / 2 - 26, Math.min(p.t, rightEdge - size / 2));
    const a = centre - size / 2, b = centre + size / 2;
    const sides: (-1 | 1)[] = opts.vertical ? [1] : p.off > 0 ? [1, -1] : [-1, 1];
    for (const side of sides) {
      if (a >= ends[side] || !taken.some((x) => x.side === side && x.a < b && a < x.b)) {
        p.side = side;
        p.labelAt = centre;
        p.lift = opts.vertical ? 0 : Math.max(0, ...out.filter((o) => o.t > a - 9 && o.t < b + 9).map((o) => o.off * side));
        taken.push({ side, a, b });
        ends[side] = Math.max(ends[side], b);
        break;
      }
    }
  }
  return out;
}
