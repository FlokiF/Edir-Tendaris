// Звуки програми. Синтезуються з формул просто тут: жодних чужих записів, файлів і ліцензій.
// Характер: дерево, папір, перо, сургуч. Коротко, м’яко, без різких верхів.
export type Group = 'buttons' | 'interface' | 'saves' | 'typing';
export interface Sound { group: Group; label: string; /** Що важливіше, коли кілька звуків збіглися. */ rank: number; level: number; make: (s: Sheet) => void; length: number }

/** Чернетка звуку: масив відліків і прості інструменти. */
export class Sheet {
  readonly data: Float32Array;
  private seed = 7;
  constructor(readonly rate: number, seconds: number) { this.data = new Float32Array(Math.ceil(rate * seconds)); }
  private random() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed / 1073741823.5) - 1; }

  /** Тон, що згасає: удар по дереву чи дзвін залежно від частоти й часу згасання. */
  tone(at: number, freq: number, decay: number, amp: number, glide = 1) {
    const from = Math.round(at * this.rate);
    const attack = Math.max(1, Math.round(this.rate * 0.0025));
    let phase = 0;
    for (let i = from, k = 0; i < this.data.length; i++, k++) {
      const t = k / this.rate;
      const env = Math.exp(-t / decay) * Math.min(1, k / attack);
      if (t > decay * 9) break;
      phase += (2 * Math.PI * freq * Math.pow(glide, Math.min(1, t / (decay * 2)))) / this.rate;
      this.data[i] += Math.sin(phase) * env * amp;
    }
  }

  /** Шурхіт: смуга шуму, що пливе від однієї частоти до іншої. grain додає паперову нерівність. */
  rustle(at: number, seconds: number, amp: number, lowHz: number, highHz: number, grain = 0) {
    const from = Math.round(at * this.rate);
    const n = Math.round(seconds * this.rate);
    let a = 0, b = 0, g = 1, target = 1;
    for (let k = 0; k < n && from + k < this.data.length; k++) {
      const x = k / n;
      const centre = lowHz * Math.pow(highHz / lowHz, x);
      const f = 2 * Math.sin((Math.PI * Math.min(centre, this.rate / 7)) / this.rate);
      if (grain && k % 180 === 0) target = 1 - grain * Math.abs(this.random());
      g += (target - g) * 0.02;
      const input = this.random();
      a += f * b;
      b += f * (input - a - 0.9 * b);
      const env = Math.sin(Math.PI * Math.pow(x, 0.7));
      this.data[from + k] += b * env * env * amp * g;
    }
  }

  /** Тепло невеликої кімнати, рівень піку та м’який кінець без клацання. */
  finish(level: number) {
    const { data, rate } = this;
    for (const [ms, gain] of [[13, 0.16], [29, 0.1], [47, 0.06]]) {
      const d = Math.round((rate * ms) / 1000);
      let low = 0;
      for (let i = data.length - 1; i >= d; i--) { low += (data[i - d] - low) * 0.35; data[i] += low * gain; }
    }
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    const k = peak ? level / peak : 0;
    const fade = Math.min(data.length, Math.round(rate * 0.012));
    for (let i = 0; i < data.length; i++) data[i] *= k * Math.min(1, (data.length - 1 - i) / fade);
    return data;
  }
}

const wood = (s: Sheet, at: number, pitch: number, amp = 1) => {
  s.tone(at, 330 * pitch, 0.016, amp);
  s.tone(at, 790 * pitch, 0.009, amp * 0.45);
  s.rustle(at, 0.012, amp * 0.5, 1800, 900);
};
const bell = (s: Sheet, at: number, freq: number, amp: number, decay = 0.17) => {
  s.tone(at, freq, decay, amp);
  s.tone(at, freq * 2.01, decay * 0.5, amp * 0.22);
  s.tone(at, freq * 3.02, decay * 0.25, amp * 0.07);
};
/** Новий запис: шелест сторінки й тиха квінта. */
const born = (root: number) => (s: Sheet) => {
  s.rustle(0, 0.17, 0.5, 900, 2600, 0.6);
  bell(s, 0.06, root, 0.6, 0.16);
  bell(s, 0.15, root * 1.5, 0.5, 0.2);
};

export const SOUNDS = {
  tap: { group: 'buttons', label: 'Кнопка', rank: 1, level: 0.2, length: 0.12, make: (s) => wood(s, 0, 1) },
  pick: { group: 'buttons', label: 'Вибір зі списку', rank: 3, level: 0.16, length: 0.11, make: (s) => wood(s, 0, 1.35) },
  on: { group: 'buttons', label: 'Перемикач увімкнено', rank: 3, level: 0.18, length: 0.17, make: (s) => { wood(s, 0, 0.95, 0.7); wood(s, 0.05, 1.4); } },
  off: { group: 'buttons', label: 'Перемикач вимкнено', rank: 3, level: 0.18, length: 0.17, make: (s) => { wood(s, 0, 1.3, 0.8); wood(s, 0.05, 0.85); } },
  menuOpen: { group: 'interface', label: 'Меню відкрито', rank: 4, level: 0.11, length: 0.16, make: (s) => s.rustle(0, 0.11, 1, 700, 2100, 0.4) },
  menuClose: { group: 'interface', label: 'Меню закрито', rank: 2, level: 0.09, length: 0.14, make: (s) => s.rustle(0, 0.09, 1, 1900, 650, 0.4) },
  tab: { group: 'interface', label: 'Перехід між розділами', rank: 3, level: 0.13, length: 0.22, make: (s) => { s.rustle(0, 0.15, 1, 1000, 3000, 0.7); s.tone(0.1, 210, 0.014, 0.25); } },
  move: { group: 'interface', label: 'Переміщення', rank: 7, level: 0.13, length: 0.24, make: (s) => { s.rustle(0, 0.16, 1, 700, 1500, 0.5); wood(s, 0.13, 0.75, 0.5); } },
  windowOpen: { group: 'interface', label: 'Вікно відкрито', rank: 5, level: 0.15, length: 0.36, make: (s) => { s.rustle(0, 0.26, 1, 520, 2300, 0.75); s.tone(0.2, 165, 0.03, 0.35); } },
  windowClose: { group: 'interface', label: 'Вікно закрито', rank: 3, level: 0.12, length: 0.28, make: (s) => { s.rustle(0, 0.18, 1, 2000, 480, 0.7); s.tone(0.14, 140, 0.028, 0.45); } },
  confirm: { group: 'saves', label: 'Підтвердження', rank: 6, level: 0.2, length: 0.6, make: (s) => { s.tone(0, 118, 0.05, 1, 0.8); wood(s, 0.004, 0.7, 0.5); bell(s, 0.05, 587.3, 0.28, 0.13); } },
  save: { group: 'saves', label: 'Текст збережено', rank: 2, level: 0.09, length: 0.42, make: (s) => { s.rustle(0, 0.09, 0.8, 2100, 3300, 0.8); s.rustle(0.1, 0.13, 0.9, 2600, 1700, 0.8); bell(s, 0.17, 880, 0.16, 0.07); } },
  create: { group: 'saves', label: 'Новий запис', rank: 8, level: 0.17, length: 1.1, make: born(392) },
  createCharacter: { group: 'saves', label: 'Новий персонаж', rank: 9, level: 0.17, length: 1.1, make: born(440) },
  createState: { group: 'saves', label: 'Нова держава', rank: 9, level: 0.19, length: 1.2, make: (s) => { s.tone(0, 98, 0.07, 0.7, 0.85); born(293.7)(s); } },
  createPlace: { group: 'saves', label: 'Нове місце', rank: 9, level: 0.17, length: 1.1, make: born(349.2) },
  remove: { group: 'saves', label: 'Видалення чи архів', rank: 9, level: 0.18, length: 0.45, make: (s) => { s.rustle(0, 0.24, 0.9, 1500, 330, 0.85); s.tone(0.17, 110, 0.045, 0.9, 0.7); } },
  error: { group: 'saves', label: 'Помилка', rank: 10, level: 0.2, length: 0.42, make: (s) => { s.tone(0, 196, 0.045, 1, 0.92); s.tone(0.12, 155.6, 0.06, 1, 0.9); wood(s, 0, 0.6, 0.35); wood(s, 0.12, 0.5, 0.35); } },
  // Перо по паперу: короткі різні дотики, щоб набір не звучав механічно.
  quill1: { group: 'typing', label: 'Перо, легкий дотик', rank: 0, level: 0.075, length: 0.09, make: (s) => s.rustle(0, 0.05, 1, 2300, 3000, 0.7) },
  quill2: { group: 'typing', label: 'Перо, коротка риска', rank: 0, level: 0.07, length: 0.1, make: (s) => { s.rustle(0, 0.062, 1, 2900, 2000, 0.8); s.tone(0, 240, 0.006, 0.12); } },
  quill3: { group: 'typing', label: 'Перо, м’який штрих', rank: 0, level: 0.06, length: 0.11, make: (s) => s.rustle(0, 0.075, 1, 1700, 2500, 0.85) },
  quill4: { group: 'typing', label: 'Перо, крапка', rank: 0, level: 0.07, length: 0.08, make: (s) => { s.rustle(0, 0.03, 1, 2100, 1500, 0.4); s.tone(0.002, 310, 0.007, 0.2); } },
  quill5: { group: 'typing', label: 'Перо, петля', rank: 0, level: 0.06, length: 0.12, make: (s) => { s.rustle(0, 0.04, 0.8, 2000, 3100, 0.7); s.rustle(0.035, 0.05, 1, 3000, 2200, 0.7); } },
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

export function render(name: SoundName, rate: number): Float32Array {
  const def: Sound = SOUNDS[name];
  const sheet = new Sheet(rate, def.length);
  def.make(sheet);
  return sheet.finish(def.level);
}

/** Сторінка, що перегортається далеко в залі: для фону. variant — інша тривалість і нерівність. */
export function farPage(rate: number, variant: number): Float32Array {
  const s = new Sheet(rate, 1.5);
  for (let i = 0; i <= variant; i++) s.rustle(0, 0.01, 0, 900, 900);
  const slow = [0.42, 0.6, 0.34, 0.5][variant % 4];
  s.rustle(0.02, slow, 1, 380 + variant * 60, 1700 - variant * 90, 0.8);
  s.rustle(slow * 0.7, slow * 0.6, 0.55, 1300, 520, 0.85);
  return s.finish(0.5);
}
/** Поодиноке потріскування вогню. */
export function ember(rate: number, variant: number): Float32Array {
  const s = new Sheet(rate, 0.3);
  s.rustle(0, 0.018 + variant * 0.006, 1, 1500 - variant * 200, 700, 0.3);
  s.tone(0.002, 180 + variant * 40, 0.012, 0.5, 0.8);
  if (variant % 2) s.rustle(0.07, 0.014, 0.5, 1100, 600, 0.3);
  return s.finish(0.4);
}

/** Шум, що зациклюється без шва: кінець перетікає в початок. */
export function loopNoise(rate: number, seconds: number, tilt: number, seed: number): Float32Array {
  const n = Math.round(rate * seconds), over = Math.round(rate * 0.8);
  const all = new Float32Array(n + over);
  let s = seed, low = 0;
  for (let i = 0; i < all.length; i++) {
    s = (s * 16807) % 2147483647;
    const white = s / 1073741823.5 - 1;
    low += (white - low) * tilt;
    all[i] = low;
  }
  const out = all.slice(0, n);
  for (let i = 0; i < over; i++) {
    const x = (i / over) * (Math.PI / 2);
    out[i] = all[i] * Math.sin(x) + all[n + i] * Math.cos(x);
  }
  let sum = 0;
  for (const v of out) sum += v * v;
  const k = 0.25 / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}
