// @vitest-environment jsdom
import { beforeAll, expect, it } from 'vitest';
import { boot, create, get, patch, keepNewFields } from '../src/lib/store';
import { normalize } from '../src/lib/model';
import { findSymbols, symbolFields, symbolOf, SYMBOLS, seatGod, swap } from '../src/lib/pantheon';
import { iconOr } from '../src/views/Icon';

beforeAll(async () => { await boot(); });
const names = (q: string) => findSymbols(q).map((s) => s.name);

it('усі прохані символи є, кожен має свою іконку й назву', () => {
  const all = SYMBOLS.map((s) => s.name);
  for (const n of ['Вітер', 'Сніжинка (лід)', 'Енергія', 'Простір', 'Магма', 'Пісок', 'Плоть', 'Кістки', 'Кров', 'Павутина', 'Гриби', 'Цукор', 'Кристал', 'Метал']) expect(all).toContain(n);
  for (const s of SYMBOLS) expect(iconOr(s.icon), s.name).toBe(s.icon);
  expect(new Set(all).size).toBe(all.length); expect(new Set(SYMBOLS.map((s) => s.icon)).size).toBe(all.length);
});
it('пошук знає близькі слова, групи й апострофи', () => {
  expect(names('лід')).toEqual(['Сніжинка (лід)']); expect(names('ХОЛОД')).toEqual(['Сніжинка (лід)']); expect(names('мясо')).toEqual(['Плоть']);
  expect(names('стихії').length).toBe(8); expect(names('абв')).toEqual([]); expect(names('').length).toBe(SYMBOLS.length);
});
it('символи, обрані раніше, лишаються; нові не ламають 1.7.0', () => {
  for (const old of ['sun', 'moon', 'event', 'myth', 'bolt', 'waves', 'mountain', 'leaf', 'tree', 'wheat', 'snow', 'conflict', 'people', 'hammer', 'heart', 'eye', 'hostile', 'dynasty', 'atlas', 'scale', 'creature']) expect(symbolFields(old)).toEqual({ symbol: old, sign: '' });
  const id = create('seat', { symbol: 'sun' });
  patch(id, symbolFields('blood')); expect(get(id)).toMatchObject({ symbol: '', sign: 'blood' }); expect(symbolOf(get(id))!.name).toBe('Кров');
  const { sign: _s, ...old } = get(id)!;
  expect(symbolOf(normalize(keepNewFields({ ...old, title: 'Х' })))!.name).toBe('Кров');
  // Хтось на 1.7.0 обрав інший символ: діє його вибір.
  expect(symbolOf(normalize(keepNewFields({ ...old, symbol: 'moon' })))!.name).toBe('Місяць');
  expect(symbolOf({ ...get(id)!, sign: 'щось з майбутнього' })).toBeUndefined();
});
it('боги міняються місцями разом із символами; новий бог починає без символу', () => {
  const p = create('pantheon', { name: 'П', levels: [{ id: 'l', name: 'Л' }] }), g = create('god', { name: 'А' }), h = create('god', { name: 'Б' });
  const a = create('seat', { pantheonId: p, levelId: 'l', godId: g, ...symbolFields('web') }), b = create('seat', { pantheonId: p, levelId: 'l' });
  swap(a, b); expect(symbolOf(get(b))!.name).toBe('Павутина'); expect(symbolOf(get(a))).toBeUndefined();
  seatGod(b, h); expect(symbolOf(get(b))).toBeUndefined();
});
