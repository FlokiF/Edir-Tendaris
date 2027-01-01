// Кубики. Запис «2к6+3»; латинські k, d теж приймаються. Випадковість можна підмінити в перевірках або ввести кидок самому.
export type Rng = () => number;
const crypt: Rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
let source: Rng = crypt;
/** Лише для перевірок. */ export const useRng = (r: Rng | null) => { source = r || crypt; };
export const die = (sides: number) => 1 + Math.floor(source() * sides);

export interface Dice { n: number; sides: number; plus: number }
export function parseDice(text: string): Dice[] | null {
  const parts = text.replace(/\s+/g, '').replace(/[кkdд]/gi, 'к').replace(/−/g, '-').match(/[+-]?[^+-]+/g);
  if (!parts) return null;
  const out: Dice[] = [];
  for (const p of parts) {
    const m = /^([+-]?)(\d{0,3})к(\d{1,3})$/.exec(p), flat = /^[+-]?\d{1,5}$/.test(p);
    if (m && Number(m[3]) > 0 && m[1] !== '-') out.push({ n: Number(m[2] || 1), sides: Number(m[3]), plus: 0 });
    else if (flat) out.push({ n: 0, sides: 0, plus: Number(p) });
    else return null;
  }
  return out;
}
export const validDice = (text: string) => !!parseDice(text);
export interface Rolled { text: string; dice: number[]; total: number }
/** crit: подвоюється кількість кубиків, а не сталий бонус (№62). */
export function roll(text: string, crit = false): Rolled {
  const parts = parseDice(text) || [], dice: number[] = [];
  let plus = 0;
  for (const p of parts) { plus += p.plus; for (let i = 0; i < p.n * (crit ? 2 : 1); i++) dice.push(die(p.sides)); }
  return { text: crit ? critText(text) : text, dice, total: dice.reduce((a, b) => a + b, 0) + plus };
}
export const critText = (text: string) => text.replace(/(\d*)([кkdд])(\d+)/gi, (_, n, k, s) => `${Number(n || 1) * 2}${k}${s}`);
export const average = (text: string) => (parseDice(text) || []).reduce((a, p) => a + (p.n * (p.sides + 1)) / 2 + p.plus, 0);

export type Edge = 'none' | 'adv' | 'dis';
/** Кілька однакових не складаються; перевага й перешкода разом — звичайний кидок (№63). */
export const edgeOf = (adv: boolean, dis: boolean): Edge => (adv === dis ? 'none' : adv ? 'adv' : 'dis');
export interface D20 { dice: number[]; kept: number; edge: Edge }
/** given — кидок справжнім кубиком, уведений людиною. */
export function d20(edge: Edge = 'none', given: number[] = []): D20 {
  const need = edge === 'none' ? 1 : 2, dice = Array.from({ length: need }, (_, i) => given[i] ?? die(20));
  return { dice, kept: edge === 'dis' ? Math.min(...dice) : Math.max(...dice), edge };
}
export const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
