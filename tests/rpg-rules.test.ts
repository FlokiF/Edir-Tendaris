// Zerra RPG: формули й дії звірено з прикладами правил CORE v1.0 Alpha (номери — з Додатка А).
import { afterEach, describe, expect, it } from 'vitest';
import * as F from '../src/modules/rpg/rules/formulas';
import * as A from '../src/modules/rpg/rules/actions';
import { average, critText, d20, edgeOf, parseDice, roll, useRng } from '../src/modules/rpg/rules/dice';
import { attackWith, changes, derive } from '../src/modules/rpg/rules/hero';
import { analyse, partText } from '../src/modules/rpg/rules/spell';
import { EXAMPLES, RECIPES, build, buildCreature, draftProblems, known, newDraft, part, potionItem, shieldItem, spell, weaponItem, blankItem } from '../src/modules/rpg/rules/create';
import { ABILITIES, CLASSES, ELEMENTS, FUNCTIONS, JOBS, ORIGINS, PACTS, RACES, SKILLS, TOOLS, teky } from '../src/modules/rpg/rules/tables';
import { HeroShape, type Hero } from '../src/modules/rpg/model';

/** Черга потрібних кидків: [значення, граней]. */
const dice = (...list: [number, number][]) => { let i = 0; useRng(() => { const [v, s] = list[Math.min(i++, list.length - 1)]; return (v - 1) / s + 1e-9; }); };
afterEach(() => useRng(null));
/** Вейр — приклад із розділу 9. */
export function veir(): Hero {
  const x = newDraft(), h = x.hero;
  Object.assign(h, { name: 'Вейр', race: 'demon', klass: 'assassin', origin: 'demonCity', job: 'scout', age: '23' });
  h.start = { buy: { str: 10, dex: 15, con: 14, int: 13, wis: 12, cha: 8 }, two: 'dex', one: 'con' };
  Object.assign(x, { skills: ['stealth', 'acrobatics', 'investigation', 'perception'], weapons: ['dagger', 'shortsword'], tools: ['leather', 'engineer'], kit: 'assassin', spells: EXAMPLES.slice(0, 3).map((s) => ({ ...s, element: 'dark' })) });
  expect(draftProblems(x).flat()).toEqual([]);
  return build(x);
}
const hero = (o: Partial<Hero> = {}, ab: Partial<Hero['ab']> = {}): Hero => { const h = HeroShape.fit({ ...HeroShape.def(), name: 'Проба', klass: 'mage', ...o, ab: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...ab } }); if (!o.pools) h.pools = [{ element: 'fire', now: F.maxMana(h.ab.con), rest: 0 }]; if (o.hp === undefined) h.hp = F.maxHp(h.ab.con); if (!o.channels) h.channels = { hands: { rank: 2, marks: 0, day: -1 } }; return h; };

describe('таблиці', () => {
  it('повні, як у правилах', () => {
    expect([Object.keys(RACES).length, Object.keys(ORIGINS).length, Object.keys(CLASSES).length, Object.values(CLASSES).flatMap((c) => c.perks).length, Object.keys(JOBS).length, Object.keys(SKILLS).length, Object.keys(TOOLS).length, Object.keys(FUNCTIONS).length]).toEqual([8, 24, 9, 16, 13, 20, 11, 12]);
    expect([Object.values(ELEMENTS).filter((e) => e.main).length, Object.values(ELEMENTS).filter((e) => !e.main).length]).toEqual([8, 14]);
    expect([Object.values(PACTS).filter((p) => p.kind === 'contract').length, Object.values(PACTS).filter((p) => p.kind === 'blessing').length]).toEqual([14, 7]);
    for (const o of Object.values(ORIGINS)) { expect(SKILLS[o.skill]).toBeTruthy(); expect(RACES[o.race]).toBeTruthy(); }
    for (const j of Object.values(JOBS)) if (j.plus) { expect(SKILLS[j.plus]).toBeTruthy(); expect(SKILLS[j.minus]).toBeTruthy(); }
    expect([1, 2, 5, 11, 12, 21, 22, 100].map(teky)).toEqual(['1 тека', '2 теки', '5 тек', '11 тек', '12 тек', '21 тека', '22 теки', '100 тек']);
  });
});

describe('формули', () => {
  it('№1–5, 57: модифікатори, максимуми, поділ', () => {
    expect([1, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 20, 30, 50, 100, 200].map(F.mod)).toEqual([-5, -3, -1, -1, 0, 0, 1, 2, 3, 3, 4, 5, 10, 20, 45, 95]);
    expect([F.maxHp(15), F.maxMana(15), F.maxHp(20), F.maxMana(20), F.split(45), F.split(31)]).toEqual([30, 45, 40, 60, [23, 22], [16, 15]]);
  });
  it('№9–14, 58: надлишок, вмирання', () => {
    expect(F.hurt(10, 40, 100, 30)).toMatchObject({ hp: 0, lost: 50, soul: 50 });
    expect(F.hurt(0, 30, 100, 1).lost).toBe(3.4);
    expect([F.bleed(80, 3), F.roundsToDeath(12), F.roundsToDeath(100), F.roundSeconds(3), F.gainRound(3.33), F.reviveLeft(600), F.reviveLeft(1000)]).toEqual([65, 3, 20, 18, 3.3, 300, 0]);
  });
  it('№16, 22, 23, 42, 43, 64, 65: відновлення', () => {
    expect([F.hpPerRest(40, 3), F.manaPerRest(60, 2, 0.5, 2), F.manaPerRest(30, 1, 1, 2), F.hoursToFull(0, 60, 1, 2), F.hoursToFull(5, 60, 1, 0), F.hoursToFull(60, 60, 1, 0), F.wakeMana(45), F.hoursToFullAll([3, 7])]).toEqual([6, 12, 6, 5, null, 0, 5, 7]);
    const a = F.gather(0.6, 0), b = F.gather(0.6, a.rest); expect([a.whole, b.whole, b.rest]).toEqual([0, 1, 0.2]);
  });
  it('стани за порогами', () => {
    expect([40, 31, 30, 20, 10, 1, 0].map((n) => F.hpState(n, 40))).toEqual(['Здоровий', 'Легко поранений', 'Поранений', 'Важко поранений', 'Критично поранений', 'Критично поранений', 'Непритомний']);
    expect([100, 75, 50, 25, 10, 0].map((n) => F.soulState(n).phys)).toEqual([0, -1, -2, -4, -6, 0]);
    expect([40, 30, 20, 7, 4, 0].map((n) => F.manaState(n, 40).name)).toEqual(['Повний запас', 'Незначні витрати', 'Втома', 'Виснаження', 'Критичне', 'Повне виснаження']);
    // ЖЕ 20 % і мана 2/40 разом: −4 фізичний, −4 магічний, половина швидкості.
    const s = F.soulState(20), m = F.manaState(2, 40); expect([F.worst(s.phys, m.phys), F.worst(s.magic, m.magic), F.speedNow(5, s.speed, m.speed), F.worst(-4, -2)]).toEqual([-4, -4, 3, -4]);
  });
  it('№27–33, 54, 90, 91: досвід', () => {
    expect([1, 2, 5, 10, 20, 50, 100].map(F.levelAt)).toEqual([0, 100, 1000, 4500, 19000, 122500, 495000]);
    expect([0, 99, 100, 4499, 4500, 495000].map(F.levelOf)).toEqual([1, 1, 2, 9, 10, 100]); expect(F.toNext(600)).toBe(400);
    expect([8, 10, 15, 16, 20, 30, 50, 100].map(F.raiseCost)).toEqual([104, 150, 300, 336, 500, 1050, 2750, 10500]); expect(F.raiseMany(15, 2)).toBe(636);
    expect([F.guided(600, 10), F.guided(600, 0), F.guided(600, 15), F.guided(600, 40), F.guided(600, null)]).toEqual([300, 0, 450, 600, 0]);
    const s = F.spread(8, 5); expect(s.each).toEqual({ str: 2, dex: 1, con: 1, int: 1, wis: 1, cha: 2 }); expect(s.turn).toBe(1); expect([1, 2, 3, 4, 5, 6].map(F.marksFor)).toEqual([2, 4, 6, 8, 10, 12]);
  });
  it('№47–60, 68–88, 92, 96: магія', () => {
    expect([F.control(12, 2), F.resistDc(5), F.createDc(13), F.createDc(24, true), F.failCost(15, false), F.failCost(15, true), F.excess(24, 16)]).toEqual([3, 15, 15, 22, 8, 15, 8]);
    expect([16, 24, 32, 33].map((c) => F.loadOf(c, 16))).toEqual(['safe', 'overload', 'overload', 'impossible']);
    expect([8, 10, 13, 16, 50].map(F.slots)).toEqual([4, 5, 6, 8, 25]); expect([8, 10, 12, 14, 16, 22].map(F.maxConcentration)).toEqual([1, 1, 1, 2, 3, 6]);
    expect([7, 21, 24, 25, 30].map(F.concentrationDc)).toEqual([10, 11, 12, 13, 15]);
    expect([F.maxCharges(2), F.contractDc(16), F.soulHealCost(5), F.reviveCost(15), F.reviveCost(20), F.massLimit(3), F.sealLimit(3), F.sealLimit(3, true), F.moveCells(3), F.supportBonus(2), F.supportBonus(4)]).toEqual([4, 15, 10, 28, 30, 15, 15, 21, 6, 2, 3]);
    expect([F.creature(2), F.creature(2, true).hp]).toEqual([{ hp: 10, ac: 12, attack: 2, damage: '1к6+2', speed: 3 }, 14]);
  });
  it('№39, 61, 95, 99: бій', () => {
    expect([F.armorClass(16, 'light', true), F.armorClass(17, 'light', false), F.armorClass(20, 'medium', false), F.armorClass(6, 'medium', false), F.armorClass(20, 'heavy', false), F.armorClass(8, 'none', false), F.withCover(14, 'part')]).toEqual([17, 15, 16, 12, 16, 9, 16]);
    expect([F.afterGuard(15, 0.5), F.guardOf(['resist', 'resist']), F.guardOf(['resist', 'weak']), F.guardOf(['weak']), F.guardOf(['immune', 'weak']), F.guardOf([])]).toEqual([7, 0.5, 1, 2, 0, 1]);
    expect([F.cells(1.5), F.cells(9), F.metres(3), F.biggerDie('1к6'), F.biggerDie('1к8')]).toEqual([1, 5, 6, '1к8', '1к10']);
  });
  it('кубики', () => {
    expect([parseDice('1к6+2')?.length, parseDice('2d6'), parseDice('абв'), parseDice('')]).toEqual([2, [{ n: 2, sides: 6, plus: 0 }], null, null]);
    expect([critText('1к8+3'), average('1к8+3'), edgeOf(true, true), edgeOf(true, false)]).toEqual(['2к8+3', 7.5, 'none', 'adv']);
    dice([8, 8], [5, 8]); expect(roll('1к8+3', true)).toMatchObject({ dice: [8, 5], total: 16 });
    expect([d20('adv', [7, 16]).kept, d20('dis', [7, 16]).kept]).toEqual([16, 7]);
  });
});

describe('конструктор заклять', () => {
  it('усі шість прикладів правил: ціна / СК', () => {
    expect(EXAMPLES.map((s) => { const a = analyse(s); return [s.name, a.cost, a.dc, a.errors.length]; })).toEqual([['Вогняний спис', 8, 12, 0], ['Зцілювальний дотик', 6, 11, 0], ['Крижаний щит', 4, 10, 0], ['Тіньові пута', 10, 13, 0], ['Вибухова хвиля', 13, 15, 0], ['Печатка мани', 12, 14, 0]]);
  });
  it('вовк, меч, лезо, виявлення, вежа', () => {
    const cost = (o: object) => analyse(spell(o)).cost;
    expect(cost({ parts: [part('summon', 2)], range: 3, duration: 'r10' })).toBe(13);
    expect(cost({ parts: [part('destroy', 3)], range: 1 })).toBe(6);
    expect(cost({ parts: [part('destroy', 2), part('enchant', 1)], range: 1, duration: 'r3' })).toBe(8);
    expect(cost({ parts: [part('detect', 3, { choice: 'істоти' })], range: 0, area: 'r1' })).toBe(12);
    expect(cost({ parts: [part('destroy', 1, { times: 3 })], range: 0, duration: 'r3' })).toBe(8);
  });
  it('захист: атака, площа, контроль, утримання', () => {
    expect([analyse(EXAMPLES[0]).defences, analyse(EXAMPLES[1]).defences, analyse(EXAMPLES[3]).defences, analyse(EXAMPLES[4]).defences, analyse(EXAMPLES[5]).defences]).toEqual([['attack'], [], ['str'], ['dex'], ['wil']]);
  });
  it('помилки пояснено', () => {
    const bad = (o: object) => analyse(spell(o)).errors.join(' ');
    expect(bad({ parts: [part('ward', 1)] })).toContain('Потрібна тривалість'); expect(bad({ parts: [] })).toContain('хоча б одну');
    expect(bad({ parts: [part('control', 5)], duration: 'r3' })).toContain('П4–5'); expect(bad({ parts: [part('enchant', 1)], duration: 'r1' })).toContain('потрібна функція');
    expect(bad({ parts: [part('destroy', 1, { times: 5 })], duration: 'r3' })).toContain('повторів більше'); expect(bad({ parts: [part('seal', 1, { mode: 'outer' })], range: 8, duration: 'r3' })).toContain('лише дотиком'); expect(bad({ parts: [part('seal', 1)], duration: 'r3' })).toContain('вид печаті');
  });
  it('особливості класів міняють ефект, а не ціну', () => {
    expect([partText(part('heal', 2), { heal: true }), partText(part('ward', 2), { ward: true }), partText(part('summon', 2), { summon: true }), partText(part('seal', 3, { mode: 'inner' }), { seal: true })].join('|')).toBe('2к8 ЗД|бар’єр 2к8 ЗД|істота: 14 ЗД, КБ 12, атака +2, шкода 1к6+2|внутрішня печать: блокує до 21 МН');
  });
});

describe('Вейр із правил', () => {
  it('усі числа листа', () => {
    const h = veir(), d = derive(h), skill = (k: string) => d.skills.find((s) => s.key === k)!.total;
    expect([h.hp, d.hpMax, d.mana.now, d.mana.max, h.soul, d.slots, d.prepared, d.safe, d.ac, d.main!.mk, d.init, d.conc.max, F.resistDc(d.main!.mk), d.walk, d.level]).toEqual([30, 30, 45, 45, 100, 6, 3, 13, 15, 3, 3, 1, 13, 5, 1]);
    expect(['stealth', 'acrobatics', 'investigation', 'perception', 'performance'].map(skill)).toEqual([5, 5, 3, 5, -3]); expect(d.skills.find((s) => s.key === 'insight')!.origin).toBe('місцеві ієрархії');
    const k = attackWith(h, d, h.items.find((i) => i.name === 'Кинджал')!); expect([k.hit, k.dice, k.plus, k.type]).toEqual([5, '1к4', 3, 'pierce']);
    expect(h.items.filter((i) => i.name === 'Кинджал').map((i) => [i.qty, i.equipped])).toEqual([[1, true], [1, false]]);
  });
  it('птерус літає без мани, істота майстра не має волі', () => {
    const x = newDraft(); x.hero.race = 'pterus'; expect(derive(build(x)).fly).toBe(6);
    const c = buildCreature('Вовк'); expect([derive(c).will, A.gainXp(c, 60).hero.xp]).toEqual([null, { total: 60, free: 0, turn: 0, bank: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }]); expect(() => A.absorbPylon(c, 'magma')).toThrow('Монстри');
  });
  it('перевірка кроків створення', () => { const x = newDraft(); x.hero.start.buy.str = 15; expect(draftProblems(x).map((p) => p.length > 0)).toEqual([true, true, true, true, true, true]); });
});

describe('здоров’я та стани', () => {
  it('опір → бар’єр → ЗД → ЖЕ', () => {
    const h = hero({ hp: 10, guards: { heat: 'resist' } }, { con: 20 }); h.effects = [{ ...A.BLANK(), id: 'b', name: 'Щит', mine: false, onMe: true, barrier: 5 }];
    const r = A.takeDamage(h, [{ type: 'heat', amount: 15 }, { type: 'slash', amount: 28 }]);
    expect([r.absorbed, r.body, r.hero.hp, r.hero.soul, r.hero.effects.length]).toEqual([5, 30, 0, 50, 0]); expect(derive(r.hero).out).toContain('0 ЗД');
  });
  it('вмирання, стабілізація, смерть, воскресіння', () => {
    let h = A.takeDamage(hero({}, { con: 20 }), [{ type: 'slash', amount: 40 }]).hero; expect([h.hp, h.soul, derive(h).dying]).toEqual([0, 100, true]);
    h = A.endTurn(h).hero; expect(h.soul).toBe(95); expect(() => A.passTime(h, 1, { rest: true })).toThrow('вмирає');
    h = A.stabilise(h, 'Медицина').hero; expect(A.endTurn(h).hero.soul).toBe(95); h = A.takeDamage(h, [{ type: 'slash', amount: 2 }]).hero; expect([h.soul, h.stable]).toEqual([90, false]);
    h = A.takeDamage(h, [{ type: 'slash', amount: 99 }]).hero; expect([h.soul, derive(h).dead, h.diedAt !== null]).toEqual([0, true, true]); expect(() => A.heal(h, 5)).toThrow(); 
    const mana = h.pools[0].now; h = A.revive(h, 'Ритуал').hero; expect([h.hp, h.soul, h.pools[0].now, h.diedAt]).toEqual([1, 10, mana, null]);
  });
  it('день із правил: відпочинок і мана', () => {
    let h = hero({ hp: 0, stable: true }, { con: 20 }); h.pools[0].now = 6;
    h = A.passTime(h, 1, { rest: true }).hero; expect([h.hp, h.pools[0].now]).toEqual([2, 12]); h = A.passTime(h, 8, { rest: true }).hero; expect([h.hp, h.pools[0].now]).toEqual([18, 60]);
    h = A.passTime(h, 4, { rest: false }).hero; expect([h.hp, h.time]).toEqual([18, 13]);
    const k = hero({ km: 0 }, { con: 20 }); k.pools[0].now = 6; expect(A.passTime(k, 8, { rest: true }).hero.pools[0].now).toBe(6);
  });
  it('мана на нулі й пробудження від 1/10', () => {
    let h = hero({}, { con: 15 }); h.effects = [{ ...A.BLANK(), id: 'c', name: 'Бар’єр', conc: true }]; h = A.spendMana(h, 45).hero; expect([h.drained, h.effects.length, h.soul]).toEqual([true, 0, 100]);
    h = A.gainMana(h, 4).hero; expect(derive(h).out).toContain('мана'); h = A.gainMana(h, 1).hero; expect(derive(h).out).toBe('');
  });
  it('запечатана мана рахується для виснаження, але не витрачається', () => {
    const h = hero({}, { con: 15 }); h.pools[0].now = 30; h.effects = [{ ...A.BLANK(), id: 's', name: 'Печать', mine: false, onMe: true, sealed: 21 }, { ...A.BLANK(), id: 't', name: 'Слабша', mine: false, onMe: true, sealed: 10 }];
    const d = derive(h); expect([d.mana.now, d.mana.free, d.manaState.name]).toEqual([30, 9, 'Незначні витрати']); expect(() => A.spendMana(h, 10)).toThrow('Доступно лише 9'); const n = A.spendMana(h, 9).hero; expect([derive(n).mana.free, derive(n).out]).toEqual([0, '']);
  });
  it('пілон: 40/60 → 20/30 і 20/30; третій елемент неможливий', () => {
    const h = hero({}, { con: 20 }); h.pools[0].now = 40; const r = A.absorbPylon(h, 'magma').hero, d = derive(r); expect(d.mana.pools.map((p) => [p.now, p.max])).toEqual([[20, 30], [20, 30]]); expect(() => A.absorbPylon(r, 'sand')).toThrow('Третій'); expect(() => A.absorbPylon(h, 'ice')).toThrow('Першорядні');
  });
});

describe('чаклування', () => {
  const cast = (h: Hero, s: Parameters<typeof known>[0], o: Partial<A.CastOptions> = {}, c = {}) => A.cast(h, A.plan(h, derive(h), known(s, true), { channel: 'hands', prepared: true, ...o }), c);
  it('підготовлене не потребує перевірки, ціна списується раз', () => { const h = hero({ klass: 'healer' }, { con: 15 }); dice([4, 6]); const r = cast(h, EXAMPLES[0]); expect([r.ok, r.creation, r.hero.pools[0].now, r.effects[0].rolled!.total]).toEqual([true, null, 37, 12]); });
  it('імпровізація: звичайний провал — половина ціни', () => { const h = hero({ klass: 'healer' }, { con: 15, int: 13 }), r = cast(h, EXAMPLES[4], { prepared: false }, { given: [2] }); expect([r.ok, r.paid, r.recoil, r.creation!.dc]).toEqual([false, 7, 0, 15]); });
  it('Маг імпровізує без перевірки, але не з перевантаженням', () => {
    const h = hero({}, { con: 15, int: 13 }); expect(A.plan(h, derive(h), known(EXAMPLES[4]), { channel: 'hands', prepared: false }).needCheck).toBe(false); h.ab.int = 12; const p = A.plan(h, derive(h), known(EXAMPLES[4]), { channel: 'hands', prepared: true }); expect([p.needCheck, p.load, p.dc]).toEqual([true, 'overload', 17]);
  });
  it('приклад перевантаження: 24 МН, СК 22, віддача 8', () => {
    const h = hero({}, { con: 20, int: 16, wis: 14 }), big = spell({ name: 'Велике', parts: [part('destroy', 5), part('destroy', 5), part('destroy', 1)], range: 8 }); expect(analyse(big).cost).toBe(24);
    const r = cast(h, big, {}, { given: [10] }); expect([r.creation!.dc, r.creation!.total, r.ok, r.paid, r.recoil, r.hero.hp, r.hero.pools[0].now]).toEqual([22, 14, false, 24, 8, 32, 36]); h.ab.int = 11; expect(A.plan(h, derive(h), known(big), { channel: 'hands', prepared: true }).errors.join()).toContain('понад подвійний');
  });
  it('зовнішня мана: 18 своїх і 12 зовнішніх; межу ІНТ не зсуває', () => { const h = hero({}, { con: 15, int: 30 }), s = spell({ parts: [part('destroy', 5), part('destroy', 5), part('destroy', 4)], range: 8 }); expect(analyse(s).cost).toBe(30); expect(cast(h, s, { outside: 12 }).hero.pools[0].now).toBe(27); h.ab.int = 14; expect(A.plan(h, derive(h), known(s), { channel: 'hands', prepared: true, outside: 30 }).load).toBe('impossible'); });
  it('концентрації обмежені МУД, одна перевірка на всі', () => {
    let h = hero({}, { con: 30, wis: 16 }); for (let i = 0; i < 3; i++) h = cast(h, { ...EXAMPLES[2], element: 'fire', duration: 'r10' }, { target: 'союзник' }).hero; expect(derive(h).conc).toEqual({ max: 3, used: 3 }); expect(() => cast(h, { ...EXAMPLES[2], element: 'fire' })).toThrow('концентрації зайняті');
    h.effects[0].mk = 6; h.effects[1].mk = 5; h.effects[2].mk = 5; h.pools[0].now = 40; // втома −1
    const r = A.takeDamage(h, [{ type: 'slash', amount: 24 }], { given: [7] }); expect([r.check!.dc, r.check!.rows.map((x) => x.total), r.hero.effects.length]).toEqual([12, [12, 11, 11], 1]);
  });
  it('бар’єр поглинув усе — перевірки немає', () => { dice([6, 6]); let h = cast(hero({}, { con: 15 }), { ...EXAMPLES[2], element: 'fire' }, { onMe: true }).hero; expect(derive(h).barrier).toBe(12); const r = A.takeDamage(h, [{ type: 'slash', amount: 7 }]); expect([r.body, r.check, r.hero.effects[0].barrier]).toEqual([0, null, 5]); });
  it('остання мана: миттєвий ефект діє, потім непритомність', () => { const h = hero({}, { con: 15 }); h.pools[0].now = 8; const r = cast(h, EXAMPLES[0]); expect([r.ok, r.effects.length, r.drained]).toEqual([true, 1, true]); });
  it('чужий елемент, канал і брак мани', () => { const h = hero({}, { con: 15 }); expect(() => cast(h, EXAMPLES[2])).toThrow('недоступний'); expect(() => cast(h, EXAMPLES[0], { channel: 'sound' })).toThrow('не опановано'); h.pools[0].now = 3; expect(() => cast(h, EXAMPLES[0])).toThrow('Бракує мани'); });
  it('влучання: природні 1 і 20', () => { dice([3, 6]); const h = hero({}, { con: 15 }), a = cast(h, EXAMPLES[0], {}, { attack: { ac: 99, given: [20] } }), b = cast(h, EXAMPLES[0], {}, { attack: { ac: 2, given: [1] } }); expect([a.crit, a.miss, a.effects[0].rolled!.dice.length, b.miss, b.effects[0].rolled, b.hero.pools[0].now]).toEqual([true, false, 6, true, null, 37]); });
  it('злиття Воїна до П2', () => { const h = hero({ klass: 'warrior', channels: { sharp: { rank: 2, marks: 0, day: -1 } } }, { con: 15 }); expect(() => cast(h, EXAMPLES[0], { channel: 'sharp', fuse: true })).toThrow('П2'); const s = spell({ name: 'Удар', parts: [part('destroy', 2)], range: 1 }); dice([3, 6]); const r = cast(h, s, { channel: 'sharp', fuse: true }, { weaponHit: { crit: true, miss: false } }); expect([r.paid, r.effects[0].rolled!.dice.length]).toEqual([4, 2]); });
  it('удар зненацька Асасина: +1к6, не подвоюється', () => { const h = hero({ klass: 'assassin', channels: { sharp: { rank: 2, marks: 0, day: -1 } } }, { con: 15 }); dice([4, 6]); const r = cast(h, EXAMPLES[0], { channel: 'sharp', ambush: true }, { attack: { ac: 5, given: [20] } }); expect(r.effects.map((e) => e.rolled!.dice.length)).toEqual([6, 1]); expect(() => cast(h, EXAMPLES[4], { channel: 'sharp', ambush: true })).toThrow('одноцільове'); });
  it('зовнішня печать: приклад 10 + 10 = 20 МН', () => {
    let h = hero({ klass: 'mage' }, { con: 15 }); h = A.addItem(h, { ...blankItem('vessel'), name: 'Кристал' }).hero; const box = h.items[0].id, s = spell({ name: 'Накопичувач', parts: [part('seal', 2, { mode: 'outer' })], range: 1, duration: 'r10' });
    h = cast(h, s, { put: 10, vessel: box }).hero; expect([h.pools[0].now, h.items[0].artifact!.mana, derive(h).conc.used]).toEqual([25, 10, 0]);
    const spent = cast(h, EXAMPLES[0], { outside: 8, outsideFrom: box }).hero; expect([spent.pools[0].now, spent.items[0].artifact!.mana]).toEqual([25, 2]); expect(A.passTime(h, 1, { rest: false }).hero.items[0].artifact!.mana).toBe(0);
  });
  it('заряди Стрільця: до БК + БК, без концентрації', () => {
    let h = hero({ klass: 'archer', channels: { infusion: { rank: 1, marks: 0, day: -1 } } }, { con: 40, int: 20 }); const s = known(spell({ name: 'Вибухова стріла', parts: [part('destroy', 2), part('enchant', 1)], range: 1, duration: 'h1' }), true), load = () => A.charge(h, A.plan(h, derive(h), s, { channel: 'infusion', prepared: true }), 'Стріла');
    h = load().hero; h = load().hero; expect([h.charges.length, derive(h).conc.used]).toEqual([2, 0]); expect(load).toThrow('найбільше можливе: 2'); const r = A.discharge(h, h.charges[0].id, true); expect([r.hero.charges.length, r.effects[0].rolled!.dice.length, r.hero.pools[0].now]).toEqual([1, 2, h.pools[0].now]);
  });
  it('час завершує ефекти', () => { let h = cast(hero({}, { con: 15 }), { ...EXAMPLES[2], element: 'fire', duration: 'r3' }).hero; h = A.startTurn(h).hero; h = A.startTurn(h).hero; h = A.startTurn(h).hero; expect(h.effects[0].rounds).toBe(1); expect(A.startTurn(h).hero.effects.length).toBe(0); });
});

describe('розвиток', () => {
  it('600 ДОС за ВОЛ 10, підвищення СИЛ 15 → 17', () => {
    let h = hero({}, { str: 15 }); const g = A.gainXp(h, 600); h = A.allocate(g.hero, { str: 300 }).hero; expect([g.free, h.xp.bank.str, h.xp.bank.dex, h.xp.free]).toEqual([300, 350, 50, 0]);
    h.xp.bank.str = 700; h = A.raise(h, 'str', 2).hero; expect([h.ab.str, h.xp.bank.str, h.xp.total]).toEqual([17, 64, 600]); expect(() => A.raise(h, 'str')).toThrow('Потрібно'); expect(() => A.allocate(h, { str: 1 })).toThrow();
  });
  it('СТА 14 → 15: максимуми ростуть, запаси ні; показ змін', () => { const h = hero({}, { con: 14 }); h.xp.bank.con = 300; const r = A.raise(h, 'con').hero; expect([derive(r).hpMax, r.hp, derive(r).mana.max, r.pools[0].now]).toEqual([30, 28, 45, 42]); expect(changes(h, r).map((c) => c.name)).toEqual(['Статура', 'Максимум ЗД', 'Максимум МН']); });
  it('відмітки: одна на добу, канал до 5, новий канал за 2', () => {
    let h = hero(); h = A.addMark(h, 'channels', 'sound', { practice: true }).hero; expect([h.time, h.channels.sound.marks]).toEqual([4, 1]); expect(() => A.addMark(h, 'channels', 'sound', { practice: true })).toThrow('на ігрову добу'); h.time = 30; h = A.addMark(h, 'channels', 'sound', { practice: false }).hero; h = A.rankUp(h, 'channels', 'sound').hero; expect([h.channels.sound.rank, h.channels.sound.marks]).toEqual([1, 0]); h.channels.sound.rank = 5; expect(() => A.addMark(h, 'channels', 'sound', { practice: true })).toThrow('Найвищий');
  });
  it('навчання закляття: провал, ще пів часу, успіх', () => { let h = hero({ skills: { theory: { rank: 2, marks: 0, day: -1 } } }, { int: 14 }); h = A.startStudy(h, known(EXAMPLES[0]), 15, 6).hero; let r = A.tryStudy(h, h.studies[0].id, { given: [10] }); expect([r.check.total, r.check.ok, r.hero.time]).toEqual([14, false, 6]); r = A.tryStudy(r.hero, h.studies[0].id, { given: [11] }); expect([r.check.ok, r.hero.time, r.hero.spells.length, r.hero.studies.length]).toEqual([true, 9, 1, 0]); });
  it('комірок не більше за ІНТ ÷ 2', () => { const h = hero({ spells: EXAMPLES.map((s) => known(s)) }, { int: 8 }); expect(() => A.prepare(h, h.spells.map((s) => s.id))).toThrow('лише 4'); expect(A.prepare(h, h.spells.slice(0, 4).map((s) => s.id)).hero.spells.filter((s) => s.prepared).length).toBe(4); });
});

describe('предмети, крафт, артефакти', () => {
  it('щит і дворучна зброя, стос, передавання', () => {
    let h = hero(); h = A.addItem(h, shieldItem()).hero; h = A.equip(h, h.items[0].id, true).hero; expect(derive(h).ac).toBe(12); h = A.addItem(h, weaponItem('greatsword')).hero; h = A.equip(h, h.items[1].id, true).hero; expect([derive(h).ac, derive(h).shieldIdle]).toEqual([10, true]);
    h = A.addItem(h, potionItem('heal'), 3).hero; const id = h.items.at(-1)!.id, g = A.give(h, hero({ name: 'Друг' }), id, 2); expect([g.from.hero.items.at(-1)!.qty, g.to.hero.items[0].qty]).toEqual([1, 2]); expect(() => A.give(h, hero(), id, 9)).toThrow('Є лише 3');
  });
  it('зілля: мана ділиться між запасами', () => { let h = hero({}, { con: 20 }); h.pools[0].now = 10; h = A.absorbPylon(h, 'magma').hero; h = A.addItem(h, potionItem('mana')).hero; const r = A.drink(h, h.items[0].id, { given: { mn: 11 }, pools: [50, 50] }); expect([r.hero.pools.map((p) => p.now), r.hero.items.length]).toEqual([[11, 10], 0]); });
  it('алхімія: успіх, провал, брак складників', () => {
    let h = hero({ tools: { alchemy: { rank: 2, marks: 0, day: -1 } } }); const r = RECIPES.find((x) => x.name === 'Мале зілля лікування')!; expect(() => A.craft(h, r)).toThrow('Бракує'); for (const p of r.parts) h = A.addItem(h, { ...blankItem('material'), name: p.name }, 2).hero;
    const ok = A.craft(h, r, { given: [8] }); expect([ok.check.total, ok.hero.items.some((i) => i.kind === 'potion'), ok.hero.items[0].qty, ok.hero.time]).toEqual([10, true, 1, 1]); const no = A.craft(ok.hero, r, { given: [7] }); expect([no.check.ok, no.hero.items.filter((i) => i.kind === 'material').length]).toEqual([false, 0]);
  });
  it('охоронна башта: цикл 18 МН або лише 12', () => {
    const art = blankItem('artifact'); art.name = 'Башта'; art.artifact = { ...art.artifact!, mana: 40, manaMax: 40, element: 'fire', alone: true, works: [known(spell({ name: 'Виявлення', parts: [part('detect', 3, { choice: 'істоти' })], range: 0, area: 'r1' })), known(spell({ name: 'Руйнування', parts: [part('destroy', 3)], range: 1 }))] };
    const h = A.addItem(hero(), art).hero, w = h.items[0].artifact!.works.map((x) => x.id); expect([A.activate(h, h.items[0].id, w).cost, A.activate(h, h.items[0].id, [w[0]]).hero.items[0].artifact!.mana]).toEqual([18, 28]); expect(() => A.chargeBox(h, h.items[0].id, 5, 0)).toThrow('Місткість');
  });
  it('договір раз на годину, у межах ІНТ', () => { let h = hero({ pacts: [{ key: 'dreams', who: 'Архідемон Мрій', wish: '', terms: '', usedAt: -1, paused: false }] }, { con: 15 }); const r = A.usePact(h, 0); expect([r.dc, r.hero.pools[0].now]).toEqual([12, 38]); expect(() => A.usePact(r.hero, 0)).toThrow('на годину'); h.ab.int = 6; expect(() => A.usePact(h, 0)).toThrow('ІНТ'); });
  it('лікування ЖЕ: СК 15, канал від 3', () => { const h = hero({ arts: ['soul'], channels: { hands: { rank: 3, marks: 0, day: -1 } } }, { con: 15 }); const r = A.soulArt(h, 'soul', { channel: 'hands', points: 5, given: [12] }); expect([r.check.ok, r.cost, r.hero.pools[0].now]).toEqual([true, 10, 35]); h.channels.hands.rank = 2; expect(() => A.soulArt(h, 'soul', { channel: 'hands', points: 5 })).toThrow('3-го'); });
  it('жодна дія не змінює вхідного листа', () => { const h = veir(), was = JSON.stringify(h); A.takeDamage(h, [{ type: 'slash', amount: 9 }]); A.gainXp(h, 100); A.passTime(h, 8, { rest: true }); A.equip(h, h.items[0].id, false); expect(JSON.stringify(h)).toBe(was); expect(ABILITIES.length).toBe(6); });
});
