// Фонова атмосфера. Кожна сцена — це набір спільних шарів (вітер, листя, повітря зали, тони, папір, вогонь),
// що складаються наживо, тож файлів, шва циклу й гучних подій немає. Одночасно звучить одна сцена;
// перехід між ними — плавне згасання старої під новою.
import { loopNoise, farPage, ember, thud } from './synth';
import { blip } from './synthTech';
import { crowd, CROWD_RATE } from './crowd';
import type { Scene } from './sections';

export interface Ambient { scene: Scene; volume(v: number): void; stop(seconds: number): Promise<void> }

const RATE = 24000;
type Noise = 'deep' | 'airy';
const raw = new Map<Noise, Float32Array>();
/** Шум рахується раз на запуск програми, далі лише береться готовий. */
const noise = (k: Noise) => { if (!raw.has(k)) raw.set(k, k === 'deep' ? loopNoise(RATE, 11, 0.05, 4711) : loopNoise(RATE, 7, 0.6, 90210)); return raw.get(k)!; };

interface Recipe {
  /** Вітер, листя, глухе повітря приміщення: відносна гучність. */
  wind?: number; leaves?: number; room?: number;
  tones?: [hz: number, pan: number, gain: number, sway: number][];
  /** Рідкісні тихі події: [від, до] секунд між ними та гучність. */
  pages?: [number, number, number]; embers?: [number, number, number]; thuds?: [number, number, number]; blips?: [number, number, number];
  /** Гул голосів у сусідній залі. */
  crowd?: number;
}
const FIFTH: Recipe['tones'] = [[146.8, -0.2, 0.013, 0.017], [220.3, 0.25, 0.01, 0.023], [293.4, -0.35, 0.006, 0.013], [440.5, 0.4, 0.0028, 0.029]];
const SCENES: Record<Scene, Recipe> = {
  forest: { wind: 1, leaves: 1, room: 0.5, tones: FIFTH },
  castle: { wind: 0.3, room: 1, tones: [[73.4, 0, 0.016, 0.011], [110.1, -0.2, 0.009, 0.017], [146.9, 0.25, 0.005, 0.023]], embers: [1.4, 6, 0.05] },
  parchment: { room: 0.75, leaves: 0.12, tones: [[98, 0, 0.008, 0.013], [147.1, 0.2, 0.004, 0.019]], pages: [7, 17, 0.045] },
  pages: { room: 0.75, wind: 0.12, tones: [[87.3, 0, 0.009, 0.012], [130.9, -0.2, 0.005, 0.021]], pages: [9, 22, 0.075] },
  mystic: { wind: 0.22, room: 0.35, tones: [[110, -0.3, 0.013, 0.019], [165.2, 0.3, 0.011, 0.027], [220.4, -0.1, 0.008, 0.015], [277.6, 0.45, 0.0045, 0.033], [330.7, -0.45, 0.004, 0.022], [659.8, 0.1, 0.0011, 0.041]] },
  library: { room: 0.9, tones: [[98.1, 0, 0.007, 0.012]], pages: [16, 40, 0.035] },
  crowd: { room: 0.8, crowd: 1, tones: [[73.4, 0, 0.006, 0.011]], thuds: [3.5, 11, 0.055] },
  // Аметистова тема: без вітру, паперу й вогню. Глибоке поле, повільні чисті тони, далекі сигнали.
  core: { room: 0.55, tones: [[55, 0, 0.02, 0.013], [82.6, -0.25, 0.012, 0.019], [110.3, 0.25, 0.008, 0.027], [164.9, -0.4, 0.004, 0.034], [246.9, 0.4, 0.0022, 0.021]], blips: [18, 46, 0.012] },
  orbit: { room: 0.25, tones: [[98, 0, 0.012, 0.011], [146.9, -0.35, 0.011, 0.017], [220.2, 0.35, 0.008, 0.023], [329.8, -0.5, 0.0045, 0.029], [440.6, 0.5, 0.003, 0.019], [659.6, 0.15, 0.0012, 0.037]] },
  signal: { room: 0.4, tones: [[73.4, 0, 0.013, 0.012], [110.2, 0.2, 0.007, 0.022], [220.6, -0.3, 0.003, 0.031]], blips: [5, 14, 0.03] },
};
/** Вирівнювання: усі сцени приблизно однаково гучні, тож перехід не змінює рівня. */
const TRIM: Record<Scene, number> = { forest: 0.8, castle: 1.45, parchment: 1.8, pages: 1.8, mystic: 1.9, library: 1.6, crowd: 1.45, core: 2.3, orbit: 2.9, signal: 2.8 };
/** Фони аметистової теми. Перелік інших тем їх не показує, і навпаки. */
export const TECH_SCENES = { core: 'спокійне поле', orbit: 'повільна орбіта', signal: 'далекі сигнали' } as const;
export const SCENE_LABEL: Record<Exclude<Scene, keyof typeof TECH_SCENES>, string> = { forest: 'ліс і легкий вітер', castle: 'зала старого замку', parchment: 'шелест пергаменту', pages: 'перегортання сторінок', mystic: 'містична тиша', library: 'спокій бібліотеки', crowd: 'голоси в сусідній залі' };

export function buildAmbient(ctx: BaseAudioContext, scene: Scene, level: number, fadeIn: number): Ambient {
  const recipe = SCENES[scene];
  const now = ctx.currentTime;
  const sources: AudioScheduledSourceNode[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(level, now + fadeIn);
  const mix = ctx.createGain();
  mix.gain.value = TRIM[scene];
  mix.connect(out);
  out.connect(ctx.destination);

  const buffers = new Map<Noise, AudioBuffer>();
  const buffer = (k: Noise) => {
    let b = buffers.get(k);
    if (!b) { const data = noise(k); b = ctx.createBuffer(1, data.length, RATE); b.getChannelData(0).set(data); buffers.set(k, b); }
    return b;
  };
  /** Повільне коливання параметра довкола його значення. */
  const sway = (param: AudioParam, hz: number, depth: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz;
    g.gain.value = depth;
    o.connect(g).connect(param);
    o.start(now);
    sources.push(o);
  };
  const pan = (at: number) => { const p = ctx.createStereoPanner(); p.pan.value = at; p.connect(mix); return p; };
  const layer = (k: Noise, offset: number, at: number, gain: number, filters: [BiquadFilterType, number, number][]) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer(k);
    src.loop = true;
    let node: AudioNode = src;
    const chain = filters.map(([type, freq, q]) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      node.connect(f);
      node = f;
      return f;
    });
    const g = ctx.createGain();
    g.gain.value = gain;
    node.connect(g).connect(pan(at));
    src.start(now, offset);
    sources.push(src);
    return { g, chain };
  };

  const { wind = 0, leaves = 0, room = 0 } = recipe;
  // Вітер: ліворуч і праворуч дихає по-різному.
  if (wind) for (const [offset, at, a, b] of [[0, -0.55, 0.031, 0.083], [5.3, 0.55, 0.037, 0.071]]) {
    const w = layer('deep', offset, at, 0.4 * wind, [['bandpass', 300, 0.5], ['lowpass', 900, 0.4]]);
    sway(w.g.gain, a, 0.17 * wind);
    sway(w.g.gain, b, 0.1 * wind);
    sway(w.chain[0].frequency, a * 1.3, 90);
  }
  // Листя: зрідка трохи ближче, переважно майже не чутно.
  if (leaves) for (const [offset, at, a, b] of [[1.1, 0.7, 0.053, 0.127], [4.2, -0.7, 0.043, 0.149]]) {
    const l = layer('airy', offset, at, 0.028 * leaves, [['highpass', 1700, 0.3], ['lowpass', 5200, 0.3]]);
    sway(l.g.gain, a, 0.015 * leaves);
    sway(l.g.gain, b, 0.01 * leaves);
  }
  if (room) sway(layer('deep', 8.1, 0, 0.2 * room, [['lowpass', 420, 0.3]]).g.gain, 0.027, 0.05 * room);
  for (const [hz, at, gain, wave] of recipe.tones || []) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz;
    g.gain.value = gain;
    sway(g.gain, wave, gain * 0.9);
    o.connect(g).connect(pan(at));
    o.start(now);
    sources.push(o);
  }
  // Рідкісні події: щоразу інший варіант, відстань і бік.
  const scatter = ([from, to, gain]: [number, number, number], make: (rate: number, variant: number) => Float32Array) => {
    const made: AudioBuffer[] = [];
    let last = -1;
    const next = () => {
      const t = setTimeout(() => {
        timers.delete(t);
        let v = Math.floor(Math.random() * 4);
        if (v === last) v = (v + 1) % 4;
        last = v;
        if (!made[v]) { const d = make(RATE, v); made[v] = ctx.createBuffer(1, d.length, RATE); made[v].getChannelData(0).set(d); }
        const src = ctx.createBufferSource(), g = ctx.createGain(), p = pan(Math.random() * 1.4 - 0.7);
        src.buffer = made[v];
        src.playbackRate.value = 0.88 + Math.random() * 0.24;
        g.gain.value = gain * (0.5 + Math.random() * 0.5);
        src.connect(g).connect(p);
        src.onended = () => { g.disconnect(); p.disconnect(); };
        src.start();
        next();
      }, (from + Math.random() * (to - from)) * 1000);
      timers.add(t);
    };
    next();
  };
  if (recipe.pages) scatter(recipe.pages, farPage);
  if (recipe.embers) scatter(recipe.embers, ember);
  if (recipe.thuds) scatter(recipe.thuds, thud);
  if (recipe.blips) scatter(recipe.blips, blip);

  let stopped: Promise<void> | null = null;
  // Голоси рахуються частинами й підходять плавно, щойно готові; якщо сцену вже змінили, вони не потрібні.
  if (recipe.crowd) void crowd().then((loops) => {
    if (stopped) return;
    loops.forEach((data, i) => {
      const b = ctx.createBuffer(1, data.length, CROWD_RATE), src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
      b.getChannelData(0).set(data);
      src.buffer = b; src.loop = true;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18 * recipe.crowd!, t + 2.5);
      src.connect(g).connect(pan(i ? 0.38 : -0.38));
      src.start(t, Math.random() * 8);
      sources.push(src);
    });
  });
  return {
    scene,
    volume(v) { if (!stopped) { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(v, ctx.currentTime, 0.12); } },
    stop(seconds) {
      stopped ??= new Promise((done) => {
        timers.forEach(clearTimeout);
        timers.clear();
        const t = ctx.currentTime;
        const value = out.gain.value;
        out.gain.cancelScheduledValues(t);
        out.gain.setValueAtTime(value, t);
        out.gain.linearRampToValueAtTime(0, t + seconds);
        setTimeout(() => {
          sources.forEach((s) => { try { s.stop(); } catch { /* уже зупинено */ } s.disconnect(); });
          mix.disconnect();
          out.disconnect();
          done();
        }, seconds * 1000 + 40);
      });
      return stopped;
    },
  };
}
