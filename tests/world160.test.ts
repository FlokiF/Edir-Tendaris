// @vitest-environment jsdom
// 1.6: ієрархії пантеону, політика, ставлення знаті, договір для карти, злиття та копії.
import { beforeAll, describe, expect, it } from 'vitest';
import { allRaw, applyRemote, backup, boot, create, FILE_SCHEMA, get, importBackup, keepNewFields, list, nameOf, parseBackup, patch, purge, raw, restore, trash, universe } from '../src/lib/store';
import { normalize } from '../src/lib/model';
import { mergeFields, mergeOne } from '../src/lib/merge';
import { addBond, addLevel, addSeat, bondsOf, byLevel, copyPantheon, createPantheon, dropAt, FORMS, generations, layout, moveSeat, PLATE, removeLevel, removeSeat, seatGod, seatsOf, setCount, swap, unseated, type Form, type Level } from '../src/lib/pantheon';
import { active, arrange, attitudes, between, changePact, clashes, contradicts, endPact, logOf, moodWord, overallMood, PACT_TYPES, pacts, pactsOf, placeState, politicalHistory, politicsOf, politicsSnapshot, positions, resumePact, rulerOf, setMood, setPactDate, SHEET, startPact, typeOf } from '../src/lib/politics';
import { buildNotes } from '../src/lib/markdown';
import { importNotes, parseNote } from '../src/lib/obsidian';
import { crowdLoop, CROWD_RATE } from '../src/lib/crowd';
import { SCENE_LABEL } from '../src/lib/ambient';

beforeAll(async () => { await boot(); });
const god = (name: string, x = {}) => create('god', { name, ...x });
const state = (name: string, x = {}) => create('state', { name, ...x });
const names = (id: string) => byLevel(get(id)!).map((r) => r.map((s) => (get(s.godId) ? nameOf(get(s.godId)) : '·')));

describe('ієрархія пантеону', () => {
  it('створюється в кожній формі, картки не накладаються навіть за сотні богів', () => {
    for (const f of FORMS) for (const counts of [f.levels.map(([, n]) => n), [1], [3, 0, 2], [2, 7, 13], [40, 40, 40]]) {
      let n = 0;
      const rows = counts.map((c) => Array.from({ length: c }, () => `s${n++}`)), l = layout(f.id, rows, counts.map((_, i) => `Рівень ${i}`));
      expect(l.spots.length).toBe(n);
      expect(l.w).toBeGreaterThan(0); expect(Number.isFinite(l.w + l.h)).toBe(true);
      const box = l.spots.map((s) => [s.x - s.w / 2, s.y, s.x + s.w / 2, s.y + s.ph + PLATE]);
      for (const b of box) { expect(b[0]).toBeGreaterThanOrEqual(0); expect(b[1]).toBeGreaterThanOrEqual(0); expect(b[2]).toBeLessThanOrEqual(l.w); expect(b[3]).toBeLessThanOrEqual(l.h); }
      for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) {
        const a = box[i], b = box[j], hit = a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
        if (hit) throw new Error(`${f.id} ${counts}: ${l.spots[i].id} накриває ${l.spots[j].id}`);
      }
    }
  });
  it('боги міняються місцями, переходять і не двояться; жодна дія не чіпає самих богів', () => {
    const [a, b, c] = ['Перун', 'Мокош', 'Велес'].map((n) => god(n, { bio: `Життя ${n}` })), id = createPantheon('Головний', 'pyramid', [['Верх', 1], ['Низ', 2]], [a, b]);
    expect(names(id)).toEqual([['Перун'], ['Мокош', '·']]);
    const [top, left, right] = byLevel(get(id)!).flat().map((s) => s.id);
    const undo = swap(top, left)!;
    expect(names(id)).toEqual([['Мокош'], ['Перун', '·']]);
    undo();
    expect(names(id)).toEqual([['Перун'], ['Мокош', '·']]);
    expect(unseated(id).map((g) => g.id)).toContain(c);
    seatGod(right, c); seatGod(left, a);
    // Перун уже сидів угорі: він перейшов, а Мокош зайняла його місце.
    expect(names(id)).toEqual([['Мокош'], ['Перун', 'Велес']]);
    removeSeat(right);
    expect(names(id)).toEqual([['Мокош'], ['Перун']]);
    trash(id);
    for (const [g, n] of [[a, 'Перун'], [b, 'Мокош'], [c, 'Велес']]) expect(get(g)).toMatchObject({ name: n, bio: `Життя ${n}` });
    restore(id);
    expect(names(id)).toEqual([['Мокош'], ['Перун']]);
  });
  it('рівні: кількість місць, додавання, прибирання без втрати богів, порядок', () => {
    const gods = Array.from({ length: 4 }, (_, i) => god(`Р${i}`)), id = createPantheon('Рівні', 'circles', [['А', 1], ['Б', 3]], gods), p = () => get(id)!, lv = () => p().levels as Level[];
    const back = setCount(p(), lv()[1].id, 5);
    expect(byLevel(p())[1]).toHaveLength(5);
    // Зменшення спершу забирає вільні.
    setCount(p(), lv()[1].id, 3);
    expect(names(id)[1]).toEqual(['Р1', 'Р2', 'Р3']);
    void back;
    addLevel(p(), 'В'); expect(names(id)[2]).toEqual(['·']);
    const undo = removeLevel(p(), lv()[0].id)!;
    expect(names(id)).toEqual([['Р1', 'Р2', 'Р3', 'Р0'], ['·']]);
    undo();
    expect(names(id)).toEqual([['Р0'], ['Р1', 'Р2', 'Р3'], ['·']]);
    const [r1, r2, r3] = byLevel(p())[1];
    moveSeat(r3.id, r1.levelId, null); expect(names(id)[1]).toEqual(['Р3', 'Р1', 'Р2']);
    moveSeat(r2.id, lv()[0].id, byLevel(p())[0][0]); expect(names(id)[0]).toEqual(['Р0', 'Р2']);
    for (let i = 0; i < 60; i++) addSeat(p(), lv()[1].id, '', byLevel(p())[1][0]);
    expect(names(id)[1][0]).toBe('Р3'); expect(new Set(byLevel(p())[1].map((s) => s.order)).size).toBe(62);
  });
  it('видалений назавжди бог звільняє місце, у кошику — тимчасово', () => {
    const g = god('Тимчасовий'), id = createPantheon('К', 'orbits', [['Ц', 1]], [g]);
    trash(g); expect(names(id)).toEqual([['·']]); restore(g); expect(names(id)).toEqual([['Тимчасовий']]);
    trash(g); purge(g); expect(seatsOf(id)).toHaveLength(1); expect(seatsOf(id)[0].godId).toBe('');
    trash(id); purge(id); expect(list('seat').some((s) => s.pantheonId === id)).toBe(false);
  });
  it('зв’язки без повторів, копія незалежна, покоління беруться з родоводу', () => {
    const [f, m, c, d] = ['Батько', 'Мати', 'Дитя', 'Онук'].map((n) => god(n));
    create('kin', { type: 'partner', a: f, b: m }); create('kin', { type: 'parent', a: f, b: c }); create('kin', { type: 'parent', a: c, b: d });
    expect(generations([d, c, m, f])).toEqual([[m, f], [c], [d]]);
    const id = createPantheon('Рід', 'tree', [['1', 2], ['2', 1]], [f, m, c]), [x, y] = seatsOf(id);
    expect(addBond(get(id)!, x.id, y.id, 'Союз')).toBeTruthy(); expect(addBond(get(id)!, y.id, x.id, 'Союз')).toBe(''); expect(addBond(get(id)!, x.id, x.id, 'Союз')).toBe('');
    const copy = copyPantheon(get(id)!, 'Копія', 'council');
    expect(names(copy)).toEqual(names(id)); expect(bondsOf(copy)).toHaveLength(1);
    seatGod(seatsOf(copy)[0].id, ''); expect(names(id)[0][0]).toBe('Батько');
  });
  it('куди впаде бог: на картку, поруч ліворуч чи праворуч, за годинниковою стрілкою', () => {
    const l = layout('pyramid', [['a'], ['b', 'c']], ['', '']), b = l.spots.find((s) => s.id === 'b')!, c = l.spots.find((s) => s.id === 'c')!;
    expect(dropAt(l, b.x, b.y + 20)).toEqual({ on: 'b' });
    expect(dropAt(l, b.x, b.y + 20, 'b')).not.toEqual({ on: 'b' });
    expect(dropAt(l, c.x + c.w, c.y + 40)).toEqual({ near: 'c', after: true });
    expect(dropAt(l, b.x - b.w, b.y + 40)).toEqual({ near: 'b', after: false });
    const o = layout('circles', [['z'], ['a', 'b', 'c', 'd']], ['', '']), top = o.spots.find((s) => s.id === 'a')!;
    const spin = (dx: number, dy: number) => dropAt(o, top.x + dx, top.y + dy) as { near: string; after: boolean };
    expect(spin(0, 400)).not.toBeNull();
    expect(layout('circles', [[], []], ['', '']).spots).toEqual([]); expect(dropAt(layout('polygon', [[]], ['']), 5, 5)).toBeNull();
  });
});

describe('відносини держав', () => {
  it('один запис на обидві держави: війна видна звідусіль, а союз із нею несумісний', () => {
    const a = state('Аркенваль'), b = state('Вельдор');
    const ally = startPact(a, b, 'ally', { date: '1200', reason: 'Спільний кордон' })!;
    expect(ally.sound).toBe('polAlly');
    expect(startPact(b, a, 'ally')).toMatchObject({ id: ally.id, sound: null });
    expect(contradicts(b, a, 'war').map((p) => p.id)).toEqual([ally.id]);
    const war = startPact(b, a, 'war', { date: '1210', reason: 'Зрада', event: true })!;
    expect(war.sound).toBe('polWar');
    expect(get(ally.id)).toMatchObject({ ended: '1', end: '1210' });
    for (const s of [a, b]) { const x = politicsOf(get(s)!); expect(x.wars.map((w) => w.others[0].id)).toEqual([s === a ? b : a]); expect(x.by.ally).toEqual([]); expect(x.standing).toBe('у стані війни'); expect(politicalHistory(s).map((h) => h.act)).toEqual(['start', 'end', 'start']); }
    // Подія стала в хронологію обох держав.
    const ev = get(logOf(war.id)[0].eventId)!;
    expect(ev).toMatchObject({ kind: 'event', stateId: b, stateIds: [a], dateStart: '1210', type: 'Війна', title: 'Початок війни: Вельдор — Аркенваль' });
    war.undo();
    expect(get(war.id)).toBeNull(); expect(get(ev.id)).toBeNull(); expect(get(ally.id)).toMatchObject({ ended: '', end: '' }); expect(politicalHistory(a).map((h) => h.act)).toEqual(['start']);
  });
  it('зміна виду, завершення, відновлення, виправлення дати й попередні стани', () => {
    const a = state('П'), b = state('Р'), id = startPact(a, b, 'war', { date: '10' })!.id;
    expect(changePact(id, 'truce', { date: '12', reason: 'Втома' })!.sound).toBe('polPeace');
    expect(endPact(id, { date: '15' })!.sound).toBeNull();
    resumePact(id, { date: '16' });
    expect(logOf(id).map((l) => [l.act, l.type, l.was, l.date])).toEqual([['start', 'war', '', '10'], ['type', 'truce', 'war', '12'], ['end', 'truce', '', '15'], ['resume', 'truce', '', '16']]);
    expect(get(id)).toMatchObject({ type: 'truce', ended: '', end: '', start: '10' });
    setPactDate(id, 'start', '9'); expect(logOf(id)[0].date).toBe('9'); expect(get(id)!.start).toBe('9');
    expect(endPact(startPact(a, b, 'trade')!.id)!.sound).toBe('polTradeEnd');
    expect(startPact(a, a, 'war')).toBeNull();
  });
  it('нерівні відносини мають сторони, свій вид — свої ознаки', () => {
    const a = state('Сюзерен'), b = state('Васал'), id = startPact(a, b, 'vassal')!.id;
    expect(politicsOf(get(b)!).by.vassal[0].role).toBe('васал'); expect(politicsOf(get(a)!).by.vassal[0].role).toBe('сюзерен');
    const own = create('pacttype', { name: 'Шлюбна угода', tone: 'ally', icon: 'heart', line: 'dots' }), x = startPact(a, b, own)!;
    expect(typeOf(own)).toMatchObject({ name: 'Шлюбна угода', tone: 'ally', line: 'dots', own: true }); expect(x.sound).toBe('polAlly');
    trash(own); expect(typeOf(own).name).toBe('Шлюбна угода'); expect(typeOf('немає').name).toBe('Інші відносини');
    void id;
  });
  it('виправлена дата доходить і до події в хронології, але чужої правки не затирає', () => {
    const a = state('Дата1'), b = state('Дата2'), id = startPact(a, b, 'ally', { date: '70', event: true })!.id, ev = logOf(id)[0].eventId;
    setPactDate(id, 'start', '71'); expect(get(ev)!.dateStart).toBe('71');
    patch(ev, { dateStart: 'весна 71' }); setPactDate(id, 'start', '72'); expect(get(ev)!.dateStart).toBe('весна 71');
  });
  it('події стають у хронологію за роком, а не в кінець', () => {
    const a = state('Літопис'), b = state('Сусід');
    const e1 = create('event', { stateId: a, title: 'Рання', dateStart: '100', order: 1e6 }), e2 = create('event', { stateId: a, title: 'Пізня', dateStart: '300', order: 1e6 + 1000 });
    const mid = get(logOf(startPact(a, b, 'trade', { date: '200', event: true })!.id)[0].eventId)!, old = get(logOf(startPact(a, b, 'diplomacy', { date: '50', event: true })!.id)[0].eventId)!;
    expect([old.order, get(e1)!.order, mid.order, get(e2)!.order]).toEqual([old.order, get(e1)!.order, mid.order, get(e2)!.order].sort((x, y) => x - y));
  });
  it('війна з «Воєн та конфліктів» без кінця теж поточна, але не рахується двічі', () => {
    const a = state('Х'), b = state('Ц'), c = create('conflict', { name: 'Річкова війна', stateIds: [a, b] });
    expect(politicsOf(get(a)!).wars).toHaveLength(1);
    const w = startPact(a, b, 'war', { conflictId: c })!; expect(politicsOf(get(a)!).wars).toHaveLength(1);
    endPact(w.id); expect(politicsOf(get(a)!).wars).toHaveLength(0);
  });
  it('правитель — із держави або чинний за династичним деревом', () => {
    const d = create('dynasty', { name: 'Дім' }), s = state('Трон', { dynastyIds: [d] }), [x, y, z] = ['Перший', 'Другий', 'Третій'].map((n) => create('character', { name: n }));
    expect(rulerOf(get(s)!)).toBeNull();
    create('reign', { dynastyId: d, characterId: x, role: 'Правитель', order: 1, end: '20' }); create('reign', { dynastyId: d, characterId: y, role: 'Правитель', order: 2 }); create('reign', { dynastyId: d, characterId: z, role: 'Законний спадкоємець', order: 3 });
    expect(rulerOf(get(s)!)!.person.id).toBe(y);
    patch(s, { rulerId: z }); expect(rulerOf(get(s)!)!.person.id).toBe(z);
  });
  it('видалення держави прибирає її відносини, а не чужі', () => {
    const [a, b, c] = ['1', '2', '3'].map((n) => state(`Держ${n}`)), ab = startPact(a, b, 'ally')!.id, bc = startPact(b, c, 'trade')!.id; placeState(a, 500, 500); setMood(a, '', 10);
    trash(a); expect(pactsOf(b).map((p) => p.id)).toEqual([bc]); restore(a); expect(pactsOf(b)).toHaveLength(2);
    trash(a); purge(a);
    expect(raw(ab)!.purged).toBe(true); expect(get(bc)).toBeTruthy(); expect(list('polnode').some((n) => n.stateId === a) || list('mood').some((n) => n.stateId === a) || list('pactlog').some((l) => l.pactId === ab)).toBe(false);
  });
});

describe('ставлення знаті', () => {
  it('роди, фракції й загальний показник окремо; кожна зміна лишається в історії', () => {
    const s = state('Знатна'), h = create('dynasty', { name: 'Рід', stateIds: [s] }), o = create('org', { name: 'Барони', stateIds: [s] });
    expect(overallMood(s)).toBeNull();
    expect(setMood(s, h, 60, { date: '5', reason: 'Земля' })!.sound).toBe('polInfluence'); expect(setMood(s, o, -20)!.sound).toBeNull();
    expect(overallMood(s)).toEqual({ value: 20, average: true });
    setMood(s, '', 5); expect(overallMood(s)).toEqual({ value: 5, average: false });
    setMood(s, h, 55); setMood(s, h, -400, { about: 'policy' });
    const rows = attitudes(s); expect(rows.map((r) => [r.subject ? nameOf(r.subject) : '', r.about, r.value, r.steps.length])).toEqual([['', '', 5, 1], ['Рід', '', 55, 2], ['Рід', 'policy', -100, 1], ['Барони', '', -20, 1]]);
    expect(pactsOf(s)).toEqual([]);
    expect([-100, -50, 0, 50, 100].map(moodWord)).toEqual(['відкрита ворожість', 'сильне невдоволення', 'нейтральне ставлення', 'підтримка', 'повна лояльність']);
  });
});

describe('мапа', () => {
  it('нові держави не накладаються, збережене місце не губиться, межі тримають', () => {
    const states = Array.from({ length: 40 }, (_, i) => get(state(`М${i}`))!);
    placeState(states[3].id, 99999, -50);
    const at = positions(states); expect(at.get(states[3].id)).toMatchObject({ x: SHEET.w - 90, y: 90, saved: true });
    const all = [...at.values()]; let near = 0;
    all.forEach((p, i) => all.slice(i + 1).forEach((q) => { if (Math.abs(p.x - q.x) < 100 && Math.abs(p.y - q.y) < 90) near++; })); expect(near).toBe(0);
    const undo = arrange(states); expect([...positions(states).values()].every((p) => p.saved && p.x >= 90 && p.x <= SHEET.w - 90 && p.y >= 90 && p.y <= SHEET.h - 90)).toBe(true);
    undo(); expect(positions(states).get(states[3].id)).toMatchObject({ x: SHEET.w - 90, y: 90 }); expect(positions(states).get(states[5].id)!.saved).toBe(false);
  });
});

describe('дані: обмін, злиття, копії, старі версії', () => {
  const E = (x: object) => normalize({ u: 1, c: 1, vv: {}, ...x })!;
  it('пересування на мапі ніколи не питає людину, а суперечливі відносини — питають', () => {
    const base = E({ id: 'n', kind: 'polnode', stateId: 's', x: 1, y: 1, vv: { a: 1 } }), mine = { ...base, x: 5, u: 10, vv: { a: 2 } }, theirs = { ...base, x: 9, u: 20, vv: { a: 1, b: 1 } };
    const one = mergeOne(mine, theirs), two = mergeOne(theirs, mine);
    expect(one).toMatchObject({ action: 'take', entity: { x: 9, vv: { a: 2, b: 1 } } }); expect((two as any).entity).toMatchObject({ x: 9, vv: { a: 2, b: 1 } });
    expect(mergeFields(base, mine, theirs)).toMatchObject({ x: 9 });
    const p = E({ id: 'p', kind: 'pact', a: 'x', b: 'y', type: 'ally', vv: { a: 1 } });
    expect(mergeFields(p, { ...p, type: 'war', vv: { a: 2 } }, { ...p, end: '9', ended: '1', vv: { a: 1, b: 1 } })).toBeNull();
  });
  it('різні правки одного місця об’єднуються', () => {
    const s = E({ id: 's', kind: 'seat', pantheonId: 'p', levelId: 'l', order: 1, godId: 'g', vv: { a: 1 } });
    expect(mergeFields(s, { ...s, title: 'Суддя', vv: { a: 2 } }, { ...s, order: 5, vv: { a: 1, b: 1 } })).toMatchObject({ title: 'Суддя', order: 5 });
  });
  it('два союзи й війна, записані водночас двома людьми, показуються як суперечність', () => {
    const a = state('С1'), b = state('С2'), before = clashes().length; startPact(a, b, 'ally');
    applyRemote([E({ id: 'far', kind: 'pact', a: b, b: a, type: 'war', u: 5, vv: { friend: 1 } })], 'друг');
    expect(clashes().length).toBe(before + 1); expect(between(a, b).filter(active)).toHaveLength(2);
    endPact('far'); expect(clashes().length).toBe(before);
  });
  it('друг із 1.5 не стирає ні прапора, ні правителя', () => {
    const s = state('Прапороносна', { portraitId: 'att1', portraitSourceId: 'att2', portraitCrop: '{}', rulerId: 'c9' });
    const { portraitId: _a, portraitSourceId: _b, portraitCrop: _c, rulerId: _d, ...old } = { ...get(s)!, summary: 'Нове' };
    expect(normalize(keepNewFields(old))).toMatchObject({ summary: 'Нове', portraitId: 'att1', portraitSourceId: 'att2', rulerId: 'c9' });
    // А програма 1.6, яка прапор прибрала навмисно, його таки прибирає.
    expect(normalize(keepNewFields({ ...get(s)!, portraitId: '', portraitSourceId: '', portraitCrop: '' }))).toMatchObject({ portraitId: '' });
  });
  it('повна копія й відновлення повертають ієрархії та політику', async () => {
    expect(FILE_SCHEMA).toBe(4);
    const text = await backup(), before = { seats: list('seat').length, pacts: pacts().length, log: list('pactlog').length, mood: list('mood').length };
    expect(before.seats * before.pacts * before.log * before.mood).toBeGreaterThan(0);
    for (const k of ['seat', 'pantheon', 'bond', 'pact', 'pactlog', 'mood', 'polnode'] as const) list(k).forEach((e) => trash(e.id));
    expect(pacts()).toEqual([]);
    await importBackup(parseBackup(text), 'replace');
    expect({ seats: list('seat').length, pacts: pacts().length, log: list('pactlog').length, mood: list('mood').length }).toEqual(before);
  });
  it('експорт для Obsidian: політика є там, де вона записана, і не псує зворотного імпорту', async () => {
    const plain = state('Самотня', { summary: 'Тиха.' }), s = state('Експортна', { summary: 'Гучна.' }), t = state('Сусідня'); startPact(s, t, 'protectorate', { date: '7', reason: 'Захист гір' }); setMood(s, '', -80, { date: '8' });
    const note = (id: string) => buildNotes({ type: 'one', id })[0];
    expect(note(plain).text).not.toContain('Політика'); expect(note(s).text).toMatch(/Протекторат:\*\* \[\[Сусідня\]\] \(Експортна — покровитель\), 7/); expect(note(s).text).toContain('відкрита ворожість');
    const g = god('Записана'), id = createPantheon('Схема', 'council', [['Голова', 1]], [g]); patch(seatsOf(id)[0].id, { title: 'Суддя' });
    expect(note(g).text).toContain('Схема (рада богів): Голова, Суддя');
    const was = JSON.stringify({ ...get(s)!, u: 0, vv: 0 }), n = note(s), parsed = parseNote(n.path, n.text);
    await importNotes([{ note: parsed, kind: parsed.kind, action: 'fill' as const }]); expect(JSON.stringify({ ...get(s)!, u: 0, vv: 0 })).toBe(was);
  });
  it('пошкоджені записи не ламають програму', () => {
    expect(normalize({ id: 'x', kind: 'pantheon', levels: [{ id: 'a b' }, null, { id: 'ok', name: 5 }], dim: 'темно' })).toMatchObject({ levels: [{ id: 'ok', name: '5' }], dim: 35 });
    const id = createPantheon('Без рівня', 'pyramid', [['Один', 1]]); create('seat', { pantheonId: id, levelId: 'зник', order: 9 }); expect(byLevel(get(id)!)[0]).toHaveLength(2);
    create('pact', { a: 'немає', b: 'теж', type: 'war' }); expect(() => politicalHistory()).not.toThrow(); expect(allRaw().length).toBeGreaterThan(0); expect(universe.id).toBe('main');
  });
});

describe('договір для майбутньої карти', () => {
  it('лише посилання на наявні записи; кожне можна знайти, а зайвих полів немає', () => {
    const x = politicsSnapshot(), ids = new Set(list('state').map((s) => s.id)), idOf = (r: string | null) => r!.split('/').at(-1)!;
    expect(x.contract).toBe(1); expect(x.types.map((t) => t.id)).toEqual(expect.arrayContaining(PACT_TYPES.map((t) => t.id)));
    expect(x.states.length).toBe(ids.size); expect(x.relations.length).toBe(pacts().length);
    for (const r of x.relations) { expect(ids.has(idOf(r.a))).toBe(true); expect(ids.has(idOf(r.b))).toBe(true); }
    expect(new Set(x.events.map((e) => e.id)).size).toBe(x.events.length);
    expect(JSON.stringify(x)).not.toContain('portraitId');
  });
});

describe('голоси в сусідній залі', () => {
  it('рівний, приглушений, без шва й перевантаження', () => {
    expect(SCENE_LABEL.crowd).toBeTruthy();
    const g = crowdLoop(9, 777, 8); let r = g.next(); while (!r.done) r = g.next();
    const d = r.value, win = Math.round(CROWD_RATE * 0.5), db: number[] = [];
    let step = 0, peak = 0;
    for (let i = 1; i < d.length; i++) { step = Math.max(step, Math.abs(d[i] - d[i - 1])); peak = Math.max(peak, Math.abs(d[i])); }
    expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step); expect(peak).toBeLessThan(1.12);
    for (let i = 0; i + win < d.length; i += win) { let s = 0; for (let k = 0; k < win; k++) s += d[i + k] ** 2; db.push(10 * Math.log10(s / win)); }
    expect(Math.max(...db) - Math.min(...db)).toBeLessThan(9);
  });
});
void ({} as Form);
