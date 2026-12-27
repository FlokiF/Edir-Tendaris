import { describe, expect, it } from 'vitest';
import { toObsidian, fromObsidian, imageFileName } from '../src/lib/noteImages';

const id = 'amy68dz9wrz8cgm';
const names = { pabc123: 'Брилія', cxyz789: 'Ор (2)' };

describe('нотатки Obsidian', () => {
  it('зображення стають вставками, а посилання програми — посиланнями на нотатки', () => {
    const { text, images } = toObsidian(`Мапа:\n![Мапа краю.png|60|left](att:${id})\n![Мапа краю.png|100|center](att:${id})\n[Брилія](#places-pabc123), [столиця](#places-pabc123), [сайт](https://a.example/x)`, names);
    expect(text).toBe(`Мапа:\n![[Мапа краю-${id}.png|420]]\n![[Мапа краю-${id}.png]]\n[[Брилія]], [[Брилія|столиця]], [сайт](https://a.example/x)`);
    expect(images).toEqual([{ id, file: `Мапа краю-${id}.png` }]);
  });
  it('імпорт повертає зображення, які є у всесвіті, а чужі не чіпає', () => {
    const source = `![[Мапа краю-${id}.png|420]]\n![[Зображення/${imageFileName('г.jpg', id)}]]\n![[чуже фото.png]]\n![[x-aaaaaaaaaaa.png]]`;
    expect(fromObsidian(source, new Set([id]))).toBe(`![Мапа краю.png|60|center](att:${id})\n![г.jpg|100|center](att:${id})\n![[чуже фото.png]]\n![[x-aaaaaaaaaaa.png]]`);
  });
});
