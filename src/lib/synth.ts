// Звуки програми. Синтезуються з формул просто тут: жодних чужих записів, файлів і ліцензій.
// Характер: дерево, папір, перо, сургуч. Коротко, м’яко, без різких верхів.
export type Group = 'buttons' | 'interface' | 'saves' | 'politics' | 'game' | 'typing' | 'erasing';
/** Категорії політичних звуків: кожну можна вимкнути окремо. */
export type Cue = 'war' | 'ally' | 'trade' | 'vassal' | 'treaty' | 'influence';
export interface Sound { group: Group; cue?: Cue; label: string; /** Що важливіше, коли кілька звуків збіглися. */ rank: number; level: number; make: (s: Sheet, pen: Pen) => void; length: number }

/** Чим пишемо: той самий рух, інший кінчик. */
export type PenKind = 'quill' | 'steel' | 'soft';
interface Pen { label: string; body: number; bright: number; rasp: number; tip: number; level: number }
export const PENS: Record<PenKind, Pen> = {
  quill: { label: 'гусяче перо', body: 1, bright: 1, rasp: 1, tip: 1, level: 1 },
  steel: { label: 'сталеве перо, гостріше', body: 1.22, bright: 1.24, rasp: 1.2, tip: 1.25, level: 0.92 },
  soft: { label: 'стерте перо, м’якше', body: 0.84, bright: 0.72, rasp: 0.8, tip: 0.6, level: 0.9 },
};

/** Чернетка звуку: масив відліків і прості інструменти. */
export class Sheet {
  readonly data: Float32Array;
  constructor(readonly rate: number, seconds: number, private seed = 7) { this.data = new Float32Array(Math.ceil(rate * seconds)); }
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

  /**
   * Безперервний штрих по пергаменту: шум тертя, чия яскравість і сила йдуть за швидкістю руки.
   * humps — рухи руки [коли, як довго, як швидко] у частках штриха. Початок і кінець завжди плавні.
   */
  stroke(o: { seconds: number; low: number; high: number; body: number; grain: number; attack: number; release: number; floor: number; humps: [number, number, number][] }) {
    const { rate, data } = this;
    const n = Math.min(data.length, Math.round(o.seconds * rate));
    const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
    let a = 0, b = 0, c = 0, d = 0, soft = 0, soft2 = 0, grain = 0, slow = 0;
    const kGrain = 1 - Math.exp((-2 * Math.PI * 70) / rate), kSlow = 1 - Math.exp((-2 * Math.PI * 11) / rate), kSoft = 1 - Math.exp((-2 * Math.PI * o.high) / rate);
    const bodyF = 2 * Math.sin((Math.PI * o.body) / rate);
    for (let i = 0; i < n; i++) {
      const x = i / n, t = i / rate;
      let speed = o.floor;
      for (const [at, width, fast] of o.humps) { const u = Math.abs(x - at) / width; if (u < 1) speed += (fast * (1 + Math.cos(Math.PI * u))) / 2; }
      const white = this.random();
      // Нерівність пергаменту: дрібне зерно й повільніші хвилі натиску.
      grain += (Math.abs(this.random()) * 2 - 1 - grain) * kGrain;
      slow += (this.random() - slow) * kSlow;
      const f = 2 * Math.sin((Math.PI * Math.min(o.low + (o.high - o.low) * Math.min(1, speed), rate / 7)) / rate);
      a += f * b; b += f * (white - a - 1.1 * b);
      c += bodyF * d; d += bodyF * (white - c - 1.2 * d);
      soft += (b + d * 0.6 - soft) * kSoft;
      soft2 += (soft - soft2) * kSoft;
      const env = smooth(t / o.attack) * smooth((o.seconds - t) / o.release);
      data[i] += soft2 * env * Math.pow(Math.min(1.2, speed), 1.2) * Math.max(0.15, 1 + grain * o.grain * 3 + slow * o.grain * 3);
    }
  }

  /**
   * Одна риска пера на одну літеру: кінчик торкається аркуша, дряпає волокна й відривається.
   * Дряпання — не рівний шум, а сотні дрібних зачеплень за волокна (перо то застрягає, то зривається),
   * тому чути шаркання, а не шипіння. Наприкінці коротко відгукується стіл під папером.
   */
  nib(o: { touch: number; seconds: number; from: number; to: number; rasp: number; push: number; lift?: number }, pen: Pen) {
    const { rate, data } = this;
    // Дотик: глухий удар по столу крізь папір і сам кінчик. Без металевого «клац».
    this.tone(0, 172 * pen.body, 0.013, o.touch * 0.85, 0.8);
    this.tone(0, 415 * pen.body, 0.007, o.touch * 0.65, 0.85);
    this.rustle(0, 0.011, o.touch * 1.5 * pen.tip, 1500 * pen.bright, 2600 * pen.bright);
    const from = Math.round(rate * 0.004), n = Math.round(o.seconds * rate), tail = Math.round(rate * 0.17);
    let a = 0, b = 0, c = 0, d = 0, e = 0, lp = 0, lp2 = 0, catching = 0, jolt = 0;
    const cut = 1 - Math.exp((-2 * Math.PI * 5200 * pen.bright) / rate), fade = Math.exp(-1 / (rate * 0.0042)), hold = Math.exp(-1 / (rate * 0.0009));
    for (let i = 0; i < n + tail && from + i < data.length; i++) {
      const x = Math.min(1, i / n), t = i / rate;
      // Швидкість руки: стрімкий початок, нерівна середина, відрив.
      const rise = Math.min(1, t / 0.006), speed = rise * Math.pow(1 - x, 0.75) * (1 + o.push * Math.sin(Math.PI * Math.min(1, x * 1.4)) ** 2);
      // Зачеплення: що швидше рух, то частіше перо зривається з волокна.
      if (Math.abs(this.random()) < ((150 + 420 * speed) * o.rasp) / rate) jolt = 0.45 + 0.55 * Math.abs(this.random());
      catching = Math.max(catching * fade, jolt); jolt *= hold; if (jolt < 0.02) jolt = 0;
      const white = this.random(), centre = o.from * Math.pow(o.to / o.from, x) * pen.bright * (0.9 + 0.2 * catching);
      const f = 2 * Math.sin((Math.PI * Math.min(centre, rate / 7)) / rate);
      a += f * b; b += f * (white - a - 0.75 * b);
      const g = 2 * Math.sin((Math.PI * 760 * pen.body) / rate);
      c += g * d; d += g * (white - c - 0.8 * d);
      const scratch = (b * 1.15 + d * 0.55 * pen.body) * speed * (0.2 + 1.05 * catching * pen.rasp);
      // Відгук паперу: тихий, темніший, стихає сам.
      e += (scratch * 0.5 - e) * 0.16;
      const ring = i > n * 0.35 ? (d * 0.1 + b * 0.035) * Math.exp(-(i - n * 0.35) / (rate * 0.042)) * Math.min(1, (i - n * 0.35) / (rate * 0.01)) : 0;
      lp += (scratch + e * 0.4 + ring - lp) * cut;
      lp2 += (lp - lp2) * cut;
      data[from + i] += lp2 * 1.5;
    }
    // Легкий дотик під час відриву: чути, що риска закінчилася, а не обірвалася.
    if (o.lift) this.tone(0.004 + o.seconds * 0.96, 330 * pen.body, 0.005, o.lift * 0.5, 0.9);
  }

  /** Барабан чи литавра: шкіра просідає в тоні, корпус гуде нижче, паличка торкається м’яко. */
  drum(at: number, freq: number, amp: number, decay = 0.2) {
    this.tone(at, freq * 1.35, decay * 0.35, amp * 0.55, 0.62);
    this.tone(at, freq, decay, amp, 0.86);
    this.tone(at, freq * 1.59, decay * 0.45, amp * 0.28, 0.94);
    this.rustle(at, 0.03, amp * 0.35, 900, 260);
  }

  /** Ріг здалеку: гармоніки розкриваються разом із подихом і так само згасають. */
  horn(at: number, seconds: number, freq: number, amp: number, bright = 1) {
    const from = Math.round(at * this.rate), n = Math.round(seconds * this.rate);
    const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
    let phase = 0, breath = 0;
    for (let k = 0; k < n && from + k < this.data.length; k++) {
      const t = k / this.rate, x = k / n, env = smooth(t / 0.09) * smooth((1 - x) / 0.45);
      breath += (this.random() - breath) * 0.004;
      phase += (2 * Math.PI * freq * (1 - 0.018 * Math.exp(-t / 0.05)) * (1 + 0.0022 * Math.sin(2 * Math.PI * 4.6 * t) + breath * 0.02)) / this.rate;
      let v = 0;
      for (let h = 1; h <= 6; h++) v += (Math.sin(phase * h) * Math.pow(env * 0.85 * bright, (h - 1) * 0.75)) / (h * (h > 3 ? 1.6 : 1));
      this.data[from + k] += v * env * amp;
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
type Humps = [number, number, number][];
type Nib = Parameters<Sheet['nib']>[0];
const nib = (o: Nib) => (s: Sheet, pen: Pen) => s.nib(o, pen);
const scrape = (seconds: number, humps: Humps) => (s: Sheet) => s.stroke({ seconds, humps, low: 520, high: 1250, body: 330, grain: 0.42, attack: 0.07, release: 0.17, floor: 0.12 });
/** Печатка по сургучу. */
const stamp = (s: Sheet, at: number, amp = 1) => { s.tone(at, 104, 0.05, amp, 0.78); s.tone(at, 236, 0.018, amp * 0.5, 0.85); s.rustle(at, 0.045, amp * 0.55, 1300, 420, 0.3); };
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
  // Політичні події: коротко, з вагою події, але не голосніше за решту програми.
  polWar: { group: 'politics', cue: 'war', label: 'Оголошення війни', rank: 14, level: 0.3, length: 2.1, make: (s) => { s.drum(0, 88, 1, 0.24); s.drum(0.27, 82, 0.72, 0.2); s.drum(0.44, 77, 1, 0.32); s.horn(0.36, 1.45, 110, 0.34, 1); s.horn(0.42, 1.35, 164.8, 0.17, 0.85); } },
  polPeace: { group: 'politics', cue: 'war', label: 'Мир або перемир’я', rank: 13, level: 0.22, length: 2.6, make: (s) => { s.horn(0, 1.7, 196, 0.2, 0.45); s.horn(0.12, 1.7, 293.7, 0.13, 0.4); bell(s, 0.3, 392, 0.55, 0.42); bell(s, 0.72, 587.3, 0.42, 0.5); } },
  polAlly: { group: 'politics', cue: 'ally', label: 'Створення союзу', rank: 13, level: 0.24, length: 2.1, make: (s) => { stamp(s, 0, 0.75); bell(s, 0.13, 440, 0.7, 0.36); bell(s, 0.15, 659.3, 0.34, 0.3); bell(s, 0.46, 880, 0.24, 0.32); } },
  polAllyEnd: { group: 'politics', cue: 'ally', label: 'Розрив союзу', rank: 13, level: 0.24, length: 1.5, make: (s) => { s.rustle(0, 0.09, 1, 2400, 900, 0.9); s.rustle(0.1, 0.17, 0.85, 1900, 420, 0.95); s.tone(0.27, 98, 0.09, 0.9, 0.78); bell(s, 0.29, 311.1, 0.3, 0.2); bell(s, 0.31, 329.6, 0.18, 0.16); } },
  polTrade: { group: 'politics', cue: 'trade', label: 'Початок торгівлі', rank: 12, level: 0.17, length: 0.95, make: (s) => { for (const [at, f, a] of [[0, 1480, 0.6], [0.075, 1865, 0.5], [0.13, 1661, 0.42], [0.24, 2093, 0.3]]) { s.tone(at, f, 0.05, a); s.tone(at, f * 1.48, 0.03, a * 0.4); s.rustle(at, 0.01, a * 0.4, 2600, 1800); } wood(s, 0.2, 0.62, 0.55); } },
  polTradeEnd: { group: 'politics', cue: 'trade', label: 'Розрив торгівлі', rank: 12, level: 0.19, length: 0.9, make: (s) => { s.rustle(0, 0.14, 0.7, 1600, 520, 0.8); wood(s, 0.13, 0.5, 1); s.tone(0.13, 122, 0.06, 0.9, 0.8); s.tone(0.21, 1245, 0.035, 0.16); } },
  polVassal: { group: 'politics', cue: 'vassal', label: 'Зміна васального статусу', rank: 13, level: 0.24, length: 1.9, make: (s) => { s.drum(0, 78, 0.8, 0.2); s.horn(0.1, 1.2, 146.8, 0.26, 0.7); bell(s, 0.34, 293.7, 0.3, 0.32); } },
  polTreaty: { group: 'politics', cue: 'treaty', label: 'Дипломатична угода', rank: 12, level: 0.21, length: 0.95, make: (s) => { s.rustle(0, 0.2, 0.8, 800, 2300, 0.75); s.rustle(0.2, 0.12, 0.5, 1700, 900, 0.8); stamp(s, 0.4, 1); } },
  polInfluence: { group: 'politics', cue: 'influence', label: 'Різка зміна ставлення знаті', rank: 12, level: 0.18, length: 1.3, make: (s) => { s.rustle(0, 0.34, 0.5, 420, 760, 0.6); s.tone(0.05, 116.5, 0.16, 0.9, 0.94); s.tone(0.3, 174.6, 0.18, 0.6, 1.03); s.tone(0.3, 349.2, 0.1, 0.16); } },
  // Настільна гра
  gameDice: { group: 'game', label: 'Кидок кубиків', rank: 12, level: 0.2, length: 0.75, make: (s) => { for (const [at, k, a] of [[0, 1.5, 0.6], [0.07, 1.2, 0.8], [0.15, 1.7, 0.7], [0.25, 1.3, 1], [0.38, 1.1, 0.55], [0.49, 1.4, 0.3]]) { wood(s, at, k, a); s.rustle(at, 0.02, a * 0.3, 2400, 1500); } } },
  gameSpell: { group: 'game', label: 'Закляття вдалося', rank: 14, level: 0.2, length: 1.9, make: (s) => { s.rustle(0, 0.5, 0.6, 500, 2600, 0.5); s.tone(0.05, 196, 0.2, 0.6, 1.06); bell(s, 0.3, 392, 0.5, 0.35); bell(s, 0.42, 587.3, 0.4, 0.34); bell(s, 0.56, 784, 0.28, 0.36); } },
  gameFail: { group: 'game', label: 'Закляття не вдалося', rank: 14, level: 0.2, length: 0.9, make: (s) => { s.rustle(0, 0.3, 0.8, 2200, 380, 0.8); s.tone(0.1, 174.6, 0.12, 0.8, 0.8); s.tone(0.2, 130.8, 0.14, 0.7, 0.82); } },
  gameHurt: { group: 'game', label: 'Отримано шкоду', rank: 13, level: 0.26, length: 0.7, make: (s) => { s.drum(0, 74, 1, 0.16); s.rustle(0, 0.1, 0.6, 1300, 420, 0.9); s.tone(0.03, 92, 0.1, 0.7, 0.8); } },
  gameHeal: { group: 'game', label: 'Відновлення', rank: 13, level: 0.18, length: 1.5, make: (s) => { s.tone(0, 261.6, 0.25, 0.5, 1.01); bell(s, 0.08, 523.3, 0.42, 0.3); bell(s, 0.26, 659.3, 0.34, 0.34); } },
  gameRise: { group: 'game', label: 'Розвиток персонажа', rank: 15, level: 0.22, length: 2.4, make: (s) => { s.horn(0, 1.1, 196, 0.16, 0.6); [392, 493.9, 587.3, 784].forEach((f, i) => bell(s, 0.16 + i * 0.13, f, 0.5 - i * 0.06, 0.42)); } },
  // Перо по пергаменту: одна літера — одна завершена риска. Дванадцять різних, щоб набір не звучав механічно.
  quill1: { group: 'typing', label: 'Риска вниз', rank: 0, level: 0.3, length: 0.26, make: nib({ touch: 0.62, seconds: 0.082, from: 2900, to: 1750, rasp: 1, push: 0.35 }) },
  quill2: { group: 'typing', label: 'Риска вгору', rank: 0, level: 0.27, length: 0.24, make: nib({ touch: 0.44, seconds: 0.068, from: 2100, to: 3300, rasp: 1.1, push: 0.6 }) },
  quill3: { group: 'typing', label: 'Коротка риска', rank: 0, level: 0.29, length: 0.21, make: nib({ touch: 0.55, seconds: 0.05, from: 2700, to: 2000, rasp: 0.9, push: 0.2 }) },
  quill4: { group: 'typing', label: 'Петля', rank: 0, level: 0.28, length: 0.29, make: nib({ touch: 0.5, seconds: 0.112, from: 2300, to: 2700, rasp: 0.85, push: 0.95 }) },
  quill5: { group: 'typing', label: 'Гачок', rank: 0, level: 0.28, length: 0.25, make: nib({ touch: 0.55, seconds: 0.074, from: 3200, to: 2200, rasp: 1.25, push: 0.1, lift: 0.3 }) },
  quill6: { group: 'typing', label: 'Натиск', rank: 0, level: 0.31, length: 0.28, make: nib({ touch: 0.8, seconds: 0.094, from: 2200, to: 1500, rasp: 0.8, push: 0.5 }) },
  quill7: { group: 'typing', label: 'Легкий розчерк', rank: 0, level: 0.25, length: 0.26, make: nib({ touch: 0.32, seconds: 0.09, from: 2600, to: 3400, rasp: 1.3, push: 0.75 }) },
  quill8: { group: 'typing', label: 'Злам риски', rank: 0, level: 0.29, length: 0.25, make: nib({ touch: 0.6, seconds: 0.06, from: 3400, to: 1900, rasp: 1.05, push: 0, lift: 0.45 }) },
  quill9: { group: 'typing', label: 'Дуга', rank: 0, level: 0.27, length: 0.28, make: nib({ touch: 0.46, seconds: 0.1, from: 2000, to: 2500, rasp: 1, push: 0.8 }) },
  quillDot: { group: 'typing', label: 'Крапка', rank: 0, level: 0.27, length: 0.18, make: nib({ touch: 0.75, seconds: 0.034, from: 2500, to: 1700, rasp: 1, push: 0 }) },
  quillSpace: { group: 'typing', label: 'Між словами', rank: 0, level: 0.13, length: 0.2, make: nib({ touch: 0.5, seconds: 0.04, from: 1700, to: 1300, rasp: 0.55, push: 0 }) },
  quillLine: { group: 'typing', label: 'Новий рядок', rank: 0, level: 0.29, length: 0.36, make: nib({ touch: 0.6, seconds: 0.17, from: 1900, to: 3200, rasp: 1.05, push: 1.1, lift: 0.35 }) },
  // Стирання: ширший, глухіший рух туди й назад, як ножем чи пемзою по чорнилу.
  erase1: { group: 'erasing', label: 'Стирання, рух туди й назад', rank: 0, level: 0.115, length: 0.52, make: scrape(0.44, [[0.27, 0.27, 0.75], [0.72, 0.27, 0.6]]) },
  erase2: { group: 'erasing', label: 'Стирання, один рух', rank: 0, level: 0.11, length: 0.42, make: scrape(0.34, [[0.45, 0.45, 0.8]]) },
  erase3: { group: 'erasing', label: 'Стирання, легкий дотик', rank: 0, level: 0.1, length: 0.48, make: scrape(0.4, [[0.22, 0.2, 0.5], [0.52, 0.22, 0.65], [0.82, 0.18, 0.4]]) },
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

export function render(name: SoundName, rate: number, pen: PenKind = 'quill'): Float32Array {
  const def: Sound = SOUNDS[name], kind = PENS[pen] || PENS.quill;
  // Кожна риска має власний малюнок волокон.
  const sheet = new Sheet(rate, def.length, [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1);
  def.make(sheet, kind);
  return sheet.finish(def.level * (def.group === 'typing' ? kind.level : 1));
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

/** Глухий рух у сусідній залі: лава, кухоль на стіл, важкі двері. */
export function thud(rate: number, variant: number): Float32Array {
  const s = new Sheet(rate, 0.9, 7 + variant * 13);
  s.tone(0, 64 + variant * 11, 0.07, 1, 0.82);
  s.tone(0.004, 131 + variant * 17, 0.03, 0.4, 0.88);
  s.rustle(0, 0.16 + variant * 0.05, 0.55, 210, 120, 0.5);
  if (variant % 2) s.tone(0.17, 74, 0.05, 0.55, 0.85);
  return s.finish(0.45);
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
