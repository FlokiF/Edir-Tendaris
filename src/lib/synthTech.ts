// Звуки аметистової теми. Той самий синтез із формул, але інші джерела: скло, світло, поле, тихий імпульс —
// жодного дерева, паперу чи пера. Кожна дія програми має тут власний звук, тож набори ніколи не змішуються.
import { Sheet, type SoundName } from './synth';

export type Keys = 'holo' | 'soft';
export const KEYS: Record<Keys, string> = { holo: 'голографічна поверхня', soft: 'м’які клавіші' };
interface Tech { level: number; length: number; label?: string; make: (s: Sheet, keys: Keys) => void }

/** Скляна нота: чистий тон із ледь розстроєним двійником і швидким блиском зверху. */
const glass = (s: Sheet, at: number, hz: number, amp: number, decay = 0.09) => {
  s.tone(at, hz, decay, amp * 0.7); s.tone(at, hz * 1.004, decay * 1.25, amp * 0.5);
  s.tone(at, hz * 2.76, decay * 0.28, amp * 0.16);
};
/** Імпульс поля: тон швидко спадає, лишаючи м'який поштовх. */
const pulse = (s: Sheet, at: number, hz: number, amp: number, decay = 0.05) => { s.tone(at, hz * 1.9, decay * 0.5, amp * 0.45, 0.45); s.tone(at, hz, decay, amp, 0.82); };
/** Подих повітря навколо панелі: дуже тихий рух смуги шуму. */
const air = (s: Sheet, at: number, seconds: number, amp: number, from: number, to: number) => s.rustle(at, seconds, amp, from, to);
const chord = (s: Sheet, at: number, notes: number[], amp: number, gap: number, decay: number) => notes.forEach((n, i) => glass(s, at + i * gap, n, amp * (1 - i * 0.12), decay));

/** Дотик до світляної клавіші. holo — дзвінкий, soft — глухіший і тепліший. */
const key = (hz: number, bright = 1, tail = 1): Tech['make'] => (s, keys) => {
  if (keys === 'soft') { s.tone(0, hz * 0.34, 0.011 * tail, 1, 0.86); s.tone(0, hz * 0.62, 0.006, 0.4, 0.9); s.rustle(0, 0.009, 0.5 * bright, 1500, 800); return; }
  s.rustle(0, 0.006, 0.7 * bright, 3000, 2100);
  s.tone(0, hz, 0.0075 * tail, 0.85, 0.94); s.tone(0.001, hz * 1.5, 0.005 * tail, 0.35 * bright, 0.96); s.tone(0, hz * 0.4, 0.012, 0.5, 0.85);
};
/** Стирання: світло згасає під рукою. */
const fadeOut = (seconds: number, from: number, to: number): Tech['make'] => (s) => { air(s, 0, seconds, 0.8, from, to); s.tone(0.01, from * 0.42, seconds * 0.22, 0.32, to / from); };

export const TECH: Record<SoundName, Tech> = {
  tap: { level: 0.15, length: 0.13, make: (s) => { pulse(s, 0, 420, 0.9, 0.014); glass(s, 0.004, 1180, 0.4, 0.016); } },
  pick: { level: 0.14, length: 0.15, make: (s) => { glass(s, 0, 1320, 0.8, 0.022); pulse(s, 0, 520, 0.4, 0.012); } },
  on: { level: 0.15, length: 0.22, make: (s) => { glass(s, 0, 784, 0.7, 0.024); glass(s, 0.055, 1175, 0.8, 0.034); } },
  off: { level: 0.15, length: 0.22, make: (s) => { glass(s, 0, 988, 0.7, 0.024); glass(s, 0.055, 659, 0.8, 0.034); } },
  menuOpen: { level: 0.1, length: 0.2, make: (s) => { air(s, 0, 0.13, 0.7, 900, 2400); s.tone(0.02, 620, 0.04, 0.35, 1.35); } },
  menuClose: { level: 0.085, length: 0.18, make: (s) => { air(s, 0, 0.11, 0.7, 2100, 800); s.tone(0.01, 760, 0.032, 0.32, 0.72); } },
  tab: { level: 0.125, length: 0.34, make: (s) => { air(s, 0, 0.2, 0.55, 700, 2600); s.tone(0, 392, 0.05, 0.5, 1.5); glass(s, 0.1, 1175, 0.4, 0.045); } },
  move: { level: 0.13, length: 0.3, make: (s) => { s.tone(0, 294, 0.07, 0.6, 1.33); pulse(s, 0.13, 220, 0.8, 0.03); glass(s, 0.135, 880, 0.25, 0.03); } },
  windowOpen: { level: 0.14, length: 0.5, make: (s) => { air(s, 0, 0.3, 0.6, 480, 2500); s.tone(0, 196, 0.1, 0.55, 1.5); glass(s, 0.14, 784, 0.45, 0.06); glass(s, 0.2, 1175, 0.32, 0.07); } },
  windowClose: { level: 0.115, length: 0.4, make: (s) => { air(s, 0, 0.22, 0.6, 2200, 460); s.tone(0, 392, 0.08, 0.5, 0.6); pulse(s, 0.15, 165, 0.5, 0.035); } },
  confirm: { level: 0.17, length: 0.7, make: (s) => { pulse(s, 0, 147, 0.7, 0.045); chord(s, 0.03, [587.3, 880, 1174.7], 0.6, 0.06, 0.08); } },
  save: { level: 0.085, length: 0.5, make: (s) => { glass(s, 0, 1174.7, 0.6, 0.05); glass(s, 0.085, 1568, 0.7, 0.075); air(s, 0.02, 0.2, 0.18, 1800, 3000); } },
  create: { level: 0.15, length: 1, make: (s) => { air(s, 0, 0.24, 0.35, 600, 2600); chord(s, 0.03, [440, 659.3, 987.8], 0.7, 0.075, 0.12); } },
  createCharacter: { level: 0.15, length: 1, make: (s) => { air(s, 0, 0.24, 0.35, 600, 2600); chord(s, 0.03, [493.9, 740, 1108.7], 0.7, 0.075, 0.12); } },
  createState: { level: 0.17, length: 1.2, make: (s) => { pulse(s, 0, 98, 0.9, 0.08); chord(s, 0.05, [293.7, 440, 659.3, 880], 0.7, 0.08, 0.14); } },
  createPlace: { level: 0.15, length: 1, make: (s) => { air(s, 0, 0.24, 0.35, 500, 2200); chord(s, 0.03, [392, 587.3, 880], 0.7, 0.075, 0.12); } },
  remove: { level: 0.16, length: 0.55, make: (s) => { s.tone(0, 660, 0.1, 0.6, 0.35); air(s, 0, 0.28, 0.6, 2400, 380); pulse(s, 0.16, 110, 0.8, 0.05); } },
  error: { level: 0.18, length: 0.5, make: (s) => { for (const at of [0, 0.13]) { s.tone(at, 233, 0.05, 0.8, 0.96); s.tone(at, 247, 0.05, 0.6, 0.96); } } },
  polWar: { level: 0.29, length: 2.1, label: 'Оголошення війни', make: (s) => { for (const [at, a] of [[0, 1], [0.34, 0.75], [0.52, 1]]) pulse(s, at, 62, a, 0.17); s.horn(0.2, 1.7, 73.4, 0.34, 1.05); s.horn(0.24, 1.6, 77.8, 0.2, 0.9); s.tone(0.52, 311, 0.3, 0.16, 0.7); } },
  polPeace: { level: 0.2, length: 2.4, make: (s) => { s.horn(0, 1.9, 146.8, 0.2, 0.35); chord(s, 0.2, [440, 659.3, 880], 0.5, 0.22, 0.34); } },
  polAlly: { level: 0.21, length: 1.9, make: (s) => { pulse(s, 0, 130, 0.6, 0.06); glass(s, 0.06, 440, 0.6, 0.3); glass(s, 0.1, 554.4, 0.5, 0.3); glass(s, 0.36, 880, 0.42, 0.34); } },
  polAllyEnd: { level: 0.21, length: 1.4, make: (s) => { s.tone(0, 554, 0.2, 0.6, 0.55); s.tone(0.02, 440, 0.24, 0.55, 0.5); air(s, 0.05, 0.4, 0.5, 2600, 420); pulse(s, 0.4, 92, 0.9, 0.09); } },
  polTrade: { level: 0.15, length: 0.9, make: (s) => { for (const [at, f, a] of [[0, 1319, 0.6], [0.07, 1760, 0.5], [0.14, 1568, 0.45], [0.23, 2093, 0.34]]) glass(s, at, f, a, 0.05); pulse(s, 0.23, 262, 0.35, 0.03); } },
  polTradeEnd: { level: 0.17, length: 0.8, make: (s) => { glass(s, 0, 1568, 0.45, 0.04); glass(s, 0.08, 1175, 0.45, 0.04); glass(s, 0.16, 784, 0.5, 0.05); pulse(s, 0.24, 131, 0.8, 0.06); } },
  polVassal: { level: 0.21, length: 1.6, make: (s) => { pulse(s, 0, 82, 0.8, 0.12); s.horn(0.06, 1.1, 110, 0.24, 0.6); glass(s, 0.3, 330, 0.4, 0.2); glass(s, 0.42, 247, 0.4, 0.24); } },
  polTreaty: { level: 0.18, length: 1, make: (s) => { air(s, 0, 0.22, 0.4, 700, 2500); pulse(s, 0.2, 165, 0.7, 0.05); glass(s, 0.21, 659.3, 0.55, 0.12); glass(s, 0.29, 988, 0.4, 0.14); } },
  polInfluence: { level: 0.17, length: 1.3, make: (s) => { s.tone(0, 185, 0.22, 0.6, 1.5); s.tone(0.18, 196, 0.24, 0.55, 1.33); glass(s, 0.4, 740, 0.24, 0.16); } },
  gameDice: { level: 0.2, length: 0.75, make: (s) => { [0, 0.08, 0.17, 0.28, 0.42].forEach((at, i) => { glass(s, at, [1480, 1245, 1661, 1108, 1318][i], [0.5, 0.7, 0.6, 0.9, 0.4][i], 0.02); pulse(s, at, 360 - i * 20, 0.4, 0.012); }); } },
  gameSpell: { level: 0.19, length: 1.9, make: (s) => { air(s, 0, 0.55, 0.7, 420, 3000); s.tone(0, 147, 0.24, 0.6, 1.5); chord(s, 0.3, [440, 659.3, 880, 1318.5], 0.6, 0.1, 0.24); } },
  gameFail: { level: 0.18, length: 0.9, make: (s) => { s.tone(0, 440, 0.14, 0.7, 0.45); air(s, 0.02, 0.4, 0.7, 2600, 320); pulse(s, 0.24, 110, 0.9, 0.09); } },
  gameHurt: { level: 0.24, length: 0.7, make: (s) => { pulse(s, 0, 82, 1, 0.1); air(s, 0, 0.14, 0.7, 1800, 380); s.tone(0.02, 311, 0.04, 0.35, 0.6); } },
  gameHeal: { level: 0.16, length: 1.5, make: (s) => { air(s, 0, 0.5, 0.35, 700, 1900); chord(s, 0.04, [523.3, 784, 1046.5], 0.55, 0.14, 0.26); } },
  gameRise: { level: 0.2, length: 2.3, make: (s) => { s.tone(0, 110, 0.3, 0.6, 1.33); chord(s, 0.14, [392, 523.3, 659.3, 880, 1174.7], 0.6, 0.11, 0.34); } },
  quill1: { level: 0.17, length: 0.11, label: 'Дотик 1', make: key(1240) }, quill2: { level: 0.16, length: 0.11, label: 'Дотик 2', make: key(1390) },
  quill3: { level: 0.17, length: 0.11, label: 'Дотик 3', make: key(1130, 0.85) }, quill4: { level: 0.16, length: 0.11, label: 'Дотик 4', make: key(1310, 1.1) },
  quill5: { level: 0.16, length: 0.11, label: 'Дотик 5', make: key(1480, 0.9) }, quill6: { level: 0.17, length: 0.11, label: 'Дотик 6', make: key(1040, 0.9) },
  quill7: { level: 0.15, length: 0.11, label: 'Дотик 7', make: key(1560, 0.8) }, quill8: { level: 0.17, length: 0.11, label: 'Дотик 8', make: key(1190, 1.15) },
  quill9: { level: 0.16, length: 0.11, label: 'Дотик 9', make: key(1430, 1) },
  quillDot: { level: 0.17, length: 0.14, label: 'Розділовий знак', make: key(980, 1, 1.5) },
  quillSpace: { level: 0.12, length: 0.12, label: 'Проміжок', make: key(720, 0.6, 1.3) },
  quillLine: { level: 0.15, length: 0.3, label: 'Новий рядок', make: (s, keys) => { key(900, 0.9, 1.4)(s, keys); s.tone(0.03, 660, 0.05, 0.4, 1.4); } },
  erase1: { level: 0.09, length: 0.32, label: 'Згасання', make: fadeOut(0.24, 2300, 760) }, erase2: { level: 0.09, length: 0.28, label: 'Коротке згасання', make: fadeOut(0.19, 1900, 640) },
  erase3: { level: 0.08, length: 0.3, label: 'Легке згасання', make: fadeOut(0.21, 2700, 980) },
};

export function renderTech(name: SoundName, rate: number, keys: Keys = 'holo'): Float32Array {
  const def = TECH[name], s = new Sheet(rate, def.length, [...name].reduce((h, c) => (h * 33 + c.charCodeAt(0)) % 2147483646, 11) + 1);
  def.make(s, keys);
  return s.finish(def.level);
}

/** Далекий сигнал для фону: одна-дві м'які ноти, що розчиняються. */
export function blip(rate: number, variant: number): Float32Array {
  const s = new Sheet(rate, 2.6, 5 + variant * 17), root = [587.3, 440, 659.3, 493.9][variant % 4];
  s.tone(0, root, 0.32, 0.6); s.tone(0, root * 1.003, 0.4, 0.4);
  if (variant % 2) s.tone(0.34, root * 1.5, 0.34, 0.42);
  return s.finish(0.4);
}
