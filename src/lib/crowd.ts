// Гул багатьох голосів за стіною великої зали. Жодних записів: кожен «голос» — джерело звуку й два резонатори, що
// перебирають випадкові склади без мови й слів; стіна забирає верхи, зала додає луну. Дві петлі різної довжини
// накладаються, тож разом не повторюються хвилинами. Рахується раз на запуск, частинами, щоб не спиняти вікна.
export const CROWD_RATE = 12000;
/** Довжини петель у секундах: разом збігаються лише через кілька хвилин. */
export const CROWD_LOOPS = [19.3, 23.9];
const OVER = 1.6;
/** Склади: лише перші два резонанси, без приголосних, з яких складаються слова. */
const MOUTH: [number, number][] = [[690, 1120], [480, 860], [330, 760], [420, 1500], [560, 1350], [300, 1750]];

const rng = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

function voice(out: Float32Array, rate: number, seed: number) {
  const r = rng(seed), high = r() > 0.6, base = high ? 165 + r() * 55 : 92 + r() * 48, near = 0.45 + r() * 0.75, lively = 0.8 + r() * 0.5;
  let i = Math.round(r() * 1.6 * rate), phase = 0;
  let a1 = 0, b1 = 0, a2 = 0, b2 = 0, f1 = 500, f2 = 1000;
  while (i < out.length) {
    // Репліка: кілька складів на одному подиху, голос поступово опускається.
    const count = 4 + Math.floor(r() * 13), loud = near * (0.7 + r() * 0.6);
    for (let s = 0; s < count && i < out.length; s++) {
      const len = Math.round((0.11 + r() * 0.15) / lively * rate), [t1, t2] = MOUTH[Math.floor(r() * MOUTH.length)], stress = 0.55 + r() * 0.6;
      const pitch = base * (1.16 - (0.26 * s) / count) * (0.93 + r() * 0.2), open = 0.62 + r() * 0.25;
      for (let k = 0; k < len && i < out.length; k++, i++) {
        const x = k / len, env = smooth(x / 0.22) * smooth((1 - x) / 0.38);
        f1 += (t1 - f1) * 0.0045; f2 += (t2 - f2) * 0.0045;
        phase += (pitch * (1 + 0.05 * Math.sin(Math.PI * x))) / rate;
        if (phase >= 1) phase -= 1;
        // Голосова щілина: плавно відкривається, різкіше закривається; трохи подиху.
        const g = phase < open ? Math.sin((Math.PI * phase) / open) ** 2 : 0, src = (g - 0.38) + (r() - 0.5) * 0.12;
        const c1 = 2 * Math.sin((Math.PI * f1) / rate), c2 = 2 * Math.sin((Math.PI * f2) / rate);
        a1 += c1 * b1; b1 += c1 * (src - a1 - 0.2 * b1);
        a2 += c2 * b2; b2 += c2 * (src - a2 - 0.16 * b2);
        out[i] += (b1 + b2 * 0.4) * env * stress * loud;
      }
    }
    i += Math.round((0.25 + r() * r() * 2.6) * rate);
  }
}

/** Зала: чотири гребінки й два розмивачі; кожен відгук темніший за попередній. */
function hall(x: Float32Array, rate: number): Float32Array {
  const wet = new Float32Array(x.length);
  for (const ms of [41.3, 47.9, 53.7, 61.1]) {
    const d = Math.round((rate * ms) / 1000), line = new Float32Array(d);
    let low = 0;
    for (let i = 0, p = 0; i < x.length; i++) { const y = line[p]; low += (y - low) * 0.42; line[p] = x[i] + low * 0.8; wet[i] += y * 0.25; p = p + 1 === d ? 0 : p + 1; }
  }
  for (const ms of [12.7, 5.1]) {
    const d = Math.round((rate * ms) / 1000), line = new Float32Array(d);
    for (let i = 0, p = 0; i < x.length; i++) { const v = line[p], y = v - 0.6 * wet[i]; line[p] = wet[i] + 0.6 * y; wet[i] = y; p = p + 1 === d ? 0 : p + 1; }
  }
  for (let i = 0; i < x.length; i++) wet[i] = wet[i] * 0.85 + x[i] * 0.3;
  return wet;
}

/** Одна петля. Кроки віддаються назовні, щоб між ними вікно встигало перемалюватися. */
export function* crowdLoop(seconds: number, seed: number, voices = 13, rate = CROWD_RATE): Generator<void, Float32Array> {
  const n = Math.round(seconds * rate), over = Math.round(OVER * rate), all = new Float32Array(n + over);
  for (let v = 0; v < voices; v++) { voice(all, rate, seed + v * 7919); yield; }
  const wet = hall(all, rate);
  yield;
  // Стіна між залами: лишається гул, зникає розбірливість.
  const lp = 1 - Math.exp((-2 * Math.PI * 640) / rate), hp = 1 - Math.exp((-2 * Math.PI * 95) / rate);
  let p1 = 0, p2 = 0, p3 = 0, dc = 0;
  for (let i = 0; i < wet.length; i++) { p1 += (wet[i] - p1) * lp; p2 += (p1 - p2) * lp; p3 += (p2 - p3) * lp; dc += (p3 - dc) * hp; wet[i] = p3 - dc; }
  const out = wet.slice(0, n);
  for (let i = 0; i < over; i++) { const x = (i / over) * (Math.PI / 2); out[i] = wet[i] * Math.sin(x) + wet[n + i] * Math.cos(x); }
  yield;
  // Рівень: коли сперечаються гучніше, це чути, але без стрибків. Згладжування ходить по колу, тож шов не чутно.
  let power = 0;
  const slow = 1 - Math.exp(-1 / (rate * 0.4));
  const follow = new Float32Array(n);
  for (let turn = 0; turn < 2; turn++) for (let i = 0; i < n; i++) { power += (out[i] * out[i] - power) * slow; follow[i] = power; }
  const lag = Math.round(rate * 0.3);
  let sum = 0;
  for (let i = 0; i < n; i++) { out[i] /= Math.pow(Math.sqrt(follow[(i + lag) % n]) + 1e-6, 0.86); sum += out[i] * out[i]; }
  const k = 0.25 / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * k * 0.9) / 0.9;
  return out;
}

let made: Promise<Float32Array[]> | null = null;
export function crowd(): Promise<Float32Array[]> {
  return (made ??= (async () => {
    const out: Float32Array[] = [];
    for (const [i, seconds] of CROWD_LOOPS.entries()) {
      const g = crowdLoop(seconds, 40213 + i * 90001);
      for (;;) {
        const s = g.next();
        if (s.done) { out.push(s.value); break; }
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return out;
  })());
}
