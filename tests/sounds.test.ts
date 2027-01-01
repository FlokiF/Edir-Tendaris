import { describe, expect, it } from 'vitest';
import { SOUNDS, render, loopNoise, type SoundName } from '../src/lib/synth';
import { Scribe, type Mark } from '../src/lib/sounds';
import { SaveCue, markOf } from '../src/lib/feedback';
import { layoutTree } from '../src/lib/tree';

describe('синтезовані звуки', () => {
  for (const name of Object.keys(SOUNDS) as SoundName[]) {
    it(`${name}: чистий, негучний, короткий, без клацання в кінці`, () => {
      const d = render(name, 48000);
      const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(d.every(Number.isFinite)).toBe(true);
      expect(peak).toBeGreaterThan(0.03);
      // Перо, політичні та ігрові події виразні; решта звуків тихіша й коротша.
      expect(peak).toBeLessThanOrEqual(/^(quill|pol|game)/.test(name) ? 0.32 : 0.21);
      expect(d.length / 48000).toBeLessThanOrEqual(/^(pol|game)/.test(name) ? 2.6 : 1.2);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(0.001);
      expect(Math.abs(d[0])).toBeLessThan(0.03);
    });
  }
  it('шум зациклюється без стрибка', () => {
    const d = loopNoise(24000, 3, 0.05, 11);
    let step = 0;
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step);
  });
});

describe('звук збереження', () => {
  const rig = () => { let t = 0, rings = 0; const cue = new SaveCue(() => rings++, () => t, 4000, 3000); return { cue, at: (v: number) => { t = v; }, rings: () => rings }; };
  it('мовчить під час набору й автозаписів, звучить раз на вихід із поля', () => {
    const r = rig();
    r.cue.enter();
    for (let i = 1; i < 40; i++) { r.at(i * 300); r.cue.edit(); r.at(i * 300 + 260); r.cue.save(); }
    expect(r.rings()).toBe(0);
    r.at(12100); r.cue.leave();
    expect(r.rings()).toBe(1);
    r.at(12500); r.cue.save(); r.cue.leave();
    expect(r.rings()).toBe(1);
  });
  it('чекає на справжній запис, якщо з поля вийшли раніше', () => {
    const r = rig();
    r.at(100); r.cue.edit(); r.at(200); r.cue.leave();
    expect(r.rings()).toBe(0);
    r.at(400); r.cue.save();
    expect(r.rings()).toBe(1);
  });
  it('не звучить без правок чи без запису', () => {
    const r = rig();
    r.cue.enter(); r.cue.leave(); r.cue.save();
    r.at(5000); r.cue.edit(); r.cue.leave(); r.at(9000); r.cue.save();
    expect(r.rings()).toBe(0);
  });
});

describe('аркушики в дереві', () => {
  it('не перекриваються, а без них розкладка та сама, що й раніше', () => {
    const people = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, name: 'Ім’я'.repeat(1 + (i % 7)), sub: '', year: 1000 + Math.floor(i / 4) * 25 + (i % 4) * 3 }));
    const edges = people.slice(4).map((p, i) => ({ parent: `p${Math.floor(i / 2)}`, child: p.id, style: 'solid' as const }));
    const couples = [{ a: 'p0', b: 'p1', ended: false, informal: false }, { a: 'p4', b: 'p5', ended: false, informal: false }];
    const boxes = Object.fromEntries(people.map((p) => [p.id, { near: 24, far: 50 + p.name.length * 11, top: 23, bottom: 33 }]));
    const l = layoutTree(people, edges, couples, { byYear: true, boxes });
    const rect = (n: (typeof l.nodes)[number]) => { const b = boxes[n.id]; return n.side === 'left' ? [n.x - b.far, n.x + b.near, n.y - b.top, n.y + b.bottom] : [n.x - b.near, n.x + b.far, n.y - b.top, n.y + b.bottom]; };
    let hits = 0;
    for (const a of l.nodes) for (const b of l.nodes) if (a.id < b.id) { const p = rect(a), q = rect(b); if (p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3]) hits++; }
    expect(hits).toBe(0);
    expect(l.nodes.every((n) => rect(n)[0] >= 0 && rect(n)[1] <= l.width)).toBe(true);
  });
});

describe('перо й стирання', () => {
  const R = 48000, LETTERS = (Object.keys(SOUNDS) as SoundName[]).filter((n) => /^quill\d/.test(n)), PEN = (Object.keys(SOUNDS) as SoundName[]).filter((n) => n.startsWith('quill'));
  const energy = (d: Float32Array, a = 0, b = d.length) => { let s = 0; for (let i = a; i < b; i++) s += d[i] ** 2; return Math.sqrt(s / (b - a)); };
  /** Частка енергії вище за частоту. */
  const above = (d: Float32Array, hz: number) => { let hi = 0, all = 0; const M = 4096; for (let k = 1; k < M / 2; k += 3) { let re = 0, im = 0; for (let i = 0; i < M && i < d.length; i++) { re += d[i] * Math.cos((2 * Math.PI * k * i) / M); im -= d[i] * Math.sin((2 * Math.PI * k * i) / M); } const p = re * re + im * im; all += p; if ((k * R) / M > hz) hi += p; } return hi / all; };
  type Hit = { name: SoundName; at: number; rate: number; gain: number; off?: number; tau?: number };
  const rig = () => { const log: Hit[] = []; let t = 0, seed = 7; const s = new Scribe((name, rate, gain) => { const v: Hit = { name, at: t, rate, gain }; log.push(v); return { stop: (sec) => { v.off = t; v.tau = (sec / 3) * 1000; } }; }, () => (seed = (seed * 16807) % 2147483647) / 2147483647); return { log, press: (hand: 'write' | 'erase', at: number, mark?: Mark) => { t = at; return s.move(hand, at, mark); } }; };
  /** Те, що почує людина: усі звуки разом, із приглушенням попередніх. */
  const mix = (log: Hit[], from: number, to: number) => { const out = new Float32Array(Math.round(((to - from) / 1000) * R)); for (const v of log) { const d = render(v.name, R), start = Math.round(((v.at - from) / 1000) * R), off = v.off === undefined ? Infinity : Math.round(((v.off - v.at) / 1000) * R); for (let i = Math.max(0, -start); start + i < out.length; i++) { const k = Math.floor(i * v.rate); if (k >= d.length) break; out[start + i] += d[k] * v.gain * (i < off ? 1 : Math.exp(-(i - off) / (v.tau! * R / 1000))); } } return out; };

  it('кожна літера — своя риска; ті самі не повторюються ближче, ніж через три', () => {
    const r = rig();
    for (let i = 0; i < 300; i++) expect(r.press('write', i * 110)).not.toBeNull();
    r.log.forEach((v, i) => expect(r.log.slice(Math.max(0, i - 3), i).map((x) => x.name)).not.toContain(v.name));
    expect(new Set(r.log.map((v) => v.name)).size).toBe(LETTERS.length);
    expect(new Set(r.log.map((v) => v.rate.toFixed(2))).size).toBeGreaterThan(5);
  });
  it('одна клавіша самодостатня: дотик одразу, шаркання, природне затухання без обриву', () => {
    for (const n of PEN) {
      const d = render(n, R), step = R / 200, env = Array.from({ length: Math.floor(d.length / step) }, (_, i) => energy(d, i * step, (i + 1) * step)), top = Math.max(...env);
      expect(env[0] + env[1], `${n}: чути одразу`).toBeGreaterThan(top * 0.4);
      const last = env.findLastIndex((v) => v > top * 0.05);
      expect(last * 5, `${n}: не клацання`).toBeGreaterThan(30);
      expect(last * 5, `${n}: не довгий шум`).toBeLessThan(240);
      for (let i = env.lastIndexOf(top) + 1; i < env.length - 1; i++) expect(env[i] - env[i + 1], `${n}: обрив на ${i * 5} мс`).toBeLessThan(top * 0.55);
      expect(energy(d, d.length - 960), n).toBeLessThan(top * 0.02);
    }
  });
  it('шаркання, а не писк чи удар: верх помірний, глухого стуку небагато', () => {
    for (const n of LETTERS) { const d = render(n, R); expect(above(d, 6500), n).toBeLessThan(0.08); expect(above(d, 900), n).toBeGreaterThan(0.6); }
    expect(above(render('quill1', R), 900)).toBeGreaterThan(2 * above(render('erase2', R), 900));
  });
  it('швидкий набір не гучнішає й не зливається в суцільний шум', () => {
    const slow = rig(), fast = rig();
    for (let i = 0; i < 40; i++) slow.press('write', i * 280);
    for (let i = 0; i < 140; i++) fast.press('write', i * 80, i % 6 === 5 ? 'space' : 'letter');
    const a = mix(slow.log, 2000, 10000), b = mix(fast.log, 2000, 10000);
    expect(energy(b) / energy(a)).toBeLessThan(1.45);
    expect(b.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(0.45);
    // Між рисками лишаються справжні спади.
    const env = Array.from({ length: 800 }, (_, i) => energy(b, i * 480, (i + 1) * 480)), sorted = [...env].sort((x, y) => x - y);
    expect(sorted[80] / sorted[720]).toBeLessThan(0.35);
  });
  it('утримана клавіша не тарахкотить; інша дія м’яко гасить попередню', () => {
    const r = rig();
    for (let i = 0; i < 60; i++) r.press('write', i * 33);
    expect(r.log.length).toBeLessThanOrEqual(31);
    const e = rig();
    e.press('write', 0); e.press('erase', 60);
    expect(e.log.map((v) => v.name.slice(0, 5))).toEqual(['quill', 'erase']);
    expect(e.log[0].off).toBe(60);
    for (let i = 0; i < 100; i++) e.press('erase', 60 + i * 30);
    expect(e.log.length).toBeLessThan(16);
  });
  it('проміжок, розділовий знак і новий рядок звучать по-своєму', () => {
    expect([['insertText', 'а'], ['insertText', ' '], ['insertText', ','], ['insertParagraph', null], ['insertFromPaste', 'x']].map(([inputType, data]) => markOf({ inputType, data } as any))).toEqual(['letter', 'space', 'dot', 'line', 'line']);
    const r = rig();
    (['letter', 'space', 'dot', 'line'] as Mark[]).forEach((m, i) => r.press('write', i * 300, m));
    expect(r.log.slice(1).map((v) => v.name)).toEqual(['quillSpace', 'quillDot', 'quillLine']);
  });
  it('пера різняться: сталеве яскравіше за стерте', () => {
    const tone = (p: 'quill' | 'steel' | 'soft') => LETTERS.reduce((s, n) => s + above(render(n, R, p), 3000), 0);
    expect(tone('steel')).toBeGreaterThan(tone('quill'));
    expect(tone('quill')).toBeGreaterThan(tone('soft') * 1.3);
  });
});
