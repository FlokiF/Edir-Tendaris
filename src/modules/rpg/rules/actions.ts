// Усе, що стається з персонажем. Кожна дія бере лист і повертає новий лист та записи журналу: сама нічого не зберігає.
// Правило, якого в PDF немає, тут не з'являється: що вирішує майстер, те приходить параметром.
import { newKey, type Effect, type Entry, type Hero, type Item, type Known, type LogKind, type Owned, type Recipe } from '../model';
import { ABILITIES, CHANNELS, DAMAGE, ELEMENTS, FUNCTIONS, MARK_HOURS, MAX_RANK, PACTS, RANKS, SKILLS, STATS, TOOLS, WEAPONS, type Ability, type TrainKind } from './tables';
import * as F from './formulas';
import { changes, dayOf, derive, mine, type Derived } from './hero';
import { analyse, giftOf, partDice, partText, sealMode, spellLine, type Gift } from './spell';
import { d20, roll, signed, type D20, type Edge, type Rolled } from './dice';

export type Line = Pick<Entry, 'kind' | 'text'>;
export interface Done { hero: Hero; log: Line[] }
const line = (kind: LogKind, text: string): Line => ({ kind, text });
const copy = <T>(v: T): T => structuredClone(v);
export class RuleError extends Error { constructor(m: string) { super(m); this.name = 'RuleError'; } }
const stop = (m: string): never => { throw new RuleError(m); };
export const d20Text = (r: D20) => (r.edge === 'none' ? `к20: ${r.kept}` : `${r.edge === 'adv' ? 'перевага' : 'перешкода'} ${r.dice.join(' і ')} → ${r.kept}`);
const grow = (h: Hero, text: string) => { h.growth.push({ at: Date.now(), time: h.time, text }); };

/* ---------- Ресурси ---------- */
/** Поточні запаси не вищі за максимум: потрібно після зміни СТА чи спорядження. Поповнення не відбувається. */
export function clamp(h: Hero): Hero {
  const d = derive(h);
  h.hp = Math.min(h.hp, d.hpMax);
  h.pools = h.pools.map((p, i) => ({ ...p, now: Math.min(p.now, d.mana.pools[i].max) }));
  return h;
}
function endEffect(h: Hero, e: Effect) {
  h.effects = h.effects.filter((x) => x.id !== e.id);
  // Зовнішня печать скінчилася: залишок мани в предметі розсіюється.
  const box = e.item ? h.items.find((i) => i.id === e.item) : null;
  if (box?.artifact) box.artifact.mana = 0;
}
function dropConcentration(h: Hero, log: Line[], why: string) {
  const lost = h.effects.filter(mine);
  lost.forEach((e) => endEffect(h, e));
  if (lost.length) log.push(line('conc', `${why}. Завершено: ${lost.map((e) => e.name).join(', ')}.`));
}
/** Наслідки нестачі ЗД, ЖЕ чи мани для свідомості й підтримання. */
function settle(h: Hero, log: Line[]) {
  const d = derive(h);
  if (d.dead) { if (h.diedAt === null) { h.diedAt = h.time; log.push(line('soul', 'ЖЕ вичерпано: тіло померло. Душа лишається в ньому 15 хвилин.')); } }
  else if (d.mana.max > 0 && d.mana.now <= 0 && !h.drained) { h.drained = true; log.push(line('resource', 'Мана вичерпана: персонаж знепритомнів.')); }
  else if (h.drained && h.hp > 0 && h.soul > 0 && d.mana.now >= F.wakeMana(d.mana.max)) { h.drained = false; log.push(line('resource', 'Мани досить, щоб прийти до тями.')); }
  if (derive(h).out) dropConcentration(h, log, 'Підтримання втрачено');
}
export function heal(hero: Hero, amount: number, from = 'Лікування'): Done {
  const h = copy(hero), d = derive(h), log: Line[] = [];
  if (d.dead) stop('Мертвому звичайне лікування не допоможе.');
  const was = h.hp; h.hp = F.fill(h.hp, d.hpMax, Math.max(0, Math.floor(amount)));
  if (h.hp > 0) h.stable = false;
  if (h.hp >= d.hpMax) h.hpRest = 0;
  log.push(line('resource', `${from}: +${h.hp - was} ЗД (${h.hp}/${d.hpMax}).`)); settle(h, log);
  return { hero: h, log };
}
export function gainMana(hero: Hero, amount: number, pool = 0, from = 'Мана'): Done {
  const h = copy(hero), d = derive(h), log: Line[] = [];
  if (d.dead) stop('Мертвий персонаж не відновлює ману.');
  const p = h.pools[pool] || stop('Такого запасу немає.'), max = d.mana.pools[pool].max, was = p.now;
  p.now = F.fill(p.now, max, Math.max(0, Math.floor(amount))); if (p.now >= max) p.rest = 0;
  log.push(line('resource', `${from}: +${p.now - was} МН, ${ELEMENTS[p.element].name} (${p.now}/${max}).`)); settle(h, log);
  return { hero: h, log };
}
export function spendMana(hero: Hero, amount: number, pool = 0, why = 'Витрата мани'): Done {
  const h = copy(hero), d = derive(h), log: Line[] = [], p = h.pools[pool] || stop('Такого запасу немає.');
  if (amount > d.mana.pools[pool].free) stop(`Доступно лише ${d.mana.pools[pool].free} МН.`);
  p.now -= Math.max(0, Math.ceil(amount));
  log.push(line('resource', `${why}: −${Math.ceil(amount)} МН, ${ELEMENTS[p.element].name} (${p.now}/${d.mana.pools[pool].max}).`)); settle(h, log);
  return { hero: h, log };
}
export function changeSoul(hero: Hero, points: number, why: string): Done {
  const h = copy(hero), log: Line[] = [], was = h.soul;
  if (h.soul <= 0 && points > 0) stop('ЖЕ мертвого повертає лише воскресіння.');
  h.soul = points < 0 ? Math.round(Math.max(0, h.soul - F.lossRound(-points)) * 10) / 10 : Math.round(Math.min(100, h.soul + F.gainRound(points)) * 10) / 10;
  log.push(line('soul', `${why}: ЖЕ ${was}% → ${h.soul}%.`)); settle(h, log);
  return { hero: h, log };
}

export interface Blow { type: string; amount: number }
export interface Struck extends Done { body: number; absorbed: number; after: { type: string; raw: number; k: number; got: number }[]; lost: number; check: null | { dc: number; roll: D20; rows: { name: string; total: number; kept: boolean }[] } }
/** Опори → бар’єр → ЗД → ЖЕ → одна перевірка концентрації на весь випадок шкоди. */
export function takeDamage(hero: Hero, blows: Blow[], o: { edge?: Edge; given?: number[]; why?: string } = {}): Struck {
  const h = copy(hero), d = derive(h), log: Line[] = [];
  if (d.dead) stop('Персонаж уже мертвий.');
  const after = blows.filter((b) => b.amount > 0).map((b) => { const k = F.guardOf(h.guards[b.type] ? [h.guards[b.type]] : []); return { type: b.type, raw: b.amount, k, got: F.afterGuard(b.amount, k) }; });
  let left = after.reduce((a, b) => a + b.got, 0), absorbed = 0;
  for (const e of [...h.effects]) {
    if (!e.onMe || !e.barrier || !left) continue;
    const take = Math.min(e.barrier, left); left -= take; absorbed += take; e.barrier -= take;
    if (!e.barrier) { endEffect(h, e); log.push(line('fight', `Бар’єр «${e.name}» вичерпано.`)); }
  }
  const body = left, hit = F.hurt(Math.min(h.hp, d.hpMax), d.hpMax, h.soul, body);
  h.hp = hit.hp; h.soul = hit.soul;
  if (body && h.stable) { h.stable = false; if (h.hp <= 0) log.push(line('fight', 'Нова шкода скасувала стабілізацію.')); }
  const parts = after.map((a) => `${a.raw} ${DAMAGE[a.type].toLocaleLowerCase('uk')}${a.k === 1 ? '' : ` (×${String(a.k).replace('.', ',')} → ${a.got})`}`).join(' + ') || '0';
  log.unshift(line('fight', `${o.why || 'Отримано шкоду'}: ${parts}${absorbed ? `; бар’єр поглинув ${absorbed}` : ''}. Тілу ${body}: ЗД ${h.hp}/${d.hpMax}${hit.lost ? `, ЖЕ −${hit.lost}, лишилося ${h.soul}%` : ''}.`));
  const held = h.effects.filter(mine);
  let check: Struck['check'] = null;
  if (body > 0 && held.length && !derive(h).out) {
    // Штраф — чинний після удару; стан мани удар не змінює.
    const dc = F.concentrationDc(body), r = d20(o.edge, o.given), pen = derive(h).magic;
    const rows = held.map((e) => ({ e, name: e.name, total: r.kept + e.mk + pen, kept: r.kept + e.mk + pen >= dc }));
    rows.filter((x) => !x.kept).forEach((x) => endEffect(h, x.e));
    check = { dc, roll: r, rows: rows.map(({ name, total, kept }) => ({ name, total, kept })) };
    log.push(line('conc', `Концентрація, СК ${dc}, ${d20Text(r)}: ${rows.map((x) => `${x.name} ${x.total} — ${x.kept ? 'втримано' : 'втрачено'}`).join('; ')}.`));
  }
  settle(h, log);
  return { hero: h, log, body, absorbed, after, lost: hit.lost, check };
}
export function stabilise(hero: Hero, how: string): Done {
  const h = copy(hero); if (derive(h).dead) stop('Персонаж уже мертвий.'); if (h.hp > 0) stop('Стабілізація потрібна лише при 0 ЗД.');
  h.stable = true; return { hero: h, log: [line('soul', `${how}: вмирання припинено, ЗД і ЖЕ не змінилися.`)] };
}
/** Повернення з мертвих: ЗД 1, ЖЕ 10%, мана — яка була. */
export function revive(hero: Hero, how: string): Done {
  const h = copy(hero); if (!derive(h).dead) stop('Персонаж живий.');
  h.hp = 1; h.soul = 10; h.diedAt = null; h.stable = false; const log = [line('soul', `${how}: 1 ЗД, 10% ЖЕ.`)]; settle(h, log);
  return { hero: h, log };
}

/* ---------- Раунди та час ---------- */
const tick = (h: Hero, rounds: number, log: Line[]) => {
  for (const e of [...h.effects]) { if (e.rounds === null) continue; e.rounds -= rounds; if (e.rounds <= 0) { endEffect(h, e); log.push(line(e.conc ? 'conc' : 'fight', `«${e.name}» завершилося.`)); } }
  for (const c of [...h.charges]) { if (c.rounds === null) continue; c.rounds -= rounds; if (c.rounds <= 0) { h.charges = h.charges.filter((x) => x.id !== c.id); log.push(line('spell', `Заряд «${c.name}» розсіявся.`)); } }
};
/** Початок власного ходу: реакція повертається, раунд минає для тривалих ефектів. */
export function startTurn(hero: Hero): Done {
  const h = copy(hero), log: Line[] = [];
  if (h.turn.round) tick(h, 1, log);
  h.turn = { round: h.turn.round + 1, main: false, bonus: false, reaction: false, special: false };
  h.time += h.turn.round > 1 ? F.roundSeconds(1) / 3600 : 0;
  log.unshift(line('fight', `Раунд ${h.turn.round}.`));
  return { hero: h, log };
}
export function endTurn(hero: Hero): Done {
  const h = copy(hero), log: Line[] = [];
  if (derive(h).dying) { const was = h.soul; h.soul = F.bleed(h.soul); log.push(line('soul', `Вмирання: ЖЕ ${was}% → ${h.soul}%.`)); settle(h, log); }
  return { hero: h, log };
}
export function endFight(hero: Hero): Done { const h = copy(hero); h.turn = { round: 0, main: false, bonus: false, reaction: false, special: false }; return { hero: h, log: [line('fight', 'Бій завершено.')] }; }
/** ЗД відновлюються лише під час відпочинку, мана — завжди. Дробове не губиться. */
export function passTime(hero: Hero, hours: number, o: { rest: boolean; label?: string; quiet?: boolean }): Done {
  const h = copy(hero), d = derive(h), log: Line[] = [], got: string[] = [];
  if (!(hours > 0)) stop('Вкажіть, скільки часу минуло.');
  if (d.dying) stop('Персонаж вмирає: спершу стабілізуйте його або рахуйте час раундами.');
  if (!d.dead) {
    if (o.rest && h.hp < d.hpMax) { const g = F.gather(F.hpPerRest(d.hpMax, hours), h.hpRest), was = h.hp; h.hp = F.fill(h.hp, d.hpMax, g.whole); h.hpRest = h.hp >= d.hpMax ? 0 : g.rest; if (h.hp > was) got.push(`+${h.hp - was} ЗД`); if (h.hp > 0) h.stable = false; }
    h.pools.forEach((p, i) => { const max = d.mana.pools[i].max, g = F.gather(F.manaPerRest(max, hours, d.emotion, h.km), p.rest), was = p.now; p.now = F.fill(p.now, max, g.whole); p.rest = p.now >= max ? 0 : g.rest; if (p.now > was) got.push(`+${p.now - was} МН${h.pools.length > 1 ? ` (${ELEMENTS[p.element].name})` : ''}`); });
  }
  tick(h, Math.round(hours * 600), log);
  h.time = Math.round((h.time + hours) * 1e4) / 1e4;
  if (!o.quiet || got.length) log.unshift(line('rest', `${o.label || (o.rest ? 'Відпочинок' : 'Минув час')}: ${String(hours).replace('.', ',')} год. ${got.length ? got.join(', ') : 'Ресурси не змінилися'}.`));
  settle(h, log);
  return { hero: h, log };
}

/* ---------- Перевірки ---------- */
export interface Check { roll: D20; bonus: number; total: number; dc: number | null; ok: boolean | null; parts: string }
export function check(parts: [string, number][], dc: number | null, edge: Edge = 'none', given: number[] = []): Check {
  const r = d20(edge, given), bonus = parts.reduce((a, [, n]) => a + n, 0), total = r.kept + bonus;
  return { roll: r, bonus, total, dc, ok: dc === null ? null : total >= dc, parts: parts.filter(([, n]) => n).map(([t, n]) => `${t} ${signed(n)}`).join(', ') };
}
export const checkLine = (name: string, c: Check): Line => line('dice', `${name}: ${d20Text(c.roll)}${c.parts ? ` (${c.parts})` : ''} = ${c.total}${c.dc === null ? '' : ` проти СК ${c.dc} — ${c.ok ? 'успіх' : 'провал'}`}.`);
/** №34 */ export function skillParts(d: Derived, key: string, extra = 0): [string, number][] {
  const s = d.skills.find((x) => x.key === key)!, a = SKILLS[key].ability;
  return [[STATS[a].short, d.mods[a]], ['майстерність', s.rank], ['професія', s.job], ['інше', s.bonus - d.mods[a] - s.rank - s.job + extra], ['стан', s.total - s.bonus]];
}
export const abilityParts = (d: Derived, a: Ability | 'wil', extra = 0): [string, number][] => [[STATS[a].short, a === 'wil' ? d.will ?? 0 : d.mods[a]], ['стан', ['str', 'dex', 'con'].includes(a) ? d.phys : 0], ['інше', extra]];
/** №35 */ export const controlParts = (d: Derived, mk: number, extra = 0): [string, number][] => [['МК', mk], ['стан', d.magic], ['інше', extra]];
/** №55 */ export const toolParts = (h: Hero, key: string, extra = 0): [string, number][] => [[`майстерність: ${TOOLS[key]?.name || key}`, h.tools[key]?.rank || 0], ['інше', extra]];

/* ---------- Закляття ---------- */
export interface CastOptions {
  channel: string; prepared: boolean; /** Майстер вимагає перевірку: складна форма, несприятливі умови. */ hard?: boolean; /** Великий тупий провідник або щит Танка. */ big?: boolean;
  outside?: number; outsideFrom?: string; /** Спершу зовнішня мана чи своя — порядок визначають до кидка. */ insideFirst?: boolean; put?: number; /** Злиття Воїна. */ fuse?: boolean; /** Удар зненацька Асасина: ціль не усвідомлювала загрози. */ ambush?: boolean; /** Яку дію ходу витрачено. */ action?: 'main' | 'bonus' | 'reaction'; onMe?: boolean; target?: string; vessel?: string;
}
export interface Plan { spell: Known; o: CastOptions; cost: number; dc: number; load: F.Load; mk: number; resist: number; needCheck: boolean; why: string[]; errors: string[]; warnings: string[]; conc: boolean; rounds: number; pool: number; inside: number; gift: Gift; bonus: number; defences: string[] }
export function plan(h: Hero, d: Derived, spell: Known, o: CastOptions): Plan {
  const a = analyse(spell), errors = [...a.errors], warnings = [...a.warnings], why: string[] = [], load = F.loadOf(a.cost, d.safe), ch = d.channels.find((c) => c.key === o.channel);
  const pool = h.pools.findIndex((p) => p.element === spell.element), mk = ch?.mk ?? 0, outside = Math.max(0, Math.min(a.cost, Math.floor(o.outside || 0))), put = sealMode(spell) === 'outer' ? Math.max(0, Math.floor(o.put || 0)) : 0;
  if (d.out) errors.push(`Персонаж ${d.out}.`);
  if (!ch || !ch.rank) errors.push('Цей канал ще не опановано.');
  if (pool < 0) errors.push(`Елемент «${ELEMENTS[spell.element].name}» персонажеві недоступний.`);
  if (load === 'impossible') errors.push(`Ціна ${a.cost} МН понад подвійний ІНТ (${d.safe * 2}): закляття недоступне.`);
  const inside = a.cost - outside + put, free = pool < 0 ? 0 : d.mana.pools[pool].free;
  if (pool >= 0 && inside > free) errors.push(`Бракує мани: потрібно ${inside} МН, доступно ${free}.`);
  const gift = giftOf(h.klass, !!ch?.natural, o.channel, o.big);
  if (a.conc && d.conc.used >= d.conc.max) errors.push(`Усі концентрації зайняті (${d.conc.used}/${d.conc.max}): спершу припиніть одну.`);
  const seal = spell.parts.find((p) => p.fn === 'seal');
  if (seal?.mode === 'outer') { if (put > F.sealLimit(seal.power, gift.seal)) errors.push(`Вклад не більший за місткість: ${F.sealLimit(seal.power, gift.seal)} МН.`); if (!put) warnings.push('Вкажіть, скільки мани вкладаєте в предмет.'); if (!o.vessel) errors.push('Оберіть предмет, який триматиме ману.'); }
  if (o.fuse) {
    if (h.klass !== 'warrior' || !ch?.natural) errors.push('Злиття — здібність Воїна через природжений канал.');
    const hit = spell.parts.filter((p) => p.fn === 'destroy');
    if (hit.reduce((n, p) => n + p.power, 0) > 2 || hit.some((p) => p.times > 1) || (hit.length && spell.area !== 'one')) errors.push('Злиття: руйнування не більше П2, одна ціль, без повторів.');
    if (h.turn.round && h.turn.special) warnings.push('Злиття вже використано цього ходу.');
  }
  if (o.ambush) {
    if (h.klass !== 'assassin' || !ch?.natural) errors.push('Удар зненацька — здібність Асасина через природжений канал.');
    if (spell.area !== 'one' || !spell.parts.some((p) => p.fn === 'destroy')) errors.push('Удар зненацька: лише одноцільове руйнування.');
    if (h.turn.round && h.turn.special) warnings.push('Удар зненацька вже використано цього раунду.');
  }
  const freeMage = h.klass === 'mage' && !!ch?.natural && load === 'safe' && !o.hard;
  if (load === 'overload') why.push('перевантаження');
  if (o.hard) why.push('рішення майстра');
  if (!o.prepared && !freeMage) why.push('закляття не підготовлене');
  const act = o.action || 'main';
  if (h.turn.round && h.turn[act]) warnings.push({ main: 'Основну дію', bonus: 'Бонусну дію', reaction: 'Реакцію' }[act] + ' цього ходу вже витрачено.');
  return { spell, o: { ...o, outside, put }, cost: a.cost, dc: F.createDc(a.cost, load === 'overload'), load, mk, resist: F.resistDc(mk), needCheck: why.length > 0, why, errors: [...new Set(errors)], warnings, conc: a.conc, rounds: a.rounds, pool, inside, gift, bonus: mk + d.magic, defences: a.defences };
}
export interface EffectRoll { text: string; rolled: Rolled | null }
export interface Casted extends Done { ok: boolean; creation: Check | null; paid: number; effects: EffectRoll[]; recoil: number; attack: Check | null; crit: boolean; miss: boolean; /** Закляття виконано частково: мана скінчилася на ньому. */ drained: boolean }
/** attack: КБ цілі або null, коли влучання вирішує майстер; flat — магічні кубики не подвоюються (злиття, заряд). */
export function cast(hero: Hero, p: Plan, o: { given?: number[]; edge?: Edge; /** Інший модифікатор від майстра. */ extra?: number; attack?: { ac: number | null; edge?: Edge; given?: number[]; extra?: number } | null; flat?: boolean; weaponHit?: { crit: boolean; miss: boolean } } = {}): Casted {
  if (p.errors.length) stop(p.errors[0]);
  const h = copy(hero), log: Line[] = [], d = derive(h), creation = p.needCheck ? check(controlParts(d, p.mk, o.extra), p.dc, o.edge, o.given) : null, ok = !creation || !!creation.ok, name = `«${p.spell.name || 'Без назви'}»`;
  const pay = (sum: number) => {
    const outside = p.o.outside || 0, fromOut = p.o.insideFirst ? Math.max(0, sum - (p.cost - outside)) : Math.min(outside, sum);
    h.pools[p.pool].now -= sum - fromOut;
    const box = p.o.outsideFrom ? h.items.find((i) => i.id === p.o.outsideFrom) : null;
    if (box?.artifact) { if (box.artifact.mana < fromOut) stop('У вмістилищі менше мани.'); box.artifact.mana -= fromOut; }
    return fromOut ? `${sum - fromOut} своїх і ${fromOut} зовнішніх МН` : `${sum} МН`;
  };
  if (h.turn.round) { h.turn[p.o.action || 'main'] = true; if (p.o.fuse || p.o.ambush) h.turn.special = true; }
  if (creation) log.push(checkLine(`Створення ${name}`, creation));
  if (!ok) {
    const over = p.load === 'overload', lose = F.failCost(p.cost, over), text = pay(lose), recoil = over ? F.excess(p.cost, d.safe) : 0;
    log.push(line('spell', `${name} не вдалося: витрачено ${text}${recoil ? `, віддача ${recoil} шкоди` : ''}.`));
    let next: Done = { hero: h, log };
    settle(h, log);
    if (recoil) { const hit = takeDamage(h, [{ type: recoilType(p.spell), amount: recoil }], { why: 'Магічна віддача' }); next = { hero: hit.hero, log: [...log, ...hit.log] }; }
    return { ...next, ok: false, creation, paid: lose, effects: [], recoil, attack: null, crit: false, miss: false, drained: false };
  }
  const paidText = pay(p.cost);
  if (p.o.put) h.pools[p.pool].now -= p.o.put;
  log.push(line('spell', `${name}: ${paidText}${p.o.put ? ` і ${p.o.put} МН вкладу` : ''}${p.o.target ? `, ціль: ${p.o.target}` : ''}. ${spellLine(p.spell, p.gift)}.`));
  // Влучання: природна 20 і 1 особливі лише для атак.
  let attack: Check | null = null, crit = false, miss = false;
  if (o.weaponHit) ({ crit, miss } = { crit: false, miss: o.weaponHit.miss });
  else if (o.attack && p.defences.includes('attack')) {
    attack = check(controlParts(d, p.mk, o.attack.extra), o.attack.ac, o.attack.edge, o.attack.given);
    crit = attack.roll.kept === 20; miss = attack.roll.kept === 1 || (!crit && attack.ok === false);
    if (attack.dc !== null) attack.ok = !miss;
    log.push(line('dice', `Влучання ${name}: ${d20Text(attack.roll)} ${signed(attack.bonus)} = ${attack.total}${attack.dc === null ? '' : ` проти КБ ${attack.dc}`}${crit ? ' — природна 20' : attack.roll.kept === 1 ? ' — природна 1, промах' : attack.dc === null ? '' : miss ? ' — промах' : ' — влучання'}.`));
  }
  const effects: EffectRoll[] = [];
  let barrier = 0, creatureOf: Effect['creature'] = null;
  for (const part of p.spell.parts) {
    const dice = partDice(part, p.gift), hits = part.fn === 'destroy' && !AREA_SAFE(p) && miss;
    if (hits) { effects.push({ text: `${FUNCTIONS[part.fn].name}: промах`, rolled: null }); continue; }
    if (!dice) { effects.push({ text: `${FUNCTIONS[part.fn].name}: ${partText(part, p.gift)}`, rolled: null }); if (part.fn === 'summon') { const c = F.creature(part.power, p.gift.summon); creatureOf = { hp: c.hp, hpMax: c.hp, ac: c.ac, attack: c.attack, damage: c.damage }; } continue; }
    const r = roll(dice, part.fn === 'destroy' && crit && !o.flat);
    if (part.fn === 'ward') barrier += r.total;
    effects.push({ text: `${FUNCTIONS[part.fn].name}${part.fn === 'destroy' ? `, ${DAMAGE[part.damage].toLocaleLowerCase('uk')}` : ''}${part.times > 1 ? ` (перше з ${part.times} спрацювань)` : ''}`, rolled: r });
  }
  if (p.o.ambush && !miss) effects.push({ text: 'Удар зненацька', rolled: roll('1к6') });
  if (effects.some((e) => e.rolled)) log.push(line('dice', `${name}: ${effects.filter((e) => e.rolled).map((e) => `${e.text} ${e.rolled!.text} = ${e.rolled!.total}`).join('; ')}.`));
  const own = { channel: p.o.channel, mk: p.mk, dc: p.defences.some((x) => ['wil', 'dex', 'str'].includes(x)) ? p.resist : 0, defence: p.defences.find((x) => x !== 'attack') || '', rounds: p.rounds || null, until: '', note: spellLine(p.spell, p.gift), target: p.o.target || (p.o.onMe ? 'на себе' : '') };
  const seal = p.spell.parts.find((x) => x.fn === 'seal');
  if (seal?.mode === 'outer') {
    h.effects.filter((e) => e.mine && e.item).forEach((e) => endEffect(h, e));
    const box = h.items.find((i) => i.id === p.o.vessel) || stop('Предмета для печаті немає.');
    box.artifact = { ...(box.artifact || BLANK_BOX()), mana: p.o.put || 0, manaMax: F.sealLimit(seal.power, p.gift.seal), element: p.spell.element };
    h.effects.push({ ...BLANK(), ...own, id: newKey(), name: p.spell.name || 'Зовнішня печать', mine: true, conc: p.conc, item: box.id, target: box.name });
  } else if (p.conc) {
    h.effects.push({ ...BLANK(), ...own, id: newKey(), name: p.spell.name || 'Закляття', mine: true, conc: true, onMe: !!p.o.onMe, barrier, creature: creatureOf });
    log.push(line('conc', `Підтримує ${name}${p.rounds ? `, раундів: ${p.rounds}` : ''}.`));
  }
  settle(h, log);
  return { hero: h, log, ok: true, creation, paid: p.cost, effects, recoil: 0, attack, crit, miss, drained: h.drained && !hero.drained };
}
const AREA_SAFE = (p: Plan) => !p.defences.includes('attack');
const recoilType = (s: Known) => s.parts.find((p) => p.fn === 'destroy')?.damage || 'blunt';
export const BLANK = (): Effect => ({ id: '', name: '', mine: true, onMe: false, target: '', conc: false, channel: '', mk: 0, dc: 0, defence: '', rounds: null, until: '', barrier: 0, sealed: 0, pool: 0, item: '', creature: null, note: '' });
export const BLANK_BOX = (): NonNullable<Owned['artifact']> => ({ base: '', materials: '', maker: '', mk: 0, mana: 0, manaMax: 0, element: '', source: '', activator: 'Ручна', trigger: '', rate: '', alone: false, works: [], limits: '' });
export function endOne(hero: Hero, effectId: string, why = 'припинено'): Done { const h = copy(hero), e = h.effects.find((x) => x.id === effectId); if (!e) return { hero, log: [] }; endEffect(h, e); return { hero: h, log: [line(e.conc ? 'conc' : 'fight', `«${e.name}» ${why}.`)] }; }
/** Вкладення Стрільця: ефект оплачено зараз, спрацює згодом. */
export function charge(hero: Hero, p: Plan, holder: string, o: { given?: number[]; edge?: Edge; extra?: number } = {}): Casted {
  const d = derive(hero);
  if (hero.klass !== 'archer' || p.o.channel !== 'infusion') stop('Заряди накопичує Стрілець через вкладення.');
  if (!p.spell.parts.some((x) => x.fn === 'enchant')) stop('Для заряду додайте до закляття зачарування (+2 МН).');
  if (hero.charges.length >= d.charges) stop(`Заряджено найбільше можливе: ${d.charges}. Звільніть один заряд.`);
  // Заряд не займає концентрації, доки не спрацює, тож ліміт концентрацій його не стримує.
  const errors = p.errors.filter((e) => !e.startsWith('Усі концентрації')), res = cast(hero, { ...p, errors, conc: false }, o);
  if (!res.ok) return res;
  res.hero.charges.push({ id: newKey(), name: p.spell.name || 'Заряд', spell: p.spell, holder, rounds: p.rounds || null });
  res.log = [...res.log.filter((l) => l.kind !== 'dice' || l.text.startsWith('Створення')), line('spell', `Заряд «${p.spell.name}» вкладено: ${holder || 'предмет'} (${res.hero.charges.length}/${d.charges}).`)];
  return { ...res, effects: [] };
}
/** Заряд спрацював: мана вже сплачена; тривалий ефект тепер потребує концентрації. */
export function discharge(hero: Hero, chargeId: string, hit: boolean): Done & { effects: EffectRoll[] } {
  const h = copy(hero), c = h.charges.find((x) => x.id === chargeId) || stop('Заряду немає.'), log: Line[] = [], d = derive(h), a = analyse(c.spell), g = giftOf(h.klass, true, 'infusion');
  h.charges = h.charges.filter((x) => x.id !== chargeId);
  if (!hit) return { hero: h, log: [line('spell', `Заряд «${c.name}» втрачено: промах.`)], effects: [] };
  const effects = c.spell.parts.filter((p) => p.fn !== 'enchant').map((p) => ({ text: `${FUNCTIONS[p.fn].name}: ${partText(p, g)}`, rolled: partDice(p, g) ? roll(partDice(p, g)) : null })), lasting = c.spell.parts.some((p) => ['ward', 'control', 'summon', 'create', 'transform', 'support'].includes(p.fn) || (p.fn === 'seal' && p.mode === 'inner'));
  log.push(line('spell', `Спрацював заряд «${c.name}»${effects.some((e) => e.rolled) ? `: ${effects.filter((e) => e.rolled).map((e) => `${e.rolled!.text} = ${e.rolled!.total}`).join(', ')}` : ''}.`));
  if (lasting && a.conc) {
    const mk = d.channels.find((x) => x.key === 'infusion')!.mk;
    if (d.conc.used >= d.conc.max) log.push(line('conc', 'Вільної концентрації немає: тривалий ефект не втримується.'));
    else h.effects.push({ ...BLANK(), id: newKey(), name: c.name, conc: true, channel: 'infusion', mk, dc: F.resistDc(mk), rounds: c.rounds, barrier: effects.filter((_, i) => c.spell.parts.filter((p) => p.fn !== 'enchant')[i].fn === 'ward').reduce((n, e) => n + (e.rolled?.total || 0), 0), note: spellLine(c.spell, g) });
  }
  return { hero: h, log, effects };
}
/** Очищення Цілителя й Пригнічення Оракула: стала ціна, без комірки та перевірки створення. */
export function perkCost(hero: Hero, perk: 'cleanse' | 'suppress' | 'resonance', channel: string, pool = 0): Done {
  const need = { cleanse: ['healer', 3, 'Очищення'], suppress: ['oracle', 6, 'Пригнічення'], resonance: ['bard', 2, 'Контррезонанс'] } as const, [klass, cost, name] = need[perk], d = derive(hero), c = d.channels.find((x) => x.key === channel);
  if (d.out) stop(`Персонаж ${d.out}.`);
  if (hero.klass !== klass || !c?.natural) stop(`${name} доступне лише природженим каналом свого класу.`);
  if (perk === 'suppress' && d.conc.used >= d.conc.max) stop('Вільної концентрації немає.');
  const r = spendMana(hero, cost, pool, name), h = r.hero;
  if (h.turn.round) { if (perk === 'resonance') h.turn.reaction = true; else h.turn.main = true; }
  return r;
}

/* ---------- Навчання й розвиток ---------- */
export function startStudy(hero: Hero, spell: Known, dc: number, hours: number): Done {
  const h = copy(hero); h.studies.push({ id: newKey(), spell: { ...copy(spell), id: spell.id || newKey(), prepared: false }, dc, hours, tries: 0 });
  return { hero: h, log: [line('growth', `Почав вивчати «${spell.name}»: СК ${dc}, ${hours} год.`)] };
}
/** №52, №53: перша спроба — після повного часу, кожна наступна — ще пів часу. */
export function tryStudy(hero: Hero, studyId: string, o: { edge?: Edge; given?: number[]; extra?: number } = {}): Done & { check: Check } {
  const s = hero.studies.find((x) => x.id === studyId) || stop('Такого навчання немає.');
  const spent = passTime(hero, s.tries ? s.hours / 2 : s.hours, { rest: false, label: `Навчання «${s.spell.name}»` }), h = spent.hero, d = derive(h);
  const c = check([[STATS.int.short, d.mods.int], ['магічна теорія', h.skills.theory?.rank || 0], ['інше', o.extra || 0]], s.dc, o.edge, o.given), log = [...spent.log, checkLine(`Навчання «${s.spell.name}»`, c)];
  if (c.ok) { h.studies = h.studies.filter((x) => x.id !== studyId); h.spells.push({ ...s.spell, prepared: false }); grow(h, `Вивчено закляття «${s.spell.name}»`); log.push(line('growth', `Закляття «${s.spell.name}» вивчено.`)); }
  else h.studies.find((x) => x.id === studyId)!.tries++;
  return { hero: h, log, check: c };
}
export function prepare(hero: Hero, ids: string[], timed = true): Done {
  const d = derive(hero); if (ids.length > d.slots) stop(`Комірок лише ${d.slots}.`);
  const spent = timed ? passTime(hero, 1 / 6, { rest: false, quiet: true }) : { hero: copy(hero), log: [] as Line[] };
  spent.hero.spells = spent.hero.spells.map((s) => ({ ...s, prepared: ids.includes(s.id) }));
  return { hero: spent.hero, log: [...spent.log, line('spell', `Підготовлено: ${spent.hero.spells.filter((s) => s.prepared).map((s) => s.name).join(', ') || 'нічого'}.`)] };
}
/** Новий ДОС: автоматична частка розходиться одразу, керована чекає на рішення гравця. */
export function gainXp(hero: Hero, amount: number, why = ''): Done & { free: number; auto: number } {
  const h = copy(hero), was = F.levelOf(h.xp.total), free = F.guided(amount, h.wil), auto = amount - free, s = F.spread(auto, h.xp.turn);
  if (!(amount > 0)) stop('ДОС має бути більшим за нуль.');
  h.xp.total += amount; h.xp.free += free; h.xp.turn = s.turn;
  for (const a of ABILITIES) h.xp.bank[a] += s.each[a];
  const now = F.levelOf(h.xp.total), log = [line('xp', `+${amount} ДОС${why ? `: ${why}` : ''}. Керовано ${free}, автоматично ${auto}. Загалом ${h.xp.total}.`)];
  if (now > was) { log.push(line('growth', `Рівень ${was} → ${now}.`)); grow(h, `Рівень ${now}`); }
  return { hero: h, log, free, auto };
}
export function allocate(hero: Hero, split: Partial<Record<Ability, number>>): Done {
  const h = copy(hero), sum = ABILITIES.reduce((n, a) => n + (split[a] || 0), 0);
  if (sum <= 0 || sum > h.xp.free || ABILITIES.some((a) => (split[a] || 0) < 0 || !Number.isInteger(split[a] || 0))) stop(`Можна розподілити від 1 до ${h.xp.free} ДОС.`);
  for (const a of ABILITIES) h.xp.bank[a] += split[a] || 0;
  h.xp.free -= sum;
  return { hero: h, log: [line('xp', `Розподілено ${sum} ДОС: ${ABILITIES.filter((a) => split[a]).map((a) => `${STATS[a].short} ${split[a]}`).join(', ')}.`)] };
}
export function raise(hero: Hero, a: Ability, steps = 1): Done {
  const h = copy(hero), cost = F.raiseMany(h.ab[a], steps);
  if (h.xp.bank[a] < cost) stop(`Потрібно ${cost} ДОС, накопичено ${h.xp.bank[a]}.`);
  const was = h.ab[a]; h.xp.bank[a] -= cost; h.ab[a] += steps; grow(h, `${STATS[a].name} ${was} → ${h.ab[a]}`); clamp(h);
  return { hero: h, log: [line('growth', `${STATS[a].name} ${was} → ${h.ab[a]} за ${cost} ДОС. ${changes(hero, h).slice(1).map((c) => `${c.name}: ${c.was} → ${c.now}`).join('; ')}.`)] };
}
export function gainWill(hero: Hero, why: string): Done {
  const h = copy(hero); if (h.wil === null) stop('У цієї істоти немає волі.'); if (!why.trim()) stop('Назвіть потрясіння, погоджене з майстром.');
  h.wil!++; grow(h, `Воля ${h.wil}: ${why}`); return { hero: h, log: [line('growth', `Воля ${h.wil! - 1} → ${h.wil}: ${why}.`)] };
}
export const trainName = (kind: TrainKind, key: string) => (kind === 'skills' ? SKILLS[key]?.name : kind === 'channels' ? CHANNELS[key]?.name : kind === 'tools' ? TOOLS[key]?.name : WEAPONS[key]?.name) || key;
/** practice — 4 години вправ; інакше відмітку дає пригода. force — майстер дозволив другу за добу. */
export function addMark(hero: Hero, kind: TrainKind, key: string, o: { practice: boolean; force?: boolean }): Done {
  const t = hero[kind][key] || { rank: 0, marks: 0, day: -1 }, today = dayOf(hero.time);
  if (t.rank >= MAX_RANK[kind]) stop('Найвищий ступінь уже досягнуто.');
  if (t.day === today && !o.force) stop('Сьогодні відмітку в цій категорії вже отримано: лише одна на ігрову добу.');
  const spent = o.practice ? passTime(hero, MARK_HOURS, { rest: false, label: `Практика: ${trainName(kind, key)}` }) : { hero: copy(hero), log: [] as Line[] };
  spent.hero[kind][key] = { ...t, marks: t.marks + 1, day: today };
  return { hero: spent.hero, log: [...spent.log, line('growth', `Відмітка: ${trainName(kind, key)} (${t.marks + 1} з ${F.marksFor(t.rank + 1)}).`)] };
}
export function rankUp(hero: Hero, kind: TrainKind, key: string): Done {
  const h = copy(hero), t = h[kind][key], need = F.marksFor((t?.rank || 0) + 1);
  if (!t || t.rank >= MAX_RANK[kind]) return stop('Підвищити неможливо.');
  if (t.marks < need) stop(`Потрібно відміток: ${need}, є ${t.marks}.`);
  h[kind][key] = { ...t, marks: t.marks - need, rank: t.rank + 1 }; const text = `${trainName(kind, key)}: ${RANKS[t.rank]} → ${RANKS[t.rank + 1]}`; grow(h, text);
  return { hero: h, log: [line('growth', `${text} (${signed(t.rank + 1)}).`)] };
}
/** Пілон: другий елемент, запаси діляться навпіл, максимум не росте. */
export function absorbPylon(hero: Hero, element: string): Done {
  const h = copy(hero), d = derive(h);
  if (h.creature) stop('Монстри не поглинають пілони.');
  if (ELEMENTS[element].main) stop('Першорядні пілони не існують або недоступні.');
  if (h.pools.some((p) => p.element === element)) stop('Цей елемент уже відомий: запас не зміниться.');
  if (h.pools.length >= 2) stop('Третій елемент руйнує душу філівіна.');
  const [a, b] = F.split(d.mana.now); h.pools = [{ ...h.pools[0], now: a, rest: 0 }, { element, now: b, rest: 0 }]; h.time += 1 / 6; grow(h, `Другий елемент: ${ELEMENTS[element].name}`);
  return { hero: clamp(h), log: [line('growth', `Поглинуто пілон: ${ELEMENTS[element].name}. Запаси ${a} і ${b} МН.`)] };
}

/* ---------- Предмети ---------- */
export const own = (item: Item | Owned, qty = item.qty): Owned => ({ ...copy(item), demo: undefined, id: newKey(), from: 'from' in item ? item.from : item.id, qty, equipped: false, both: false } as unknown as Owned);
export function addItem(hero: Hero, item: Item | Owned, qty = 1, why = 'Отримано'): Done {
  const h = copy(hero), it = own(item, qty), same = h.items.find((x) => !x.equipped && !x.artifact && stackKey(x) === stackKey(it));
  if (same) same.qty += qty; else h.items.push(it);
  return { hero: h, log: [line('item', `${why}: ${it.name}${qty > 1 ? ` ×${qty}` : ''}.`)] };
}
const stackKey = (i: Owned) => JSON.stringify({ ...i, id: '', qty: 0, from: '', equipped: false, both: false });
export function takeItem(hero: Hero, itemId: string, qty: number, why: string): Done {
  const h = copy(hero), it = h.items.find((x) => x.id === itemId) || stop('Предмета немає.');
  if (!(qty > 0) || qty > it.qty) stop(`Є лише ${it.qty}.`);
  it.qty -= qty; if (!it.qty) h.items = h.items.filter((x) => x.id !== itemId); clamp(h);
  return { hero: h, log: [line('item', `${why}: ${it.name}${qty > 1 ? ` ×${qty}` : ''}.`)] };
}
export function equip(hero: Hero, itemId: string, on: boolean): Done & { notes: string[] } {
  const h = copy(hero), it = h.items.find((x) => x.id === itemId) || stop('Предмета немає.'), notes: string[] = [];
  if (on && ['armor', 'shield'].includes(it.kind)) h.items.filter((x) => x.kind === it.kind && x.equipped).forEach((x) => { x.equipped = false; notes.push(`«${x.name}» знято.`); });
  // Зі стосу надягають один предмет, решта лишається в рюкзаку.
  if (on && it.qty > 1 && !['ammo'].includes(it.kind)) { h.items.push({ ...copy(it), id: newKey(), qty: it.qty - 1 }); it.qty = 1; }
  it.equipped = on; if (derive(h).shieldIdle) notes.push('Дворучний хват: щит зараз не дає КБ.'); clamp(h);
  return { hero: h, log: [line('item', `${on ? 'Споряджено' : 'Знято'}: ${it.name}.`)], notes };
}
/** Передавання: або змінюються обидва листи, або жоден. */
export function give(from: Hero, to: Hero, itemId: string, qty: number): { from: Done; to: Done } {
  const it = from.items.find((x) => x.id === itemId) || stop('Предмета немає.');
  if (from.effects.some((e) => e.item === itemId) && qty >= it.qty) { const h = copy(from); h.effects = h.effects.map((e) => (e.item === itemId ? { ...e, item: '', note: `${e.note} Вмістилище передано: ${to.name}.` } : e)); from = h; }
  return { from: takeItem(from, itemId, qty, `Передано ${to.name}`), to: addItem(to, it, qty, `Від ${from.name}`) };
}
export function drink(hero: Hero, itemId: string, o: { pools?: number[]; given?: Partial<Record<'hp' | 'mn', number>> } = {}): Done & { rolls: Rolled[] } {
  const it = hero.items.find((x) => x.id === itemId), p = it?.potion; if (!it || !p) return stop('Це не зілля.');
  let cur = takeItem(hero, itemId, 1, 'Використано'); const rolls: Rolled[] = [], log = [...cur.log];
  const next = (d: Done) => { cur = d; log.push(...d.log); };
  if (derive(hero).dead) stop('Мертвому зілля не допоможе.');
  if (p.hp) { const r = roll(p.hp); if (o.given?.hp !== undefined) r.total = o.given.hp; rolls.push(r); next(heal(cur.hero, r.total, `${it.name}, ${p.hp} = ${r.total}`)); }
  if (p.mn) { const r = roll(p.mn); if (o.given?.mn !== undefined) r.total = o.given.mn; rolls.push(r); const share = cur.hero.pools.length > 1 && o.pools ? spreadPools(r.total, o.pools) : [r.total]; share.forEach((n, i) => { if (n > 0) next(gainMana(cur.hero, n, i, `${it.name}, ${p.mn} = ${r.total}`)); }); }
  if (p.stabilises && derive(cur.hero).dying) next(stabilise(cur.hero, it.name));
  if (p.cures) log.push(line('item', `${it.name}: ${p.cures} більше не діє.`));
  return { hero: cur.hero, log, rolls };
}
/** Частки у відсотках → цілі одиниці без втрати. */
const spreadPools = (total: number, share: number[]) => { const first = Math.round((total * (share[0] || 0)) / Math.max(1, share.reduce((a, b) => a + b, 0))); return [first, total - first]; };

/* ---------- Крафт ---------- */
export const missing = (h: Hero, r: Recipe) => r.parts.map((p) => ({ ...p, have: h.items.filter((i) => i.name.trim().toLocaleLowerCase('uk') === p.name.trim().toLocaleLowerCase('uk')).reduce((n, i) => n + i.qty, 0) })).filter((p) => p.have < p.qty);
export function craft(hero: Hero, r: Recipe, o: { edge?: Edge; given?: number[]; extra?: number; /** Майстер дозволив без обліку матеріалів. */ free?: boolean } = {}): Done & { check: Check } {
  const need = missing(hero, r); if (need.length && !o.free) stop(`Бракує: ${need.map((p) => `${p.name} ${p.have}/${p.qty}`).join(', ')}.`);
  const spent = r.hours > 0 ? passTime(hero, r.hours, { rest: false, label: `Робота: ${r.name}` }) : { hero: copy(hero), log: [] as Line[] }, h = spent.hero, c = check(toolParts(h, r.tool, o.extra), r.dc, o.edge, o.given), log = [...spent.log, checkLine(`Виготовлення «${r.name}»`, c)];
  if (!o.free && (c.ok || r.spoil)) for (const p of r.parts) { let left = p.qty; for (const i of h.items.filter((x) => x.name.trim().toLocaleLowerCase('uk') === p.name.trim().toLocaleLowerCase('uk'))) { const n = Math.min(left, i.qty); i.qty -= n; left -= n; } h.items = h.items.filter((x) => x.qty > 0 || x.equipped); }
  if (c.ok) { const got = addItem(h, { ...r.result, id: '' }, Math.max(1, r.result.qty), 'Виготовлено'); return { hero: got.hero, log: [...log, ...got.log], check: c }; }
  log.push(line('craft', `«${r.name}» не вдалося${!o.free && r.spoil ? ': матеріали витрачено' : ''}. ${r.failure}`.trim()));
  return { hero: h, log, check: c };
}

/* ---------- Артефакти, контракти, спеціальні техніки ---------- */
/** №100: сплачуються лише виконані конструкції; концентрація — власника, якщо механізм не автономний. */
export function activate(hero: Hero, itemId: string, works: string[], o: { inside?: number; onMe?: boolean; target?: string } = {}): Done & { cost: number; effects: EffectRoll[] } {
  const h = copy(hero), it = h.items.find((x) => x.id === itemId), a = it?.artifact, d = derive(h), log: Line[] = [], effects: EffectRoll[] = []; if (!it || !a) return stop('Це не артефакт.');
  const run = a.works.filter((w) => works.includes(w.id)), cost = run.reduce((n, w) => n + analyse(w).cost, 0); if (!run.length) stop('Оберіть, що запускаєте.');
  if (d.out) stop(`Персонаж ${d.out}.`);
  const element = run[0].element, pool = h.pools.findIndex((p) => p.element === element), stored = a.element && a.element !== element ? 0 : a.mana, inside = Math.min(cost, Math.max(0, o.inside ?? Math.max(0, cost - stored))), fromBox = cost - inside;
  if (run.some((w) => w.element !== element)) stop('Конструкції різних елементів запускайте окремо: мана не перетворюється безкоштовно.');
  if (fromBox > stored) stop(`У накопичувачі ${a.mana} МН, а потрібно ${fromBox}.`);
  if (inside && (pool < 0 || d.mana.pools[pool].free < inside)) stop('Сумісної мани власника бракує.');
  const lasting = run.filter((w) => analyse(w).conc);
  if (!a.alone && lasting.length && d.conc.used + lasting.length > d.conc.max) stop('Вільної концентрації немає.');
  a.mana -= fromBox; if (inside) h.pools[pool].now -= inside;
  for (const w of run) {
    let barrier = 0;
    for (const p of w.parts) { const dice = partDice(p), r = dice ? roll(dice) : null; if (p.fn === 'ward' && r) barrier += r.total; effects.push({ text: `${w.name}: ${FUNCTIONS[p.fn].name}, ${partText(p)}`, rolled: r }); }
    if (analyse(w).conc) h.effects.push({ ...BLANK(), id: newKey(), name: w.name || it.name, conc: !a.alone, onMe: !!o.onMe, target: o.target || it.name, mk: a.mk, dc: F.resistDc(a.mk), rounds: analyse(w).rounds, barrier, note: spellLine(w) });
  }
  log.push(line('spell', `${it.name}: ${run.map((w) => w.name).join(', ')}. Ціна ${cost} МН${fromBox ? `, з накопичувача ${fromBox}` : ''}${inside ? `, власних ${inside}` : ''}.${effects.some((e) => e.rolled) ? ` ${effects.filter((e) => e.rolled).map((e) => `${e.rolled!.text} = ${e.rolled!.total}`).join(', ')}.` : ''}`));
  settle(h, log);
  return { hero: h, log, cost, effects };
}
export function chargeBox(hero: Hero, itemId: string, amount: number, pool: number): Done {
  const a = hero.items.find((x) => x.id === itemId)?.artifact, p = hero.pools[pool]; if (!a || !p) return stop('Немає накопичувача або запасу.');
  if (a.element && a.element !== p.element && a.mana > 0) stop('Накопичувач тримає ману іншого елемента.');
  if (a.mana + amount > a.manaMax) stop(`Місткість накопичувача ${a.manaMax} МН.`);
  const r = spendMana(hero, amount, pool, 'Передано в накопичувач'), box = r.hero.items.find((x) => x.id === itemId)!.artifact!; box.mana += amount; box.element = p.element;
  return r;
}
export function usePact(hero: Hero, index: number, o: { pool?: number; force?: boolean } = {}): Done & { dc: number } {
  const own = hero.pacts[index] || stop('Такого договору немає.'), p = PACTS[own.key], d = derive(hero);
  if (own.paused) stop('Сила призупинена.'); if (d.out) stop(`Персонаж ${d.out}.`);
  if (own.usedAt >= 0 && hero.time - own.usedAt < 1 - 1e-6 && !o.force) stop('Одна активація на годину: ще не час.');
  if (p.cost > d.safe) stop('Ціна вища за межу ІНТ: для договорів перевантаження немає.');
  const r = spendMana(hero, p.cost, o.pool || 0, p.name); r.hero.pacts[index] = { ...own, usedAt: hero.time };
  return { ...r, dc: F.contractDc(hero.wil ?? 10) };
}
/** Розділ 6.5: лікування ЖЕ (канал від 3-го ступеня, СК 15) і воскресіння (від 4-го, СК 20). */
export function soulArt(hero: Hero, art: 'soul' | 'revive', o: { channel: string; points?: number; con?: number; pool?: number; edge?: Edge; given?: number[] }): Done & { check: Check; cost: number } {
  const d = derive(hero), c = d.channels.find((x) => x.key === o.channel), need = art === 'soul' ? 3 : 4, cost = art === 'soul' ? F.soulHealCost(o.points || 0) : F.reviveCost(o.con || 10), name = art === 'soul' ? 'Лікування ЖЕ' : 'Воскресіння', load = F.loadOf(cost, d.safe), pool = o.pool || 0;
  if (!hero.arts.includes(art)) stop('Цю техніку ще не опановано.'); if (d.out) stop(`Персонаж ${d.out}.`);
  if (!c || c.rank < need) stop(`Потрібен канал щонайменше ${need}-го ступеня.`);
  if (art === 'soul' && !((o.points || 0) > 0 && (o.points || 0) <= 10)) stop('За одну процедуру — від 1 до 10 пунктів ЖЕ.');
  if (load === 'impossible') stop(`Ціна ${cost} МН понад подвійний ІНТ.`); if (d.mana.pools[pool].free < cost) stop(`Потрібно ${cost} МН, доступно ${d.mana.pools[pool].free}.`);
  const roll = check(controlParts(d, c!.mk), (art === 'soul' ? 15 : 20) + (load === 'overload' ? 2 : 0), o.edge, o.given), paid = roll.ok ? cost : F.failCost(cost, load === 'overload'), r = spendMana(hero, paid, pool, name), log = [checkLine(name, roll), ...r.log];
  let h = r.hero; h.time += 1 / 60;
  if (!roll.ok && load === 'overload') { const hit = takeDamage(h, [{ type: 'blunt', amount: F.excess(cost, d.safe) }], { why: 'Магічна віддача' }); h = hit.hero; log.push(...hit.log); }
  return { hero: h, log, check: roll, cost };
}
/** Рішення майстра або виправлення помилки: усе, що змінилося, потрапляє в журнал. */
export function manual(before: Hero, after: Hero, why = ''): Done {
  const h = clamp(copy(after)), list = changes(before, h).map((c) => `${c.name}: ${c.was} → ${c.now}`);
  return { hero: h, log: list.length ? [line('edit', `${why || 'Правка вручну'}. ${list.join('; ')}.`)] : [] };
}
