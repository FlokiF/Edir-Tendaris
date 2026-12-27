// Вигадане літочислення: дата — довільний текст. Для осі часу з нього виділяється рік.
export interface Era { id: string; name: string; offset: string; back: boolean }

/**
 * «5 рік Після Великої Війни» + епоха «Після Великої Війни» з початком 3000 → 3005.
 * Для епох «назад від початку» рік віднімається. Без числа повертає null.
 */
export function parseYear(text: string, eras: Era[] = [], override = ''): number | null {
  const o = override.trim().replace(',', '.');
  if (o && Number.isFinite(Number(o))) return Number(o);
  const t = (text || '').trim().toLocaleLowerCase('uk');
  if (!t) return null;
  const era = [...eras].filter((e) => e.name.trim() && t.includes(e.name.trim().toLocaleLowerCase('uk')))
    .sort((a, b) => b.name.length - a.name.length)[0];
  const rest = era ? t.replace(era.name.trim().toLocaleLowerCase('uk'), ' ') : t;
  const m = rest.match(/(?:^|[^\p{L}\d])([-−]?\d+)/u);
  if (!m) return null;
  const n = Number(m[1].replace('−', '-'));
  if (!era) return n;
  const off = Number(era.offset.replace(',', '.')) || 0;
  return era.back ? off - n : off + n;
}

export function eraAt(year: number, eras: Era[]): string {
  const sorted = eras.filter((e) => !e.back && e.name && e.offset.trim() !== '').map((e) => ({ name: e.name, o: Number(e.offset) || 0 })).sort((a, b) => a.o - b.o);
  let name = '';
  for (const e of sorted) if (e.o <= year) name = e.name;
  return name;
}

/** Круглі поділки шкали років. */
export function ticks(min: number, max: number, count: number): number[] {
  const span = Math.max(1, max - min);
  const rough = span / Math.max(1, count);
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 5, 10].find((m) => m * pow >= rough) || 10) * pow);
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  return out;
}
