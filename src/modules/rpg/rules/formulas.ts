// Усі формули Zerra RPG CORE v1.0 Alpha. Єдине місце з розрахунками: інтерфейс лише показує результат.
// Номери — з Додатка А правил. Дроби рахуємо в цілих числах, щоб 3/4 від 40 завжди було 30.
import { ABILITIES, ARMORS, AREAS, BUY_COST, COVERS, DURATIONS, FUNCTIONS, GUARDS, RANGES, SHIELD_BONUS, type Ability } from './tables';

const up = (n: number) => Math.ceil(n - 1e-9);
const down = (n: number) => Math.floor(n + 1e-9);

/** №1 */ export const mod = (value: number) => Math.floor((value - 10) / 2);
/** №2 */ export const maxHp = (con: number) => con * 2;
/** №3 */ export const maxMana = (con: number) => con * 3;
/** №4 */ export const MAX_SOUL = 100;
/** №5, №57: непарна одиниця належить першорядному елементу. */
export const split = (total: number): [number, number] => [up(total / 2), down(total / 2)];

/* ---------- Здоров’я та життєва енергія ---------- */
/** №58: втрата — вгору до десятої, відновлення — вниз. */
export const lossRound = (x: number) => up(x * 10) / 10;
export const gainRound = (x: number) => down(x * 10) / 10;
const tenth = (x: number) => Math.round(x * 10) / 10;
export interface Hit { /** Шкода, що дійшла до тіла. */ body: number; hp: number; soul: number; /** Втрачено пунктів ЖЕ. */ lost: number }
/** №7, 9, 10, 11: надлишок понад ЗД переходить у втрату ЖЕ. */
export function hurt(hp: number, hpMax: number, soul: number, body: number): Hit {
  const over = Math.max(0, body - hp), lost = Math.min(soul, lossRound((over / hpMax) * 100));
  return { body, hp: Math.max(0, hp - body), soul: tenth(Math.max(0, soul - lost)), lost };
}
/** №12: одне завершення ходу при 0 ЗД без стабілізації. */
export const bleed = (soul: number, rounds = 1) => tenth(Math.max(0, soul - 5 * rounds));
/** №13 */ export const roundsToDeath = (soul: number) => up(soul / 5);
/** №14 */ export const roundSeconds = (rounds: number) => rounds * 6;
export const STABILISE_DC = 15;
/** №16: за години фактичного відпочинку. */ export const hpPerRest = (max: number, hours: number) => (max * hours) / 20;
/** №22, №43 */ export const manaPerRest = (max: number, hours: number, emotion: number, km: number) => (max * emotion * km * hours) / 10;
/** №64: ціле додається, дробове чекає. */
export function gather(gain: number, rest: number): { whole: number; rest: number } { const sum = gain + rest, whole = down(sum); return { whole, rest: Math.max(0, Math.round((sum - whole) * 1e6) / 1e6) }; }
/** №26 */ export const fill = (now: number, max: number, gain: number) => Math.min(max, now + gain);
/** №42: години до повного запасу; null — не відновлюється. */
export function hoursToFull(now: number, max: number, emotion: number, km: number): number | null { if (now >= max) return 0; const rate = (max * emotion * km) / 10; return rate > 0 ? (max - now) / rate : null; }
/** №65 */ export const hoursToFullAll = (list: (number | null)[]) => (list.includes(null) ? null : Math.max(0, ...(list as number[])));
/** №23 */ export const wakeMana = (max: number) => up(max / 10);
/** №45 */ export const reviveLeft = (secondsPassed: number) => Math.max(0, 900 - secondsPassed);

export interface State { name: string; phys: number; magic: number; speed: number }
const hpStates: [number, number, string][] = [[3, 4, 'Легко поранений'], [1, 2, 'Поранений'], [1, 4, 'Важко поранений']];
export function hpState(hp: number, max: number): string {
  if (hp <= 0) return 'Непритомний';
  if (hp >= max) return 'Здоровий';
  for (const [a, b, name] of hpStates) if (hp * b > max * a) return name;
  return 'Критично поранений';
}
export function soulState(soul: number): State {
  const s = (name: string, phys: number, speed: number): State => ({ name, phys, magic: 0, speed });
  return soul > 75 ? s('Нормальний', 0, 1) : soul > 50 ? s('Ослаблення', -1, 1) : soul > 25 ? s('Виснаження', -2, 0.75) : soul > 10 ? s('Критичний', -4, 0.5) : soul > 0 ? s('Передсмертний', -6, 0.25) : s('Смерть', 0, 0);
}
/** №20, №21: рахується фактична мана всіх запасів разом, запечатана теж. */
export function manaState(now: number, max: number): State {
  const s = (name: string, magic: number, phys: number, speed: number): State => ({ name, magic, phys, speed });
  return now <= 0 ? s('Повне виснаження', 0, 0, 0) : now * 4 > max * 3 ? s('Повний запас', 0, 0, 1) : now * 2 > max ? s('Незначні витрати', 0, 0, 1) : now * 4 > max ? s('Втома', -1, 0, 1) : now * 10 > max ? s('Виснаження', -2, -1, 1) : s('Критичне', -4, -2, 0.5);
}
/** №25: штрафи одного типу не складаються. */ export const worst = (...p: number[]) => Math.min(0, ...p);
/** №24 */ export const speedNow = (base: number, ...k: number[]) => up(base * Math.min(1, ...k));
/** №95 */ export const cells = (metres: number) => up(metres / 2);
export const metres = (c: number) => c * 2;

/* ---------- Досвід і розвиток ---------- */
/** №27 */ export const levelAt = (level: number) => 50 * level * (level - 1);
/** №28 */ export function levelOf(xp: number): number { let l = Math.max(1, Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2)); while (levelAt(l + 1) <= xp) l++; while (l > 1 && levelAt(l) > xp) l--; return l; }
/** №90 */ export const toNext = (xp: number) => levelAt(levelOf(xp) + 1) - xp;
/** №29 */ export const raiseCost = (value: number) => value * (value + 5);
/** №30 */ export function raiseMany(value: number, steps: number): number { let sum = 0; for (let i = 0; i < steps; i++) sum += raiseCost(value + i); return sum; }
/** №32; без волі весь досвід автоматичний. */ export const guided = (xp: number, will: number | null) => (will === null ? 0 : down((xp * Math.min(20, Math.max(0, will))) / 20));
/** №33, №91: неподільні одиниці роздаються по черзі, починаючи з turn. */
export function spread(auto: number, turn: number): { each: Record<Ability, number>; turn: number } {
  const base = Math.floor(auto / 6), left = auto - base * 6, each = Object.fromEntries(ABILITIES.map((a) => [a, base])) as Record<Ability, number>;
  for (let i = 0; i < left; i++) each[ABILITIES[(turn + i) % 6]]++;
  return { each, turn: (turn + left) % 6 };
}
/** №54 */ export const marksFor = (nextRank: number) => 2 * nextRank;
export const buyCost = (value: number) => BUY_COST[value] ?? Infinity;

/* ---------- Магія ---------- */
/** №81 */ export const control = (wis: number, bk: number) => mod(wis) + bk;
/** №88 */ export const slots = (int: number) => Math.max(0, Math.floor(int / 2));
/** №96 */ export const maxConcentration = (wis: number) => Math.max(1, mod(wis));
/** №73 */ export const resistDc = (mk: number) => 10 + mk;
/** №72, №49 */ export const createDc = (cost: number, overload = false) => 8 + up(cost / 2) + (overload ? 2 : 0);
export type Load = 'safe' | 'overload' | 'impossible';
/** №47: межа — ІНТ, перевантаження — до подвійного. */
export const loadOf = (cost: number, int: number): Load => (cost <= int ? 'safe' : cost <= int * 2 ? 'overload' : 'impossible');
export const excess = (cost: number, int: number) => Math.max(0, cost - int);
/** №50 */ export const failCost = (cost: number, overload: boolean) => (overload ? cost : up(cost / 2));
/** №75 */ export const concentrationDc = (body: number) => Math.max(10, up(body / 2));
/** №92 */ export const maxCharges = (bk: number) => bk * 2;
/** №56 */ export const contractDc = (will: number) => 12 + mod(will);
/** №59 */ export const soulHealCost = (points: number) => up(points * 2);
/** №60 */ export const reviveCost = (con: number) => 20 + up(con / 2);
/** №68: сила × ціна одиниці; зачарування — стала доплата. */
export const functionCost = (fn: string, power: number, times = 1) => (FUNCTIONS[fn].flat ? FUNCTIONS[fn].unit : FUNCTIONS[fn].unit * power * times);
export const rangeCost = (range: number) => RANGES.find(([r]) => r === range)?.[2] ?? 0;
/** №69 */ export const spellCost = (parts: { fn: string; power: number; times: number }[], area: string, range: number, duration: string) =>
  parts.reduce((n, p) => n + functionCost(p.fn, p.power, p.times), 0) * AREAS[area].k + rangeCost(range) + DURATIONS[duration].cost;
/** №77 */ export const massLimit = (power: number) => 5 * power;
/** №78 */ export const sealLimit = (power: number, oracle = false) => (oracle ? 7 : 5) * power;
/** №79 */ export const moveCells = (power: number) => 2 * power;
/** №80 */ export const supportBonus = (power: number) => Math.min(3, power);
/** №83, №84 */ export const creature = (power: number, summoner = false) => ({ hp: (summoner ? 7 : 5) * power, ac: 10 + power, attack: power, damage: `1к6+${power}`, speed: 3 });

/* ---------- Бій ---------- */
/** №39 */ export function armorClass(dex: number, armor: string, shield: boolean): number { const a = ARMORS[armor] || ARMORS.none, m = mod(dex); return a.base + (a.dex === null ? m : a.dex === 0 ? 0 : Math.min(a.dex, m)) + (shield ? SHIELD_BONUS : 0); }
/** №99 */ export const withCover = (ac: number, cover: string) => ac + (COVERS[cover]?.bonus || 0);
/** №61: однакові не складаються, опір і вразливість скасовуються, імунітет понад усе. */
export function guardOf(list: string[]): number { const has = (k: string) => list.includes(k); return has('immune') ? 0 : has('resist') === has('weak') ? 1 : has('resist') ? GUARDS.resist.k : GUARDS.weak.k; }
export const afterGuard = (damage: number, k: number) => down(damage * k);
/** Універсальна зброя у двох руках: кубик на один ступінь більший. */
export const biggerDie = (dice: string) => dice.replace(/к(4|6|8|10)\b/, (_, n) => `к${Number(n) + 2}`);
