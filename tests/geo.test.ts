// @vitest-environment jsdom
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';

async function app() {
  vi.resetModules();
  const store = await import('../src/lib/store');
  const backend = (await import('../src/lib/backend')).backend;
  await store.boot();
  opened.push(store);
  return { store, backend, geo: await import('../src/lib/geo'), md: await import('../src/lib/markdown'), refs: await import('../src/lib/refs') };
}
// Відкладений запис одного тесту не має потрапити в наступний.
const opened: { flush(): Promise<void> }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
beforeEach(() => localStorage.clear());

describe('географія та держави', () => {
  it('зв’язок видно з обох боків, зміна власника лишає історію', async () => {
    const { store, geo, md, refs } = await app();
    const north = store.create('state', { name: 'Північ' });
    const south = store.create('state', { name: 'Південь' });
    const city = store.create('place', { name: 'Місто', type: 'Місто' });
    const first = geo.hold(city, north);
    expect(geo.hold(city, north)).toBe(first); // без дублікатів
    expect(geo.ownerIds(city)).toEqual([north]);
    expect(geo.placeIdsOf(north)).toEqual([city]);
    geo.endHolding(first);
    geo.hold(city, south);
    expect(geo.ownerIds(city)).toEqual([south]);
    expect(geo.placeIdsOf(north)).toEqual([]);
    expect(geo.holdingsOfPlace(city)).toHaveLength(2);
    // Повернення до колишнього власника — новий запис, стара історія ціла.
    const again = geo.hold(city, north);
    expect(again).not.toBe(first);
    expect(geo.holdingsOfPlace(city)).toHaveLength(3);
    const text = md.entityMarkdown(store.get(city)!);
    expect(text).toContain('[[Південь]]');
    expect(refs.search({ q: '', kinds: ['place'], stateId: south, dynastyId: '', periodId: '', from: '', to: '' }).map((e) => e.id)).toEqual([city]);
    expect(md.entityMarkdown(store.get(south)!)).toContain('- [[Місто]] — Місто');
  });
  it('ієрархія необов’язкова і не замикається в коло', async () => {
    const { store, geo } = await app();
    const land = store.create('place', { name: 'Край', type: 'Край' });
    const town = store.create('place', { name: 'Місто', type: 'Місто', parentId: land });
    const fort = store.create('place', { name: 'Фортеця', type: 'Фортеця', parentId: town });
    expect(geo.ancestors(store.get(fort)!).map((p) => p.id)).toEqual([land, town]);
    expect([...geo.descendantIds(land)].sort()).toEqual([town, fort].sort());
    store.patch(land, { parentId: fort }); // пошкоджені дані не зациклюють
    expect(geo.ancestors(store.get(fort)!).length).toBeLessThan(4);
    expect(geo.pathOf(store.get(town)!)).toBeTruthy();
  });
  it('зв’язки 1.0.0 переносяться один раз і не повертаються після прибирання', async () => {
    const { store, geo } = await app();
    const s = store.create('state', { name: 'Держава' });
    const p = store.create('place', { name: 'Старе місто', stateIds: [s] });
    expect(geo.ownerIds(p)).toEqual([]);
    expect(geo.adoptLegacy()).toBe(1);
    expect(geo.adoptLegacy()).toBe(0);
    expect(geo.ownerIds(p)).toEqual([s]);
    expect(store.get(p)!.stateIds).toEqual([s]); // старі дані не стерто
    const [h] = geo.holdingsOfPlace(p);
    geo.removeHolding(h.id);
    expect(geo.adoptLegacy()).toBe(0);
    store.purge(h.id);
    expect(geo.adoptLegacy()).toBe(0);
    expect(geo.ownerIds(p)).toEqual([]);
  });
  it('видалення держави назавжди прибирає володіння, але не місця', async () => {
    const { store, geo } = await app();
    const s = store.create('state', { name: 'Держава' });
    const p = store.create('place', { name: 'Місто' });
    geo.hold(p, s);
    store.purge(s);
    expect(store.get(p)).not.toBeNull();
    expect(geo.holdings()).toEqual([]);
  });
});
