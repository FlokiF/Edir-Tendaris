import { describe, expect, it } from 'vitest';
import { parseRich, serializeRich, plainText, parseInline, writeInline, attachmentsOf, imageLine } from '../src/lib/richtext';

const round = (s: string) => serializeRich(parseRich(s));

describe('формат довгих текстів', () => {
  it('старі звичайні тексти не змінюються', () => {
    for (const s of [
      '', 'Один рядок', 'Перший\nДругий\n\n\nЧетвертий\n', '    відступ на початку', 'Рік 1945. Місто впало.', '1945. Заснування',
      'a * b * c', '5*3=15 і 2*2', 'файл_з_назвою та [примітка]', '[[Брилія|місто]] і ![[карта.png]]', '#хештег', 'ціна — 3*', '**', '* * *',
      '> цитата\n```\nкод\n```\n| а | б |', 'лапки «ялинки», апостроф’ і \\ коса', 'Дужки (так) [ні] {також}', '---',
    ]) expect(round(s), JSON.stringify(s)).toBe(s);
  });
  it('розмітка читається й записується без змін', () => {
    for (const s of [
      '# Назва\n## Розділ\n### Підрозділ', '- один\n- два\n  - вкладений', '1. перший\n2. другий', '**жирний** і *курсив*, _ще_', '***обидва***',
      '*курсив із **жирним** усередині*', '[Брилія](#places-p1) і [сайт](https://example.org/a_b)', 'текст\n![карта.png|60|left](att:a1abc)\nдалі',
      '\\# не заголовок', '\\- не список', '2\\. не номер',
    ]) expect(round(s), JSON.stringify(s)).toBe(s);
  });
  it('набраний символами текст лишається текстом', () => {
    const literal = (text: string) => {
      const out = serializeRich([{ type: 'p', runs: [{ text }] }]);
      const back = parseRich(out);
      expect(back, out).toEqual([{ type: 'p', runs: text ? [{ text }] : [] }]);
    };
    for (const t of ['*зірки*', '**x**', '__init__', '# не заголовок', '- пункт', '12) ні', '[a](b)', '![x](att:a1)', 'a\\*b', '**']) literal(t);
  });
  it('пробіли всередині виділення виносяться назовні', () => {
    expect(writeInline([{ text: 'жирний ', bold: true }, { text: 'далі' }])).toBe('**жирний** далі');
    expect(parseInline(writeInline([{ text: 'а', bold: true }, { text: 'б', bold: true, italic: '*' }]))).toEqual([{ text: 'а', bold: true }, { text: 'б', bold: true, italic: '*' }]);
  });
  it('уривок без розмітки та перелік вкладень', () => {
    const s = `## Герб\n**Орел** на [щиті](#x)\n${imageLine({ id: 'a2', alt: 'г.png', width: 40, align: 'center' })}`;
    expect(plainText(s)).toBe('Герб\nОрел на щиті');
    expect(attachmentsOf({ portraitId: 'a1', desc: s, values: { f: '![](att:a3)' } })).toEqual(['a1', 'a2', 'a3']);
  });
});
