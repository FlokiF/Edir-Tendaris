import { describe, expect, it } from 'vitest';
import { toDoc, fromDoc } from '../src/lib/richschema';

describe('редактор ↔ рядок', () => {
  it('нічого не губить і не переписує', () => {
    for (const s of [
      '', 'Один рядок', 'Перший\nДругий\n\n\nЧетвертий\n', '    відступ', 'a * b * c', '[[Брилія|місто]] і ![[карта.png]]',
      '> цитата\n```\nкод\n```', '# Назва\n## Розділ', '- один\n- два\n  - вкладений', '1. перший\n2. другий',
      '**жирний** і *курсив*, _ще_', '***обидва***', '[Брилія](#places-p1) і [сайт](https://example.org/a_b)',
      'текст\n![карта.png|60|left](att:a1abc)\nдалі', '\\# не заголовок',
    ]) expect(fromDoc(toDoc(s)), JSON.stringify(s)).toBe(s);
  });
});
