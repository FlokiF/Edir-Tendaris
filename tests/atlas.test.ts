import { describe, expect, it } from 'vitest';
import { buildModel, placeLane, categoryOf, orderStates, type Source } from '../src/lib/atlas';
import { SCHEMA, type Entity, type Kind } from '../src/lib/model';

let n = 0;
const make = (kind: Kind, data: Record<string, unknown>): Entity => ({ ...structuredClone(SCHEMA[kind] || {}), ...data, id: (data.id as string) || `${kind}-${++n}`, kind, c: ++n, u: n } as unknown as Entity);
const state = (id: string, fDate = '') => make('state', { id, name: id, fDate });
const event = (stateId: string, year: number, extra: Record<string, unknown> = {}) => make('event', { stateId, dateStart: `${year} рік`, title: `${stateId} ${year}`, ...extra });
const link = (from: string, to: string, type: string, date: string) => make('link', { from, to, type, date });
const source = (part: Partial<Source>): Source => ({ states: [], events: [], links: [], periods: [], eras: [], hiddenStates: new Set(), hiddenTypes: new Set(), world: true, showPeriods: true, ...part });

describe('атлас часу', () => {
  const states = [state('A', '100 рік'), state('B', '400 рік'), state('C', '400 рік'), state('X', '50 рік')];
  const links = [link('A', 'B', 'Розпад', '400 рік'), link('A', 'C', 'Розпад', '400 рік')];

  it('ставить гілки поруч із попередником і позначає кінець держави', () => {
    expect(orderStates(states, links, []).map((s) => s.id)).toEqual(['X', 'A', 'B', 'C']);
    const m = buildModel(source({ states, links, events: [event('A', 200), event('B', 500)] }));
    const a = m.lanes.find((l) => l.stateId === 'A')!;
    expect(a.endedAt).toBe(400);
    expect(m.links).toHaveLength(2);
    expect(m.links[0]).toMatchObject({ year: 400, ends: true });
  });

  it('паралельні лінії, світові події, тривалість і події без року', () => {
    const events = [event('A', 200, { line: 'рід' }), event('', 300), event('A', 250, { dateEnd: '280 рік' }), make('event', { stateId: 'A', title: 'без дати' })];
    const m = buildModel(source({ states, events }));
    expect(m.lanes.filter((l) => l.stateId === 'A').map((l) => l.label)).toEqual(['A', 'рід']);
    expect(m.lanes.at(-1)!.key).toBe('world');
    expect(m.lanes.find((l) => l.stateId === 'A' && !l.thread)!.events[0].end).toBe(280);
    expect(m.undated.map((u) => u.title)).toEqual(['без дати']);
  });

  it('фільтри ховають держави, типи й світові події та не змінюють записи', () => {
    const events = [event('A', 200, { type: 'Битва' }), event('B', 500, { type: 'Реформа' }), event('', 300)];
    const before = JSON.stringify({ states, events, links });
    const m = buildModel(source({ states, events, links, hiddenStates: new Set(['B']), hiddenTypes: new Set(['Битва']), world: false }));
    expect(m.lanes.some((l) => l.stateId === 'B' || l.key === 'world')).toBe(false);
    expect(m.lanes.flatMap((l) => l.events)).toHaveLength(0);
    expect(JSON.stringify({ states, events, links })).toBe(before);
  });

  it('режим однієї держави показує лише пов’язані гілки', () => {
    const m = buildModel(source({ states, links, only: 'B' }));
    expect(m.lanes.map((l) => l.stateId).sort()).toEqual(['A', 'B', 'C']);
  });

  it('періоди, що перетинаються, отримують різні рядки', () => {
    const periods = [make('period', { name: 'раз', start: '100 рік', end: '500 рік' }), make('period', { name: 'два', start: '300 рік', end: '600 рік' }), make('period', { name: 'три', start: '600 рік' })];
    const m = buildModel(source({ states, periods }));
    expect(m.periods.map((p) => p.row)).toEqual([0, 1, 0]);
    expect(m.periodRows).toBe(2);
  });

  it('тисячі подій: жодна не губиться, вузли не злипаються', () => {
    const many = Array.from({ length: 30 }, (_, i) => state(`s${i}`, '1 рік'));
    const events = many.flatMap((s) => Array.from({ length: 100 }, (_, i) => event(s.id, 1 + i * 7)));
    const m = buildModel(source({ states: many, events }));
    for (const lane of m.lanes) {
      const placed = placeLane(lane.events, 1, m.min, { vertical: false, labelChars: 26, length: 1000 });
      expect(placed.reduce((s, p) => s + p.events.length, 0)).toBe(100);
      for (const off of [-16, 0, 16]) {
        const ts = placed.filter((p) => p.off === off).map((p) => p.t);
        ts.slice(1).forEach((t, i) => expect(t - ts[i]).toBeGreaterThanOrEqual(17));
      }
    }
  });

  it('види подій', () => {
    expect(['Битва', 'Заснування', 'Розпад', 'Коронація', 'щось своє'].map(categoryOf)).toEqual(['war', 'found', 'fall', 'dynasty', 'other']);
  });
});
