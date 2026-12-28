import { describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>([['placeTypes', '["Порт"]']]);
vi.mock('../src/lib/backend', () => ({
  backend: { shared: { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: string) => void store.set(k, v) } },
}));
vi.mock('../src/lib/geo', () => ({ PLACE_TYPES: ['Місто', 'Ліс'] }));

const { TYPE_LISTS, parseTypes } = await import('../src/lib/typeLists');
const { add: addPlaceType, remove: removePlaceType, options: placeTypeOptions, custom: customPlaceTypes } = TYPE_LISTS.place;

describe('власні типи місць', () => {
  it('додає до вже збережених і не затирає їх', async () => {
    await Promise.all([addPlaceType('  Руїни '), addPlaceType('Святилище')]);
    expect(JSON.parse(store.get('placeTypes')!)).toEqual(['Порт', 'Руїни', 'Святилище']);
  });
  it('не повторює наявні незалежно від регістру та пропускає порожнє', async () => {
    await addPlaceType('місто');
    await addPlaceType('ПОРТ');
    await addPlaceType('   ');
    expect(customPlaceTypes()).toEqual(['Порт', 'Руїни', 'Святилище']);
  });
  it('прибирає лише свій тип', async () => {
    await removePlaceType('Святилище');
    await removePlaceType('Місто');
    expect(JSON.parse(store.get('placeTypes')!)).toEqual(['Порт', 'Руїни']);
  });
  it('пропонує звичні, свої та вживані без повторів', () => {
    expect(placeTypeOptions(['Оаза', 'порт', ''])).toEqual(['Місто', 'Ліс', 'Порт', 'Руїни', 'Оаза']);
  });
  it('зіпсований запис не ламає список', () => {
    expect(parseTypes('не json')).toEqual([]);
    expect(parseTypes('{"a":1}')).toEqual([]);
  });
});
