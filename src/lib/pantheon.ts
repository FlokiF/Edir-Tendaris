// Ієрархії пантеону: форми, дії з місцями та розкладка. Малює їх src/views/Pantheon.tsx.
// Місце (seat) посилається на божество, тож жодна дія тут не може зачепити ні бога, ні його біографію.
import { create, createWithId, get, list, nameOf, newId, patch, patchMany, purge, restore, trash } from './store';
import type { Entity } from './model';
import { kinList } from './kin';

export type Form = 'polygon' | 'pyramid' | 'tree' | 'circles' | 'orbits' | 'council';
export interface FormDef { id: Form; name: string; icon: string; about: string; levels: [name: string, count: number][]; /** Як звати ще один рівень. */ next: string; bg: string }
export const FORMS: FormDef[] = [
  { id: 'polygon', name: 'Багатогранник', icon: 'polygon', about: 'Головні боги у вершинах, другорядні обабіч.', levels: [['Головні боги', 5], ['Другорядні боги', 4]], next: 'Гілка', bg: 'космос і туманності' },
  { id: 'pyramid', name: 'Піраміда', icon: 'pyramid', about: 'Східці влади: що нижче, то ширше.', levels: [['Вершина', 1], ['Другий рівень', 2], ['Третій рівень', 3]], next: 'Рівень', bg: 'пустеля й пісковик' },
  { id: 'tree', name: 'Дерево пантеону', icon: 'tree', about: 'Творці вгорі, нижче — нові покоління.', levels: [['Перше покоління', 1], ['Друге покоління', 2], ['Третє покоління', 3]], next: 'Покоління', bg: 'стародавнє дерево' },
  { id: 'circles', name: 'Концентричні кола', icon: 'circles', about: 'Чим ближче до центру, тим більший вплив.', levels: [['Осердя', 1], ['Перше коло', 4], ['Друге коло', 6]], next: 'Коло', bg: 'містичні кола' },
  { id: 'orbits', name: 'Небесні орбіти', icon: 'orbits', about: 'Боги як світила довкола центру.', levels: [['Центр', 1], ['Перша орбіта', 3], ['Друга орбіта', 5]], next: 'Орбіта', bg: 'зоряна карта' },
  { id: 'council', name: 'Рада богів', icon: 'council', about: 'Головуючий, старші та молодші довкола зали.', levels: [['Головуючий', 1], ['Старші боги', 4], ['Молодші боги', 6]], next: 'Ряд', bg: 'велична зала' },
];
export const formOf = (id: string): FormDef => FORMS.find((f) => f.id === id) || FORMS[1];
export interface Level { id: string; name: string }

export const pantheons = () => [...list('pantheon')].sort((a, b) => a.order - b.order || a.c - b.c);
export const seatsOf = (pantheonId: string) => list('seat').filter((s) => s.pantheonId === pantheonId).sort((a, b) => a.order - b.order || a.c - b.c);
/** Місця за рівнями. Місце, чий рівень хтось прибрав водночас на іншому комп’ютері, не губиться: воно на останньому. */
export function byLevel(p: Entity): Entity[][] {
  const levels = p.levels as Level[], seats = seatsOf(p.id);
  return levels.map((l, i) => seats.filter((s) => s.levelId === l.id || (i === levels.length - 1 && !levels.some((x) => x.id === s.levelId))));
}
/** Боги, яких у цій ієрархії ще немає. */
export const unseated = (pantheonId: string) => { const here = new Set(seatsOf(pantheonId).map((s) => s.godId)); return list('god').filter((g) => !here.has(g.id)); };
export const seatsOfGod = (godId: string) => list('seat').filter((s) => s.godId === godId && get(s.pantheonId));

export const BOND_TYPES: { name: string; tone: string; line: string; arrow: boolean }[] = [
  { name: 'Підпорядкування', tone: 'gold', line: 'solid', arrow: true }, { name: 'Союз', tone: 'ally', line: 'double', arrow: false }, { name: 'Суперництво', tone: 'war', line: 'dash', arrow: false },
  { name: 'Спорідненість', tone: 'kin', line: 'solid', arrow: false }, { name: 'Створення', tone: 'light', line: 'dots', arrow: true }, { name: 'Інший зв’язок', tone: 'plain', line: 'dash', arrow: false },
];
export const bondType = (name: string) => BOND_TYPES.find((t) => t.name === name) || BOND_TYPES[5];
export const bondsOf = (pantheonId: string) => { const here = new Set(seatsOf(pantheonId).map((s) => s.id)); return list('bond').filter((b) => b.pantheonId === pantheonId && here.has(b.a) && here.has(b.b) && b.a !== b.b); };

/** Символи для богів без портрета: з того самого набору іконок. words — за чим ще їх знаходить пошук. */
export interface SymbolDef { icon: string; name: string; group: string; words: string; /** Додано в 1.7.1. */ fresh?: true }
const g = (group: string, ...items: [icon: string, name: string, words?: string, fresh?: 'new'][]): SymbolDef[] => items.map(([icon, name, words = '', fresh]) => ({ icon, name, group, words, ...(fresh ? { fresh: true as const } : {}) }));
export const SYMBOLS: SymbolDef[] = [
  ...g('Небо', ['sun', 'Сонце', 'світло день'], ['moon', 'Місяць', 'ніч'], ['event', 'Зоря', 'зірка небо'], ['space', 'Простір', 'космос галактика всесвіт порожнеча', 'new']),
  ...g('Стихії', ['myth', 'Вогонь', 'полум’я жар'], ['waves', 'Вода', 'море хвилі океан'], ['motion', 'Вітер', 'повітря буря'], ['snow', 'Сніжинка (лід)', 'холод мороз зима сніг'], ['bolt', 'Блискавка', 'грім гроза'], ['energy', 'Енергія', 'сила атом магія', 'new'], ['magma', 'Магма', 'лава вулкан', 'new'], ['sand', 'Пісок', 'пустеля дюна', 'new']),
  ...g('Природа', ['mountain', 'Гора', 'камінь земля скеля'], ['leaf', 'Листок', 'рослини весна'], ['tree', 'Дерево', 'ліс'], ['wheat', 'Урожай', 'зерно хліб землеробство'], ['mushroom', 'Гриби', 'спори грибниця', 'new'], ['creature', 'Звірі', 'лапа тварини полювання'], ['web', 'Павутина', 'павук пастка', 'new']),
  ...g('Тіло', ['flesh', 'Плоть', 'м’ясо тіло', 'new'], ['bone', 'Кістки', 'скелет', 'new'], ['blood', 'Кров', 'крапля жертва', 'new'], ['heart', 'Любов', 'серце'], ['eye', 'Знання', 'око мудрість бачення'], ['hostile', 'Смерть', 'череп']),
  ...g('Речовини', ['artifact', 'Кристал', 'самоцвіт коштовність'], ['metal', 'Метал', 'ковадло залізо', 'new'], ['sugar', 'Цукор', 'солодощі цукерка', 'new']),
  ...g('Влада й життя', ['dynasty', 'Влада', 'корона'], ['conflict', 'Війна', 'мечі битва'], ['people', 'Захист', 'щит'], ['scale', 'Правосуддя', 'терези закон'], ['hammer', 'Ремесло', 'молот'], ['atlas', 'Час', 'годинник доля']),
];
const plain = (t: string) => t.toLocaleLowerCase('uk').replace(/['ʼ`’]/g, '');
/** Пошук за назвою, групою чи близьким словом; збіги в назві — першими. */
export function findSymbols(q: string): SymbolDef[] {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const hits = SYMBOLS.filter((s) => words.every((w) => plain(`${s.name} ${s.group} ${s.words}`).includes(w)));
  return words.length ? [...hits].sort((a, b) => Number(plain(b.name).includes(words[0])) - Number(plain(a.name).includes(words[0]))) : hits;
}
export const symbolOf = (seat?: Entity | null): SymbolDef | undefined => { const k = seat?.symbol || seat?.sign; return k ? SYMBOLS.find((s) => s.icon === k) : undefined; };
/** Версія 1.7.0 не знає нових іконок і впала б на них, тож вони лежать в окремому полі: там бог просто матиме ініціали. */
export const symbolFields = (icon: string) => (SYMBOLS.find((s) => s.icon === icon)?.fresh ? { symbol: '', sign: icon } : { symbol: icon, sign: '' });

/* ---------- Створення й рівні ---------- */
/** Нова ієрархія. gods — кого одразу розставити, у цьому порядку, починаючи з найвищого рівня. */
export function createPantheon(name: string, form: Form, levels: [name: string, count: number][], gods: string[] = []): string {
  const ls = levels.map(([n]) => ({ id: newId('level'), name: n }));
  const id = create('pantheon', { name, form, levels: ls, order: (pantheons().at(-1)?.order || 0) + 1 });
  if (!id) return '';
  const queue = [...gods];
  levels.forEach(([, count], i) => { for (let k = 0; k < count; k++) quiet({ pantheonId: id, levelId: ls[i].id, order: (k + 1) * 1000, godId: queue.shift() || '' }); });
  // Кому не вистачило місць, стають на останній рівень: ніхто не загубиться мовчки.
  queue.forEach((g, k) => quiet({ pantheonId: id, levelId: ls.at(-1)!.id, order: (levels.at(-1)![1] + k + 1) * 1000, godId: g }));
  return id;
}
const quiet = (data: Record<string, unknown>) => createWithId('seat', newId('seat'), data);
/** Той самий пантеон іншою копією: щоб спробувати іншу форму, не втративши розставленого. */
export function copyPantheon(p: Entity, name: string, form = p.form): string {
  const id = create('pantheon', { name, form, levels: p.levels, bg: p.bg, bgImageId: p.bgImageId, dim: p.dim, opacity: p.opacity, kinLines: p.kinLines, notes: p.notes, order: (pantheons().at(-1)?.order || 0) + 1 });
  if (!id) return '';
  const map = new Map(seatsOf(p.id).map((s) => [s.id, quiet({ pantheonId: id, levelId: s.levelId, order: s.order, godId: s.godId, side: s.side, title: s.title, symbol: s.symbol, sign: s.sign, zoom: s.zoom, px: s.px, py: s.py })]));
  for (const b of bondsOf(p.id)) createWithId('bond', newId('bond'), { pantheonId: id, a: map.get(b.a), b: map.get(b.b), type: b.type, label: b.label });
  return id;
}
/** Покоління за родоводом: [[творці], [діти], …]. Боги без родинних записів — у найвищому ряду. */
export function generations(ids = list('god').map((g) => g.id)): string[][] {
  const here = new Set(ids), up = kinList().filter((k) => k.type === 'parent' && here.has(k.a) && here.has(k.b)), depth = new Map<string, number>();
  const of = (id: string, path: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (path.has(id)) return 0;
    const next = new Set(path).add(id), d = Math.max(-1, ...up.filter((k) => k.b === id).map((k) => of(k.a, next))) + 1;
    depth.set(id, d);
    return d;
  };
  ids.forEach((id) => of(id, new Set()));
  // Подружжя стоїть поруч: той, хто прийшов без батьків, — на рівні партнера.
  for (const k of kinList()) if (k.type === 'partner' && here.has(k.a) && here.has(k.b)) {
    const root = (id: string) => !up.some((x) => x.b === id), a = depth.get(k.a)!, b = depth.get(k.b)!;
    if (a !== b) { const low = a < b ? k.a : k.b; if (root(low) && !up.some((x) => x.a === low && depth.get(x.b)! <= Math.max(a, b))) depth.set(low, Math.max(a, b)); }
  }
  const out: string[][] = [];
  for (const id of ids) (out[depth.get(id)!] ||= []).push(id);
  return out.filter(Boolean);
}

export function addLevel(p: Entity, name = ''): string {
  const id = newId('level');
  patch(p.id, { levels: [...p.levels, { id, name: name || `${formOf(p.form).next} ${p.levels.length + 1}` }] });
  quiet({ pantheonId: p.id, levelId: id, order: 1000 });
  return id;
}
export const renameLevel = (p: Entity, id: string, name: string) => patch(p.id, { levels: p.levels.map((l: Level) => (l.id === id ? { ...l, name } : l)) });
export function moveLevel(p: Entity, id: string, dir: -1 | 1) {
  const ls = [...p.levels], i = ls.findIndex((l: Level) => l.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= ls.length) return;
  [ls[i], ls[j]] = [ls[j], ls[i]];
  patch(p.id, { levels: ls });
}
/** Прибрати рівень: боги з нього переходять на сусідній, вільні місця зникають. */
export function removeLevel(p: Entity, id: string): (() => void) | null {
  const levels = p.levels as Level[], i = levels.findIndex((l) => l.id === id);
  if (i < 0 || levels.length < 2) return null;
  const target = levels[i ? i - 1 : 1].id, seats = byLevel(p)[i], end = Math.max(0, ...seatsOf(p.id).filter((s) => s.levelId === target).map((s) => s.order));
  const moved = seats.filter((s) => get(s.godId)), empty = seats.filter((s) => !get(s.godId));
  patchMany([...moved.map((s, k): [string, Record<string, unknown>] => [s.id, { levelId: target, order: end + (k + 1) * 1000 }]), [p.id, { levels: levels.filter((l) => l.id !== id) }]]);
  empty.forEach((s) => patch(s.id, { del: Date.now() }));
  return () => { patchMany([[p.id, { levels }], ...moved.map((s): [string, Record<string, unknown>] => [s.id, { levelId: s.levelId, order: s.order }])]); empty.forEach((s) => restore(s.id)); };
}

/* ---------- Місця ---------- */
export function addSeat(p: Entity, levelId: string, godId = '', after?: Entity | null): string {
  const row = seatsOf(p.id).filter((s) => s.levelId === levelId);
  return quiet({ pantheonId: p.id, levelId, order: orderAfter(row, after === undefined ? row.at(-1) || null : after), godId });
}
/** Порядковий номер одразу після цього місця (null — на самий початок ряду). */
function orderAfter(row: Entity[], after: Entity | null): number {
  if (!row.length) return 1000;
  const i = after ? row.findIndex((s) => s.id === after.id) : -1, left = row[i], right = row[i + 1];
  if (!right) return left.order + 1000;
  if (!left) return right.order - 1000;
  if (right.order - left.order > 0.01) return (left.order + right.order) / 2;
  patchMany(row.map((s, k) => [s.id, { order: (k + 1) * 1000 }]));
  return (i + 1) * 1000 + 500;
}
export function removeSeat(id: string): () => void { patch(id, { del: Date.now() }); return () => restore(id); }
/** Скільки місць має бути на рівні. Зайві вільні зникають першими; зайняті — лише якщо вільних не лишилося. */
export function setCount(p: Entity, levelId: string, n: number): () => void {
  const row = seatsOf(p.id).filter((s) => s.levelId === levelId);
  if (n > row.length) { const made = Array.from({ length: n - row.length }, () => addSeat(p, levelId)); return () => made.forEach(purge); }
  const out = [...row].reverse().sort((a, b) => Number(!!get(a.godId)) - Number(!!get(b.godId))).slice(0, row.length - Math.max(0, n));
  const back = out.map((s) => removeSeat(s.id));
  return () => back.forEach((f) => f());
}
const FACE = ['godId', 'symbol', 'sign', 'zoom', 'px', 'py'] as const;
const faceOf = (s: Entity) => Object.fromEntries(FACE.map((k) => [k, s[k]]));
const EMPTY = { godId: '', symbol: '', sign: '', zoom: 100, px: 50, py: 50 };
/** Перенести бога з місця на місце: зайняті міняються, вільне приймає. Підпис місця лишається на місці. */
export function swap(a: string, b: string): (() => void) | null {
  const x = get(a), y = get(b);
  if (!x || !y || a === b) return null;
  patchMany([[a, faceOf(y)], [b, faceOf(x)]]);
  return () => patchMany([[a, faceOf(x)], [b, faceOf(y)]]);
}
/** Посадити бога. Якщо він уже є в цій ієрархії, то переходить, а не двоїться. */
export function seatGod(seatId: string, godId: string): (() => void) | null {
  const s = get(seatId);
  if (!s || s.godId === godId) return null;
  const was = godId ? seatsOf(s.pantheonId).find((x) => x.godId === godId) : null;
  if (was) return swap(was.id, seatId);
  const old = faceOf(s);
  patch(seatId, { ...EMPTY, godId });
  return () => patch(seatId, old);
}
/** Перенести саме місце разом із богом: поруч з іншим, на його рівень. */
export function moveSeat(id: string, levelId: string, after: Entity | null): (() => void) | null {
  const s = get(id);
  if (!s || after?.id === id) return null;
  const row = seatsOf(s.pantheonId).filter((x) => x.levelId === levelId && x.id !== id);
  patch(id, { levelId, order: orderAfter(row, after) });
  return () => patch(id, { levelId: s.levelId, order: s.order });
}
export function stepSeat(id: string, dir: -1 | 1) {
  const s = get(id);
  if (!s) return;
  const row = seatsOf(s.pantheonId).filter((x) => x.levelId === s.levelId), i = row.findIndex((x) => x.id === id), other = row[i + dir];
  if (other) moveSeat(id, s.levelId, dir > 0 ? other : row[i - 2] || null);
}
export const addBond = (p: Entity, a: string, b: string, type: string, label = '') => (a !== b && get(a) && get(b) && !bondsOf(p.id).some((x) => x.type === type && ((x.a === a && x.b === b) || (x.a === b && x.b === a))) ? createWithId('bond', newId('bond'), { pantheonId: p.id, a, b, type, label }) : '');
export const removePantheon = (id: string) => trash(id);

/* ---------- Розкладка ---------- */
export interface Spot { id: string; level: number; /** Середина картки по горизонталі та верх портрета. */ x: number; y: number; /** Ширина й висота портрета. */ w: number; ph: number }
export interface Layout {
  w: number; h: number; cx: number; cy: number; spots: Spot[];
  /** Східці піраміди, кола й орбіти, грані багатогранника. */
  steps: { x: number; y: number; w: number; h: number; name: string }[]; rings: { rx: number; ry: number; name: string }[]; poly: [number, number][];
  labels: { x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end' }[];
}
/** Місце під портретом: ім’я у два рядки й титул. */
export const PLATE = 66;
const WIDTHS = [196, 160, 136, 120];
export const ROUND: Form[] = ['circles', 'orbits'];
const size = (form: Form, level: number) => { const w = WIDTHS[Math.min(level, 3)] * (form === 'pyramid' ? 0.94 : 1); return { w: Math.round(w), ph: Math.round(ROUND.includes(form) ? w : w * 1.14) }; };

/** rows — місця за рівнями; parents — хто чий батько серед місць (лише для дерева). */
export function layout(form: Form, rows: string[][], names: string[], parents: [parent: string, child: string][] = [], sides: Record<string, string> = {}): Layout {
  const spots: Spot[] = [], out: Layout = { w: 0, h: 0, cx: 0, cy: 0, spots, steps: [], rings: [], poly: [], labels: [] };
  const put = (id: string, level: number, cx: number, cy: number) => { const s = size(form, level); spots.push({ id, level, x: cx, y: cy - (s.ph + PLATE) / 2, ...s }); };
  const tall = (l: number) => size(form, l).ph + PLATE;
  /** Найменший радіус від start, на якому картки ряду не торкаються ні одна одної, ні вже поставлених. */
  const ring = (row: string[], l: number, start: number, at: (i: number, r: number) => [number, number], air = 26) => {
    const { w } = size(form, l), h = tall(l), put = spots.map((s) => [s.x, s.y + (s.ph + PLATE) / 2, s.w, s.ph + PLATE]);
    let r = start;
    for (let guard = 0; guard < 400; guard++, r = Math.max(r * 1.03, r + 6)) {
      const now = row.map((_, i) => at(i, r));
      const free = now.every(([x, y], i) => put.every(([a, b, pw, ph]) => Math.abs(a - x) >= (pw + w) / 2 + air || Math.abs(b - y) >= (ph + h) / 2 + air) && now.every(([a, b], j) => j <= i || Math.abs(a - x) >= w + air || Math.abs(b - y) >= h + air * 0.6));
      if (free) break;
    }
    return r;
  };

  if (form === 'pyramid' || form === 'tree') {
    let y = 0, wide = 0;
    const at = new Map<string, number>();
    rows.forEach((row, l) => {
      const s = size(form, l), gap = form === 'tree' ? 38 : 26, per = form === 'tree' ? 14 : 12, lines: string[][] = [];
      const cut = Math.ceil(row.length / Math.max(1, Math.ceil(row.length / per)));
      for (let i = 0; i < row.length; i += cut || 1) lines.push(row.slice(i, i + cut));
      const top = y, rowWidth = Math.max(...lines.map((x) => x.length * (s.w + gap) - gap), s.w * 0.8, 0);
      wide = form === 'pyramid' ? Math.max(rowWidth + 90, wide + (l ? 130 : 0)) : Math.max(wide, rowWidth);
      y += form === 'pyramid' ? 34 : 0;
      for (const line of lines.length ? lines : [[]]) {
        const even = line.map((_, i) => (i - (line.length - 1) / 2) * (s.w + gap));
        // У дереві діти тяжіють до батьків; порядок, який вибрала людина, не змінюється.
        let xs = line.map((id, i) => { const up = form === 'tree' ? parents.filter(([, c]) => c === id).map(([p]) => at.get(p)).filter((v): v is number => v !== undefined) : []; return up.length ? up.reduce((a, b) => a + b, 0) / up.length : even[i]; });
        if (form === 'tree' && line.length > 1) {
          const wish = [...xs];
          for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + s.w + gap);
          const shift = wish.reduce((n, v, i) => n + v - xs[i], 0) / xs.length;
          xs = xs.map((v) => v + shift);
        }
        line.forEach((id, i) => { at.set(id, xs[i]); put(id, l, xs[i], y + tall(l) / 2); });
        y += (line.length ? tall(l) : 60) + 18;
      }
      if (form === 'pyramid') { out.steps.push({ x: -wide / 2, y: top, w: wide, h: y - top, name: names[l] }); y += 6; }
      else { out.labels.push({ x: 0, y: top + tall(l) / 2, text: names[l], anchor: 'start' }); y += 74; }
    });
  } else if (form === 'council') {
    const [chair = [], ...rest] = rows;
    chair.forEach((id, i) => put(id, 0, (i - (chair.length - 1) / 2) * (size(form, 0).w + 34), 0));
    out.labels.push({ x: 0, y: -tall(0) / 2 - 16, text: names[0], anchor: 'middle' });
    // Підкова відкрита вгору, до головуючого.
    const from = -0.2, to = Math.PI + 0.2;
    let r = 0;
    const cy = tall(0) / 2 + 70;
    rest.forEach((row, k) => {
      const l = k + 1, n = row.length, spread = (to - from);
      const at = (i: number, q: number): [number, number] => { const t = n === 1 ? Math.PI / 2 : to - (spread * i) / (n - 1); return [Math.cos(t) * q * 1.3, cy + Math.sin(t) * q]; };
      r = ring(row, l, r ? r + tall(l) * 0.8 : 300, at);
      out.rings.push({ rx: r * 1.3, ry: r, name: '' });
      row.forEach((id, i) => put(id, l, ...at(i, r)));
      // Підпис у проміжку між сусідніми картками ряду, внизу; за непарної кількості — під середньою.
      out.labels.push({ x: 0, y: cy + r + (n % 2 ? tall(l) / 2 + 20 : 6), text: names[l], anchor: 'middle' });
    });
    out.cx = 0; out.cy = cy;
  } else {
    // Центр і кола довкола нього; у багатогранника коло одне, решта рівнів стоїть колонами обабіч.
    const orbits = form === 'orbits', kx = orbits ? 1.32 : 1, ky = orbits ? 0.86 : 1;
    let r = 0;
    const first = rows[0] || [];
    const top = (i: number, q: number): [number, number] => { const t = -Math.PI / 2 + (i * 2 * Math.PI) / first.length; return [Math.cos(t) * q, Math.sin(t) * q]; };
    const r0 = first.length < 2 ? 0 : ring(first, 0, form === 'polygon' ? 250 : 120, top);
    first.forEach((id, i) => put(id, 0, ...top(i, r0)));
    if (form === 'polygon') {
      const n = Math.max(first.length, 3), R = Math.max(r0, 170);
      out.poly = Array.from({ length: n }, (_, i) => { const t = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [Math.cos(t) * R, Math.sin(t) * R]; });
      let edge = R + size(form, 0).w / 2 + 60;
      rows.slice(1).forEach((row, k) => {
        const l = k + 1, s = size(form, l), fit = Math.max(2, Math.floor((2 * R + tall(0)) / (tall(l) + 24)));
        const free = row.filter((id) => !sides[id]), left = row.filter((id) => sides[id] === 'left'), right = row.filter((id) => sides[id] === 'right');
        // Без указаного боку — на той, де менше.
        for (const id of free) (left.length <= right.length ? left : right).push(id);
        const cols = Math.max(Math.ceil(left.length / fit), Math.ceil(right.length / fit), 1);
        ([[left, -1], [right, 1]] as [string[], number][]).forEach(([side, dir]) => {
          const ordered = row.filter((id) => side.includes(id));
          for (let c = 0; c * fit < ordered.length; c++) {
            const col = ordered.slice(c * fit, (c + 1) * fit), x = dir * (edge + s.w / 2 + c * (s.w + 30));
            col.forEach((id, i) => put(id, l, x, (i - (col.length - 1) / 2) * (tall(l) + 24)));
            if (!c) out.labels.push({ x, y: -((col.length - 1) / 2) * (tall(l) + 24) - tall(l) / 2 - 16, text: names[l], anchor: 'middle' });
          }
        });
        edge += cols * (s.w + 30) + 44;
      });
    } else {
      r = first.length < 2 ? 0 : r0;
      if (r) out.rings.push({ rx: r * kx, ry: r * ky, name: '' });
      rows.slice(1).forEach((row, k) => {
        const l = k + 1;
        const turn = -Math.PI / 2 + (row.length ? Math.PI / row.length : 0) + (orbits ? l * 0.35 : 0);
        const at = (i: number, q: number): [number, number] => { const t = turn + (i * 2 * Math.PI) / row.length; return [Math.cos(t) * q * kx, Math.sin(t) * q * ky]; };
        // Навіть порожнє коло лишає місце для підпису й сусідів.
        r = ring(row, l, r + tall(l) * 0.86, at);
        out.rings.push({ rx: r * kx, ry: r * ky, name: names[l] });
        row.forEach((id, i) => put(id, l, ...at(i, r)));
      });
      if (names[0]) out.labels.push({ x: 0, y: -(r0 + tall(0) / 2 + 14), text: names[0], anchor: 'middle' });
    }
  }

  // Усе — у додатних координатах, із полями довкола.
  const pad = 110, xs = [...spots.flatMap((s) => [s.x - s.w / 2, s.x + s.w / 2]), ...out.steps.flatMap((s) => [s.x, s.x + s.w]), ...out.rings.flatMap((g) => (form === 'council' ? [] : [-g.rx, g.rx])), ...out.poly.map(([x]) => x), -200, 200];
  const ys = [...spots.flatMap((s) => [s.y, s.y + s.ph + PLATE]), ...out.steps.flatMap((s) => [s.y, s.y + s.h]), ...out.rings.flatMap((g) => (form === 'council' ? [] : [-g.ry, g.ry])), ...out.poly.map(([, y]) => y), ...out.labels.map((l) => l.y), 0];
  const left = form === 'tree' ? 190 : pad, dx = left - Math.min(...xs), dy = pad - Math.min(...ys), minX = Math.min(...xs);
  spots.forEach((s) => { s.x += dx; s.y += dy; });
  out.steps.forEach((s) => { s.x += dx; s.y += dy; });
  out.poly = out.poly.map(([x, y]) => [x + dx, y + dy]);
  // Назви поколінь стоять скраю, на полі.
  out.labels.forEach((l) => { l.x = form === 'tree' ? 24 : l.x + dx; l.y += dy; });
  out.cx += dx; out.cy += dy;
  out.w = Math.max(...xs) - minX + left + pad; out.h = Math.max(...ys) - Math.min(...ys) + pad * 2;
  return out;
}

/** Куди впаде те, що тягнуть: на картку — поміняти; повз неї — стати поруч із найближчою. */
export function dropAt(l: Layout, x: number, y: number, self = ''): { on: string } | { near: string; after: boolean } | null {
  const others = l.spots.filter((s) => s.id !== self);
  const hit = others.find((s) => Math.abs(x - s.x) < s.w / 2 + 4 && y > s.y - 4 && y < s.y + s.ph + PLATE + 4);
  if (hit) return { on: hit.id };
  let best: Spot | null = null, min = Infinity;
  for (const s of others) { const d = Math.hypot(x - s.x, y - (s.y + (s.ph + PLATE) / 2)); if (d < min) { min = d; best = s; } }
  if (!best) return null;
  // «Після» — далі за порядком: у рядах це праворуч, на колі — за годинниковою стрілкою, у колоні — нижче.
  const by = best.y + (best.ph + PLATE) / 2;
  if (l.rings.length && !(best.level === 0 && l.rings.length && Math.hypot(best.x - l.cx, by - l.cy) < 40)) return { near: best.id, after: (best.x - l.cx) * (y - l.cy) - (by - l.cy) * (x - l.cx) > 0 };
  if (l.poly.length && best.level > 0) return { near: best.id, after: y > by };
  if (l.poly.length) return { near: best.id, after: (best.x - l.cx) * (y - l.cy) - (by - l.cy) * (x - l.cx) > 0 };
  return { near: best.id, after: x > best.x };
}
export const seatLabel = (s: Entity) => (get(s.godId) ? nameOf(get(s.godId)) : s.title.trim() || 'Вільне місце');
