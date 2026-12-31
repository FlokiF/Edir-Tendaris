// Політика: відносини держав, їхня історія та ставлення знаті. Лише дані й правила, без інтерфейсу:
// цим самим шляхом до них дістаються політична мапа, картка держави, експорт і доповнення (modules/host.ts).
// Держави тут не копіюються: усе посилається на їхні сталі ідентифікатори.
import { statesIn, opponents } from './textLinks';
import { alive, create, createWithId, get, list, nameOf, newId, patch, patchMany, project, purge, raw, restore, trash } from './store';
import type { Entity } from './model';
import { parseYear } from './dates';
import { allEvents, orderBetween } from './eventOrder';
import { capitalOf, placeIdsOf } from './geo';
import { formatRef, refOf } from './entityRef';
import type { SoundName } from './synth';

/* ---------- Види відносин ---------- */
export type Tone = 'war' | 'hostile' | 'tense' | 'ally' | 'trade' | 'diplomacy' | 'neutral' | 'vassal' | 'truce';
export type Line = 'thick' | 'double' | 'solid' | 'dash' | 'dots' | 'dashdot';
export interface PactType { id: string; name: string; tone: Tone; icon: string; line: Line; /** Нерівні: a — старша сторона, b — залежна. */ roles?: [string, string]; /** Що не може діяти водночас між тими самими державами. */ against: string[]; own?: boolean }

export const PACT_TYPES: PactType[] = [
  { id: 'war', name: 'Війна', tone: 'war', icon: 'conflict', line: 'thick', against: ['ally', 'neutral', 'truce'] },
  { id: 'ally', name: 'Союз', tone: 'ally', icon: 'alliance', line: 'double', against: ['war', 'hostile', 'neutral'] },
  { id: 'trade', name: 'Торговельні відносини', tone: 'trade', icon: 'trade', line: 'dash', against: [] },
  { id: 'diplomacy', name: 'Дипломатичні відносини', tone: 'diplomacy', icon: 'chronicle', line: 'solid', against: [] },
  { id: 'neutral', name: 'Нейтралітет', tone: 'neutral', icon: 'neutral', line: 'dots', against: ['war', 'ally', 'hostile'] },
  { id: 'hostile', name: 'Ворожнеча', tone: 'hostile', icon: 'hostile', line: 'dashdot', against: ['ally', 'neutral'] },
  { id: 'vassal', name: 'Васальна залежність', tone: 'vassal', icon: 'dynasty', line: 'solid', roles: ['сюзерен', 'васал'], against: ['protectorate'] },
  { id: 'protectorate', name: 'Протекторат', tone: 'vassal', icon: 'protect', line: 'dash', roles: ['покровитель', 'під протекторатом'], against: ['vassal'] },
  { id: 'truce', name: 'Перемир’я', tone: 'truce', icon: 'truce', line: 'dash', against: ['war'] },
  { id: 'interests', name: 'Конфлікт інтересів', tone: 'tense', icon: 'tension', line: 'dots', against: [] },
];
export const TONES: [Tone, string][] = [['war', 'війна'], ['hostile', 'ворожість'], ['tense', 'напруга'], ['ally', 'союз'], ['trade', 'торгівля'], ['diplomacy', 'дипломатія'], ['vassal', 'залежність'], ['truce', 'перемир’я'], ['neutral', 'нейтральний']];
export const LINES: [Line, string][] = [['solid', 'суцільна'], ['thick', 'товста'], ['double', 'подвійна'], ['dash', 'штрихова'], ['dots', 'крапками'], ['dashdot', 'штрих і крапка']];

const own = (e: Entity): PactType => ({ id: e.id, name: nameOf(e), tone: (TONES.some(([t]) => t === e.tone) ? e.tone : 'neutral') as Tone, icon: e.icon, line: (LINES.some(([l]) => l === e.line) ? e.line : 'solid') as Line, roles: e.directed ? ['старша сторона', 'залежна сторона'] : undefined, against: [], own: true });
export const pactTypes = (): PactType[] => [...PACT_TYPES, ...list('pacttype').map(own)];
/** Вид, який прибрали в кошик, лишається впізнаваним у старих записах. */
export function typeOf(id: string): PactType {
  const known = PACT_TYPES.find((t) => t.id === id);
  if (known) return known;
  const e = raw(id);
  return e && e.kind === 'pacttype' && !e.purged ? own(e) : { id, name: 'Інші відносини', tone: 'neutral', icon: 'relation', line: 'solid', against: [] };
}

/* ---------- Відносини ---------- */
export const active = (p: Entity) => !p.ended;
export const pacts = () => list('pact').filter((p) => get(p.a) && get(p.b) && p.a !== p.b);
export const pactsOf = (stateId: string) => pacts().filter((p) => p.a === stateId || p.b === stateId);
export const between = (a: string, b: string) => pacts().filter((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
export const otherSide = (p: Entity, stateId: string) => get(p.a === stateId ? p.b : p.a)!;
export const logOf = (pactId: string) => list('pactlog').filter((l) => l.pactId === pactId).sort((a, b) => a.order - b.order || a.c - b.c);
/** Ким ця держава є у відносинах: «васал», «сюзерен» чи порожньо для рівних. */
export const roleIn = (p: Entity, stateId: string) => typeOf(p.type).roles?.[p.a === stateId ? 0 : 1] || '';
/** Чинні відносини, які суперечать новому виду. */
export const contradicts = (a: string, b: string, type: string, except = '') => between(a, b).filter((p) => active(p) && p.id !== except && (typeOf(type).against.includes(p.type) || typeOf(p.type).against.includes(type)));

/** Суперечності, що могли виникнути, коли двоє правили водночас на різних комп’ютерах: їх показують, а вирішує людина. */
export function clashes(): [Entity, Entity][] {
  const now = pacts().filter(active), out: [Entity, Entity][] = [];
  now.forEach((p, i) => now.slice(i + 1).forEach((q) => {
    const pair = (p.a === q.a && p.b === q.b) || (p.a === q.b && p.b === q.a);
    if (pair && (p.type === q.type || typeOf(p.type).against.includes(q.type) || typeOf(q.type).against.includes(p.type))) out.push([p, q]);
  }));
  return out;
}

export interface Step { date?: string; reason?: string; /** Додати подію в хронології обох держав. */ event?: boolean }
export type Act = 'start' | 'type' | 'end' | 'resume' | 'note';
export interface Done { id: string; sound: SoundName | null; undo: () => void }

const year = (date: string) => parseYear(date, project()?.eras || []);
export const EVENT_TITLE = (act: Act, type: PactType) => (act === 'end' ? (type.id === 'war' ? 'Кінець війни' : `Кінець відносин «${type.name}»`) : act === 'resume' ? `Відновлення: ${type.name}` : type.id === 'war' ? 'Початок війни' : type.name);

/** Подія стає в хронологію за роком; без зрозумілого року — після останньої події цих держав. */
export function addPoliticalEvent(a: string, b: string, title: string, date: string, type: string, desc = '', conflictId = ''): string {
  const all = allEvents(), mine = all.filter((e) => [e.stateId, ...e.stateIds].some((x: string) => x === a || x === b)), y = year(date);
  const eras = project()?.eras || [];
  const before = y === null ? mine.at(-1) : mine.filter((e) => { const v = parseYear(e.dateStart, eras, e.sortYear); return v === null || v <= y; }).at(-1);
  const first = before ? null : mine[0];
  const after = before ? all[all.findIndex((e) => e.id === before.id) + 1] : first;
  const prev = first ? all[all.findIndex((e) => e.id === first.id) - 1] : before;
  return create('event', { stateId: a, stateIds: [b], order: orderBetween(prev, after), title: `${title}: ${nameOf(get(a))} — ${nameOf(get(b))}`, dateStart: date, type, desc, conflictIds: conflictId ? [conflictId] : [] });
}

function step(p: Entity, act: Act, type: string, was: string, s: Step): string {
  const t = typeOf(type), order = (logOf(p.id).at(-1)?.order || 0) + 1;
  const eventId = s.event && act !== 'note' ? addPoliticalEvent(p.a, p.b, EVENT_TITLE(act, t), s.date || '', t.id === 'war' ? 'Війна' : 'Угода', s.reason || '', p.conflictId) : '';
  return createWithId('pactlog', newId('p'), { pactId: p.id, act, type, was, date: s.date || '', reason: s.reason || '', eventId, order });
}
/** Скасування повертає все, що зробила одна дія, і нічого більше. */
function undoOf(logId: string, back: () => void) {
  return () => { const l = get(logId); if (l?.eventId && get(l.eventId)) trash(l.eventId); if (l) purge(l.id); back(); };
}

/** Нові відносини. Такі самі вже діють — повертається наявний запис. Суперечливі завершуються тією ж датою. */
export function startPact(a: string, b: string, type: string, s: Step & { conflictId?: string } = {}): Done | null {
  if (a === b || !get(a) || !get(b) || !type) return null;
  const same = between(a, b).find((p) => active(p) && p.type === type);
  if (same) return { id: same.id, sound: null, undo: () => {} };
  const ended = contradicts(a, b, type).map((p) => endPact(p.id, { date: s.date, reason: s.reason })!);
  const id = createWithId('pact', newId('p'), { a, b, type, start: s.date || '', reason: s.reason || '', conflictId: s.conflictId || '' });
  if (!id) return null;
  const log = step(get(id)!, 'start', type, '', s);
  return { id, sound: soundOf('start', type), undo: undoOf(log, () => { purge(id); ended.forEach((d) => d.undo()); }) };
}
/** Змінити вид: попередній стан лишається в історії. */
export function changePact(id: string, type: string, s: Step = {}): Done | null {
  const p = get(id);
  if (!p || p.type === type) return null;
  const was = p.type, reason = p.reason, conflictId = p.conflictId;
  const ended = contradicts(p.a, p.b, type, id).map((x) => endPact(x.id, { date: s.date, reason: s.reason })!);
  patch(id, { type, ...(s.reason ? { reason: s.reason } : {}) });
  const log = step(get(id)!, 'type', type, was, s);
  return { id, sound: soundOf('type', type, was), undo: undoOf(log, () => { patch(id, { type: was, reason, conflictId }); ended.forEach((d) => d.undo()); }) };
}
export function endPact(id: string, s: Step = {}): Done | null {
  const p = get(id);
  if (!p || !active(p)) return null;
  const end = p.end;
  patch(id, { ended: '1', end: s.date || p.end });
  const log = step(get(id)!, 'end', p.type, '', s);
  return { id, sound: soundOf('end', p.type), undo: undoOf(log, () => patch(id, { ended: '', end })) };
}
export function resumePact(id: string, s: Step = {}): Done | null {
  const p = get(id);
  if (!p || active(p)) return null;
  const end = p.end, ended = contradicts(p.a, p.b, p.type, id).map((x) => endPact(x.id, { date: s.date, reason: s.reason })!);
  patch(id, { ended: '', end: '' });
  const log = step(get(id)!, 'resume', p.type, '', s);
  return { id, sound: soundOf('start', p.type), undo: undoOf(log, () => { patch(id, { ended: '1', end }); ended.forEach((d) => d.undo()); }) };
}
/** Історична примітка: нічого не змінює, лише пояснює. */
export function notePact(id: string, s: Step): Done | null {
  const p = get(id);
  if (!p || !(s.reason || '').trim()) return null;
  return { id, sound: null, undo: undoOf(step(p, 'note', p.type, '', { ...s, event: false }), () => {}) };
}
/** Виправити дату: у відносинах, у кроці історії й у події хронології, якщо її дату людина не міняла окремо. */
export function setPactDate(id: string, which: 'start' | 'end', date: string) {
  const p = get(id);
  if (!p) return;
  const l = logOf(id).filter((x) => x.act === which).at(which === 'start' ? 0 : -1);
  const ev = l && get(l.eventId), pairs: [string, Record<string, unknown>][] = [[id, { [which]: date }]];
  if (l) pairs.push([l.id, { date }]);
  if (ev && ev.dateStart === l.date) pairs.push([ev.id, { dateStart: date }]);
  patchMany(pairs);
}
export function removePact(id: string): () => void { trash(id); return () => restore(id); }

/** Який звук супроводжує зміну; null — дрібниця, про яку мовчимо. */
export function soundOf(act: 'start' | 'type' | 'end', type: string, was = ''): SoundName | null {
  const tone = typeOf(type).tone;
  if (tone === 'vassal') return 'polVassal';
  if (act === 'end') return tone === 'war' ? 'polPeace' : tone === 'ally' ? 'polAllyEnd' : tone === 'trade' ? 'polTradeEnd' : null;
  if (tone === 'war') return 'polWar';
  if (tone === 'ally') return 'polAlly';
  if (tone === 'truce' || (was && typeOf(was).tone === 'war')) return 'polPeace';
  if (tone === 'trade') return 'polTrade';
  if (was && typeOf(was).tone === 'ally') return 'polAllyEnd';
  return tone === 'diplomacy' || tone === 'neutral' ? 'polTreaty' : null;
}

/* ---------- Хто править ---------- */
const RULING = ['Правитель', 'Співправитель', 'Узурпатор', 'Регент'];
export interface Ruler { person: Entity; title: string; from: 'state' | 'dynasty' }
/** Правитель, вказаний у державі, або чинний за династичним деревом. */
export function rulerOf(s: Entity): Ruler | null {
  const set = get(s.rulerId);
  const reigns = list('reign').filter((r) => get(r.characterId) && RULING.includes(r.role) && !String(r.end).trim() && (r.stateId === s.id || (!r.stateId && s.dynastyIds.includes(r.dynastyId))));
  if (set?.kind === 'character') return { person: set, title: reigns.find((r) => r.characterId === set.id)?.title || firstLine(set.titles), from: 'state' };
  const r = reigns.sort((a, b) => RULING.indexOf(b.role) - RULING.indexOf(a.role) || a.order - b.order).at(-1);
  return r ? { person: get(r.characterId)!, title: r.title || (r.role === 'Правитель' ? firstLine(get(r.characterId)!.titles) : r.role), from: 'dynasty' } : null;
}
const firstLine = (t: unknown) => String(t || '').split('\n')[0].trim();

/* ---------- Ставлення знаті ---------- */
export type About = '' | 'state' | 'policy';
export const ABOUT: [About, string][] = [['', 'до правителя'], ['state', 'до держави'], ['policy', 'до політичної ситуації']];
export const moodWord = (v: number) => (v <= -75 ? 'відкрита ворожість' : v <= -35 ? 'сильне невдоволення' : v <= -10 ? 'невдоволення' : v < 10 ? 'нейтральне ставлення' : v < 35 ? 'прихильність' : v < 75 ? 'підтримка' : 'повна лояльність');
export const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
export const clampMood = (v: number) => Math.max(-100, Math.min(100, Math.round(Number(v) || 0)));
export interface Attitude { subject: Entity | null; subjectId: string; about: About; value: number; steps: Entity[] }
/** Рядки ставлення: знать загалом, роди, фракції. Прибраний у кошик рід зникає й звідси. */
export function attitudes(stateId: string): Attitude[] {
  const rows = new Map<string, Attitude>();
  for (const m of list('mood').filter((x) => x.stateId === stateId).sort((a, b) => a.order - b.order || a.c - b.c)) {
    if (m.subjectId && !get(m.subjectId)) continue;
    const about = (ABOUT.some(([k]) => k === m.about) ? m.about : '') as About, key = `${m.subjectId}:${about}`;
    const row: Attitude = rows.get(key) || { subject: get(m.subjectId), subjectId: m.subjectId, about, value: 0, steps: [] };
    row.steps.push(m);
    row.value = clampMood(m.value);
    rows.set(key, row);
  }
  const rank = (r: Attitude) => (r.subjectId ? (r.subject!.kind === 'dynasty' ? 1 : 2) : 0);
  return [...rows.values()].sort((a, b) => rank(a) - rank(b) || nameOf(a.subject).localeCompare(nameOf(b.subject), 'uk') || a.about.localeCompare(b.about));
}
/** Загальний показник: записаний прямо або, якщо його немає, середнє за родами й фракціями. */
export function overallMood(stateId: string, rows = attitudes(stateId)): { value: number; average: boolean } | null {
  const direct = rows.find((r) => !r.subjectId && !r.about);
  if (direct) return { value: direct.value, average: false };
  const some = rows.filter((r) => r.subjectId && !r.about);
  return some.length ? { value: Math.round(some.reduce((n, r) => n + r.value, 0) / some.length), average: true } : null;
}
/** Записати зміну. Різкий поворот (чверть шкали чи зміна знака) — важлива подія зі звуком. */
export function setMood(stateId: string, subjectId: string, value: number, s: { date?: string; reason?: string; about?: About } = {}): Done | null {
  if (!get(stateId) || (subjectId && !get(subjectId))) return null;
  const row = attitudes(stateId).find((r) => r.subjectId === subjectId && r.about === (s.about || ''));
  const next = clampMood(value), was = row?.value ?? 0;
  const id = createWithId('mood', newId('m'), { stateId, subjectId, about: s.about || '', value: next, date: s.date || '', reason: s.reason || '', order: (row?.steps.at(-1)?.order || 0) + 1 });
  if (!id) return null;
  const big = Math.abs(next - was) >= 25 || (was !== 0 && Math.sign(was) !== Math.sign(next) && next !== 0);
  return { id, sound: big ? 'polInfluence' : null, undo: () => purge(id) };
}
/** Хто може мати окреме ставлення: роди й фракції, пов’язані з державою. */
export function nobles(s: Entity): { houses: Entity[]; factions: Entity[] } {
  const houses = new Set<string>([...s.dynastyIds, ...list('dynasty').filter((d) => d.stateIds.includes(s.id)).map((d) => d.id)]);
  return { houses: alive([...houses]), factions: list('org').filter((o) => o.stateIds.includes(s.id)) };
}

/* ---------- Картка й історія ---------- */
export interface Politics {
  ruler: Ruler | null; wars: { pact: Entity | null; conflict: Entity | null; others: Entity[] }[];
  by: Record<Exclude<Tone, 'war'>, { pact: Entity; other: Entity; role: string }[]>; standing: string; tone: Tone;
}
export function politicsOf(s: Entity): Politics {
  const now = pactsOf(s.id).filter(active);
  const wars: Politics['wars'] = now.filter((p) => typeOf(p.type).tone === 'war').map((pact) => ({ pact, conflict: get(pact.conflictId), others: [otherSide(pact, s.id)] }));
  // Війни, описані в «Війнах та конфліктах» без кінця: теж поточні, якщо їх іще не враховано вище.
  const linked = new Set(pacts().map((p) => p.conflictId).filter(Boolean));
  for (const c of list('conflict')) if (statesIn(c).includes(s.id) && !String(c.end).trim() && !String(c.endYear).trim() && !linked.has(c.id)) wars.push({ pact: null, conflict: c, others: opponents(c, s.id) });
  const by = Object.fromEntries(TONES.filter(([t]) => t !== 'war').map(([t]) => [t, now.filter((p) => typeOf(p.type).tone === t).map((pact) => ({ pact, other: otherSide(pact, s.id), role: roleIn(pact, s.id) }))])) as Politics['by'];
  const { hostile, tense, truce, ally } = by;
  const [standing, tone]: [string, Tone] = wars.length ? [wars.length > 1 ? `воює на ${wars.length} фронтах` : 'у стані війни', 'war'] : hostile.length ? ['ворожнеча без війни', 'hostile'] : tense.length ? ['напружене становище', 'tense']
    : truce.length ? ['перемир’я', 'truce'] : ally.length ? ['мир і союзники', 'ally'] : now.length ? ['мир', 'diplomacy'] : ['відносин не записано', 'neutral'];
  return { ruler: rulerOf(s), wars, by, standing, tone };
}

export interface HistoryItem { id: string; at: number | null; date: string; act: Act | 'mood' | 'event'; type: PactType | null; was: PactType | null; states: Entity[]; text: string; reason: string; pactId: string; eventId: string; c: number }
const ACT_TEXT: Record<Act, (t: PactType, was: PactType | null) => string> = {
  start: (t) => (t.id === 'war' ? 'Почалася війна' : `Почалося: ${t.name.toLocaleLowerCase('uk')}`), type: (t, was) => `${was?.name || 'Відносини'} → ${t.name.toLocaleLowerCase('uk')}`,
  end: (t) => (t.id === 'war' ? 'Війна завершилася' : `Завершилося: ${t.name.toLocaleLowerCase('uk')}`), resume: (t) => `Відновлено: ${t.name.toLocaleLowerCase('uk')}`, note: () => 'Примітка',
};
/** Історія політичних подій держави (або всього світу): кроки відносин, ставлення знаті та власні події типів «Війна» й «Угода». */
export function politicalHistory(stateId = ''): HistoryItem[] {
  const out: HistoryItem[] = [], shown = new Set<string>();
  for (const l of list('pactlog')) {
    const p = get(l.pactId);
    if (!p || !get(p.a) || !get(p.b) || (stateId && p.a !== stateId && p.b !== stateId)) continue;
    if (l.eventId) shown.add(l.eventId);
    const type = typeOf(l.type), was = l.was ? typeOf(l.was) : null;
    out.push({ id: l.id, at: year(l.date), date: l.date, act: l.act, type, was, states: [get(p.a)!, get(p.b)!], text: (ACT_TEXT[l.act as Act] || ACT_TEXT.note)(type, was), reason: l.reason, pactId: p.id, eventId: get(l.eventId) ? l.eventId : '', c: l.c });
  }
  if (stateId) for (const r of attitudes(stateId)) r.steps.forEach((m, i) => {
    const was = i ? r.steps[i - 1].value : null;
    out.push({ id: m.id, at: year(m.date), date: m.date, act: 'mood', type: null, was: null, states: [get(stateId)!], text: `${r.subject ? nameOf(r.subject) : 'Знать'} ${ABOUT.find(([k]) => k === r.about)![1]}: ${was === null ? '' : `${signed(was)} → `}${signed(m.value)}, ${moodWord(m.value)}`, reason: m.reason, pactId: '', eventId: '', c: m.c });
  });
  for (const e of list('event')) {
    if (shown.has(e.id) || !['Війна', 'Угода'].includes(e.type) || (stateId && e.stateId !== stateId && !e.stateIds.includes(stateId))) continue;
    out.push({ id: e.id, at: parseYear(e.dateStart, project()?.eras || [], e.sortYear), date: e.dateStart, act: 'event', type: null, was: null, states: alive([e.stateId, ...e.stateIds]), text: nameOf(e), reason: '', pactId: '', eventId: e.id, c: e.c });
  }
  // Спершу датоване за роками, далі — без зрозумілої дати, у порядку записування.
  return out.sort((x, y) => (x.at === null ? 1 : 0) - (y.at === null ? 1 : 0) || (x.at ?? 0) - (y.at ?? 0) || x.c - y.c);
}

/* ---------- Місця на мапі ---------- */
/** Розмір аркуша мапи; за його межі держава не виходить. */
export const SHEET = { w: 2400, h: 1500 };
const nodeId = (stateId: string) => `pol_${stateId}`.slice(0, 80);
/** Держави без збереженого місця стають на вільні точки спіралі; порядок сталий, тож розклад не стрибає. */
export function positions(states: Entity[]): Map<string, { x: number; y: number; saved: boolean }> {
  const out = new Map<string, { x: number; y: number; saved: boolean }>();
  for (const n of list('polnode')) if (states.some((s) => s.id === n.stateId)) out.set(n.stateId, { x: n.x, y: n.y, saved: true });
  const taken = [...out.values()];
  let k = 0, dx = 400, dy = 285;
  for (const s of states) {
    if (out.has(s.id)) continue;
    for (;; k++) {
      // Аркуш заповнився: далі стаємо щільніше, від середини.
      if (k > 900) { k = 0; dx *= 0.82; dy *= 0.82; }
      const a = k * 2.39996, r = 46 * Math.sqrt(k), x = Math.round(SHEET.w / 2 + Math.cos(a) * r * 1.3), y = Math.round(SHEET.h / 2 + Math.sin(a) * r * 0.85);
      if (x < 110 || y < 110 || x > SHEET.w - 110 || y > SHEET.h - 130) continue;
      if (dx < 12 || !taken.some((p) => Math.abs(p.x - x) < dx && Math.abs(p.y - y) < dy)) { const p = { x, y, saved: false }; out.set(s.id, p); taken.push(p); break; }
    }
  }
  return out;
}
export const within = (x: number, y: number) => ({ x: Math.round(Math.max(90, Math.min(SHEET.w - 90, x))), y: Math.round(Math.max(90, Math.min(SHEET.h - 90, y))) });
export const placeState = (stateId: string, x: number, y: number) => { const p = within(x, y); if (raw(nodeId(stateId)) && !raw(nodeId(stateId))!.purged) patch(nodeId(stateId), { ...p, del: undefined }); else createWithId('polnode', nodeId(stateId), { stateId, ...p }); };

/** Розставити заново: союзники й залежні ближче, вороги далі. Повертає спосіб усе скасувати. */
export function arrange(states: Entity[]): () => void {
  const before = positions(states), ids = states.map((s) => s.id);
  const pos = new Map(ids.map((id, i) => { const a = (i / Math.max(1, ids.length)) * Math.PI * 2, r = Math.min(520, 150 + ids.length * 26); return [id, { x: Math.cos(a) * r * 1.35, y: Math.sin(a) * r }]; }));
  const want = new Map<string, number>();
  for (const p of pacts().filter(active)) { const t = typeOf(p.type).tone, key = [p.a, p.b].sort().join(), d = t === 'war' || t === 'hostile' ? 640 : t === 'ally' || t === 'vassal' ? 380 : 470; want.set(key, Math.min(want.get(key) ?? 1e9, d)); }
  for (let step = 0; step < 260; step++) {
    const heat = 1 - step / 260;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = pos.get(ids[i])!, b = pos.get(ids[j])!, dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy), w = want.get([ids[i], ids[j]].sort().join());
      const pull = w ? (d - w) * 0.09 : d < 400 ? (d - 400) * 0.16 : 0, k = (pull / d) * heat;
      a.x += dx * k; a.y += dy * k; b.x -= dx * k; b.y -= dy * k;
    }
  }
  const xs = [...pos.values()].map((p) => p.x), ys = [...pos.values()].map((p) => p.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = Math.min(1, (SHEET.w - 260) / (Math.max(...xs) - Math.min(...xs) || 1), (SHEET.h - 260) / (Math.max(...ys) - Math.min(...ys) || 1));
  for (const [id, p] of pos) placeState(id, SHEET.w / 2 + (p.x - cx) * k, SHEET.h / 2 + (p.y - cy) * k);
  return () => { for (const [id, p] of before) if (p.saved) placeState(id, p.x, p.y); else purge(nodeId(id)); };
}

/* ---------- Договір для інших систем ---------- */
/** Версія будови, яку отримують доповнення. Нові поля її не змінюють; зникнення чи зміна змісту — змінює. */
export const POLITICS_CONTRACT = 1;
const ref = (e: Entity | null | undefined) => (e ? formatRef(refOf(e)) : null);
/** Політика світу для читання: лише посилання й прості значення. Ніхто з читачів не стає потрібним для її роботи. */
export function politicsSnapshot() {
  const states = list('state'), at = positions(states);
  return {
    contract: POLITICS_CONTRACT,
    types: pactTypes().map((t) => ({ id: t.id, name: t.name, tone: t.tone, directed: !!t.roles, roles: t.roles || null })),
    states: states.map((s) => { const p = at.get(s.id)!, r = rulerOf(s), m = overallMood(s.id); return { ref: ref(s), name: nameOf(s), board: p.saved ? { x: p.x, y: p.y } : null, capital: ref(capitalOf(s)), places: placeIdsOf(s.id).map((id) => ref(get(id))), ruler: ref(r?.person), nobility: m ? { value: m.value, average: m.average } : null }; }),
    relations: pacts().map((p) => ({ id: p.id, type: p.type, a: ref(get(p.a)), b: ref(get(p.b)), active: active(p), start: p.start, end: p.end, startYear: year(p.start), endYear: year(p.end), reason: p.reason, conflict: ref(get(p.conflictId)) })),
    events: politicalHistory().map((h) => ({ id: h.id, act: h.act, type: h.type?.id || '', was: h.was?.id || '', date: h.date, year: h.at, reason: h.reason, relation: h.pactId || null, states: h.states.map(ref), event: ref(get(h.eventId)) })),
  };
}
