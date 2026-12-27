import { describe, expect, it } from 'vitest';
import { SOUNDS, render, loopNoise, type SoundName } from '../src/lib/synth';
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
