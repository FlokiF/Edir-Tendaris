// Тиха атмосфера: вітер, листя, лісове повітря й ледь чутні тони. Складається з шуму та повільних хвиль
// наживо, тому не має файлу, шва циклу чи гучних подій: хвилі різної довжини не збігаються годинами.
import { loopNoise } from './synth';

export interface Ambient { volume(v: number): void; stop(seconds: number): Promise<void> }

const RATE = 24000;

export function buildAmbient(ctx: BaseAudioContext, level: number, fadeIn: number): Ambient {
  const now = ctx.currentTime;
  const sources: AudioScheduledSourceNode[] = [];
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(level, now + fadeIn);
  // Спільна сума шарів. Рівні підібрано так, що запас до максимуму лишається навіть на повній гучності.
  const mix = ctx.createGain();
  mix.gain.value = 0.8;
  mix.connect(out);
  out.connect(ctx.destination);

  const buffer = (seconds: number, tilt: number, seed: number) => {
    const data = loopNoise(RATE, seconds, tilt, seed);
    const b = ctx.createBuffer(1, data.length, RATE);
    b.getChannelData(0).set(data);
    return b;
  };
  const deep = buffer(11, 0.05, 4711), airy = buffer(7, 0.6, 90210);

  /** Повільне коливання параметра довкола його значення. */
  const sway = (param: AudioParam, hz: number, depth: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz;
    g.gain.value = depth;
    o.connect(g).connect(param);
    o.start(now);
    sources.push(o);
  };
  const layer = (b: AudioBuffer, offset: number, pan: number, gain: number, filters: [BiquadFilterType, number, number][]) => {
    const src = ctx.createBufferSource();
    src.buffer = b;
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
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node.connect(g).connect(p).connect(mix);
    src.start(now, offset);
    sources.push(src);
    return { g, chain };
  };

  // Вітер: ліворуч і праворуч дихає по-різному.
  for (const [offset, pan, a, b] of [[0, -0.55, 0.031, 0.083], [5.3, 0.55, 0.037, 0.071]]) {
    const w = layer(deep, offset, pan, 0.4, [['bandpass', 300, 0.5], ['lowpass', 900, 0.4]]);
    sway(w.g.gain, a, 0.17);
    sway(w.g.gain, b, 0.1);
    sway(w.chain[0].frequency, a * 1.3, 90);
  }
  // Листя: зрідка трохи ближче, переважно майже не чутно.
  for (const [offset, pan, a, b] of [[1.1, 0.7, 0.053, 0.127], [4.2, -0.7, 0.043, 0.149]]) {
    const l = layer(airy, offset, pan, 0.028, [['highpass', 1700, 0.3], ['lowpass', 5200, 0.3]]);
    sway(l.g.gain, a, 0.015);
    sway(l.g.gain, b, 0.01);
  }
  // Повітря лісу.
  layer(deep, 8.1, 0, 0.11, [['lowpass', 420, 0.3]]);
  // Тони: відкрита квінта без мелодії, кожен напливає у свій час.
  for (const [hz, pan, gain, wave] of [[146.8, -0.2, 0.013, 0.017], [220.3, 0.25, 0.01, 0.023], [293.4, -0.35, 0.006, 0.013], [440.5, 0.4, 0.0028, 0.029]]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.frequency.value = hz;
    g.gain.value = gain;
    p.pan.value = pan;
    sway(g.gain, wave, gain * 0.9);
    o.connect(g).connect(p).connect(mix);
    o.start(now);
    sources.push(o);
  }

  let stopped: Promise<void> | null = null;
  return {
    volume(v) { if (!stopped) { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(v, ctx.currentTime, 0.12); } },
    stop(seconds) {
      stopped ??= new Promise((done) => {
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
