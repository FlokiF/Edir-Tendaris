import { describe, expect, it } from 'vitest';
import { SOUNDS, render, loopNoise, type SoundName } from '../src/lib/synth';
import { Scribe } from '../src/lib/sounds';
import { SaveCue } from '../src/lib/feedback';
import { layoutTree } from '../src/lib/tree';

describe('синтезовані звуки', () => {
  for (const name of Object.keys(SOUNDS) as SoundName[]) {
    it(`${name}: чистий, негучний, короткий, без клацання в кінці`, () => {
      const d = render(name, 48000);
      const peak = Math.max(...Array.from(d, Math.abs));
      expect(d.every(Number.isFinite)).toBe(true);
      expect(peak).toBeGreaterThan(0.03);
      expect(peak).toBeLessThanOrEqual(0.21);
      expect(d.length / 48000).toBeLessThanOrEqual(1.2);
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
  const rig = () => { const log: { name: string; at: number; stopped?: number }[] = []; let t = 0, seed = 7; const s = new Scribe((name) => { const v = { name, at: t } as (typeof log)[number]; log.push(v); return { stop: () => { v.stopped = t; } }; }, () => (seed = (seed * 16807) % 2147483647) / 2147483647); return { log, press: (hand: 'write' | 'erase', at: number) => { t = at; return s.move(hand, at); } }; };
  const sounding = (log: { name: string; at: number }[], t: number) => log.filter((v) => v.at <= t && t < v.at + SOUNDS[v.name as SoundName].length * 1000 * 1.07).length;
  it('швидкий набір: не звук на літеру, а щонайбільше два штрихи водночас, без повторів поспіль', () => {
    const r = rig();
    for (let i = 0; i < 300; i++) r.press('write', i * 45);
    expect(r.log.length).toBeGreaterThan(25);
    expect(r.log.length).toBeLessThan(70);
    for (let t = 0; t < 13500; t += 10) expect(sounding(r.log, t)).toBeLessThanOrEqual(2);
    expect(r.log.every((v, i) => !i || v.name !== r.log[i - 1].name)).toBe(true);
    expect(r.log.every((v) => v.stopped === undefined)).toBe(true);
  });
  it('утримання Backspace: рівне стирання; перехід на іншу дію м’яко приглушує попередню', () => {
    const r = rig();
    r.press('write', 0); r.press('erase', 60);
    expect(r.log.map((v) => v.name.slice(0, 5))).toEqual(['quill', 'erase']);
    expect(r.log[0].stopped).toBe(60);
    for (let i = 0; i < 100; i++) r.press('erase', 60 + i * 30);
    expect(r.log.length).toBeLessThan(16);
  });
  it('штрихи не обрізані: плавний початок, тиша в кінці, перо яскравіше за стирання', () => {
    const energy = (d: Float32Array, a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += d[i] ** 2; return Math.sqrt(s / (b - a)); };
    /** Частота перетинів нуля — проста міра яскравості. */
    const bright = (d: Float32Array) => { let n = 0; for (let i = 1; i < d.length; i++) if (d[i - 1] < 0 !== d[i] < 0) n++; return n; };
    const tone = (names: SoundName[]) => names.reduce((s, n) => { const d = render(n, 48000).slice(4800, 14400); return s + bright(d); }, 0) / names.length;
    for (const n of (Object.keys(SOUNDS) as SoundName[]).filter((k) => /^(quill|erase)/.test(k))) {
      const d = render(n, 48000), all = energy(d, 0, d.length);
      expect(energy(d, 0, 480), n).toBeLessThan(all * 0.25);
      expect(energy(d, d.length - 960, d.length), n).toBeLessThan(all * 0.1);
      expect(d.length / 48000).toBeGreaterThan(0.3);
    }
    expect(tone(['quill1', 'quill2', 'quill3', 'quill4', 'quill5'])).toBeGreaterThan(1.6 * tone(['erase1', 'erase2', 'erase3']));
  });
});
