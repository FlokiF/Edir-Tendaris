// Формат довгих текстів: звичайний текст із невеликою частиною Markdown. Кожен рядок — окремий блок,
// тож старі описи читаються без змін. Зображення — окремий рядок «![назва.png|60|center](att:ID)»,
// а сам файл лежить серед вкладень всесвіту.
export interface Run { text: string; bold?: boolean; italic?: string; link?: string }
export type Align = 'left' | 'center' | 'right';
export type Block =
  | { type: 'p'; runs: Run[] }
  | { type: 'h'; level: number; runs: Run[] }
  | { type: 'li'; list: 'bullet' | 'ordered'; marker: string; indent: number; runs: Run[] }
  | { type: 'img'; id: string; alt: string; width: number; align: Align };

const IMAGE = /^!\[([^\]|]*)(?:\|(\d{1,3}))?(?:\|(left|center|right))?\]\(att:([A-Za-z0-9_]{1,80})\)$/;
const HEADING = /^(#{1,3}) (.*)$/;
const BULLET = /^((?: {2}){0,4})([-*+]) (.*)$/;
const ORDERED = /^((?: {2}){0,4})(\d{1,3}[.)]) (.*)$/;
/** Рядок, який без зворотної косої означав би щось інше, ніж звичайний абзац. */
const BLOCKISH = /^(#{1,3} |(?: {2}){0,4}(?:[-*+]|\d{1,3}[.)]) |!\[[^\]]*\]\(att:)/;

export const imageLine = (b: { id: string; alt: string; width: number; align: Align }) =>
  `![${b.alt.replace(/[[\]|\n]/g, ' ')}|${Math.round(b.width)}|${b.align}](att:${b.id})`;

/* ---------- Рядкове форматування ---------- */
const ESCAPABLE = '\\*_[]';
const word = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
const space = (c: string | undefined) => !c || /\s/.test(c);

/** Позиція закривального розділювача або -1. */
function closing(s: string, from: number, mark: string): number {
  for (let j = from; j < s.length; j++) {
    if (s[j] === '\\' && ESCAPABLE.includes(s[j + 1] ?? '')) { j++; continue; }
    if (mark.length === 1 && s[j] === mark && s[j + 1] === mark) {
      // Подвійний розділювач усередині курсиву — це жирний фрагмент: пропускаємо його цілком.
      const end = closing(s, j + 2, mark + mark);
      if (end >= 0) { j = end + 1; continue; }
    }
    if (s.startsWith(mark, j) && j > from && !space(s[j - 1]) && !(mark.includes('_') && word(s[j + mark.length]))) {
      // «**а*б***»: перша зірочка з трьох закриває курсив усередині жирного.
      if (mark.length === 2 && s[j + 2] === mark[0] && (s.slice(from, j).replace(/\\./g, '').replaceAll(mark, '').split(mark[0]).length - 1) % 2) continue;
      return j;
    }
  }
  return -1;
}

function inline(s: string, marks: Omit<Run, 'text'>, out: Run[]) {
  let text = '';
  const flush = () => { if (text) out.push({ text, ...marks }); text = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && ESCAPABLE.includes(s[i + 1] ?? '')) { text += s[++i]; continue; }
    if (c === '[' && !marks.link && s[i - 1] !== '!' && s[i - 1] !== '[') {
      const m = /^\[((?:\\.|[^[\]\\])+)\]\(([^()\s]+)\)/.exec(s.slice(i));
      if (m) { flush(); inline(m[1], { ...marks, link: m[2] }, out); i += m[0].length - 1; continue; }
    }
    if (c === '*' || c === '_') {
      const mark = s.startsWith(c.repeat(3), i) ? c.repeat(3) : s[i + 1] === c ? c + c : c;
      const opens = !space(s[i + mark.length]) && !(c === '_' && word(s[i - 1]));
      const taken = (mark.length >= 2 && marks.bold) || (mark.length !== 2 && marks.italic);
      const end = opens && !taken ? closing(s, i + mark.length, mark) : -1;
      if (end >= 0) {
        flush();
        inline(s.slice(i + mark.length, end), { ...marks, ...(mark.length >= 2 ? { bold: true } : {}), ...(mark.length !== 2 ? { italic: c } : {}) }, out);
        i = end + mark.length - 1;
        continue;
      }
      text += mark;
      i += mark.length - 1;
      continue;
    }
    text += c;
  }
  flush();
}

const same = (a: Run, b: Run) => !!a.bold === !!b.bold && (a.italic || '') === (b.italic || '') && (a.link || '') === (b.link || '');
export function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && same(last, r)) last.text += r.text;
    else out.push({ ...r });
  }
  return out;
}
export function parseInline(s: string): Run[] {
  const out: Run[] = [];
  inline(s, {}, out);
  return mergeRuns(out);
}

type MarkName = 'link' | 'bold' | 'italic';
/** Першою відкривається та позначка, що тягнеться найдалі: так зберігається вкладеність. */
function write(runs: Run[], open: Set<MarkName>, escape: (t: string) => string): string {
  let out = '';
  for (let i = 0; i < runs.length;) {
    let best: MarkName | null = null, span = i + 1;
    for (const name of ['link', 'bold', 'italic'] as const) {
      if (open.has(name) || !runs[i][name]) continue;
      let j = i + 1;
      while (j < runs.length && runs[j][name] === runs[i][name]) j++;
      if (!best || j > span) { best = name; span = j; }
    }
    if (!best) { out += escape(runs[i].text); i++; continue; }
    const inner = write(runs.slice(i, span), new Set([...open, best]), escape);
    if (best === 'link') out += `[${inner}](${runs[i].link})`;
    else {
      const mark = best === 'bold' ? '**' : runs[i].italic!;
      // Пробіли по краях лишаються зовні: інакше розділювач не розпізнається.
      const [, before, body, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!;
      out += body ? `${before}${mark}${body}${mark}${after}` : inner;
    }
    i = span;
  }
  return out;
}

const signature = (runs: Run[]) => {
  // Пробіли не мають видимого жирного чи курсиву.
  const chars: string[] = [];
  for (const r of runs) for (const c of r.text) chars.push(space(c) ? c : `${c}${r.bold ? 'b' : ''}${r.italic ? 'i' : ''}${r.link || ''}`);
  return chars.join('\u0000');
};
export function writeInline(runs: Run[]): string {
  const merged = mergeRuns(runs);
  const loose = write(merged, new Set(), (t) => t);
  if (signature(parseInline(loose)) === signature(merged)) return loose;
  // Набраний текст схожий на розмітку: захищаємо спеціальні символи.
  return write(merged, new Set(), (t) => t.replace(/[\\*_[\]]/g, '\\$&'));
}

/* ---------- Блоки ---------- */
export function parseRich(source: string): Block[] {
  return String(source ?? '').replace(/\r\n?/g, '\n').split('\n').map((line): Block => {
    let m = IMAGE.exec(line);
    if (m) return { type: 'img', alt: m[1], width: Math.min(100, Math.max(10, Number(m[2] || 100))), align: (m[3] as Align) || 'center', id: m[4] };
    if (line.startsWith('\\') && BLOCKISH.test(line.slice(1))) return { type: 'p', runs: parseInline(line.slice(1)) };
    const escaped = /^((?: {2}){0,4}\d{1,3})\\([.)] )/.exec(line);
    if (escaped) return { type: 'p', runs: parseInline(line.replace('\\', '')) };
    m = HEADING.exec(line);
    if (m) return { type: 'h', level: m[1].length, runs: parseInline(m[2]) };
    m = BULLET.exec(line);
    if (m) return { type: 'li', list: 'bullet', indent: m[1].length / 2, marker: m[2], runs: parseInline(m[3]) };
    m = ORDERED.exec(line);
    if (m) return { type: 'li', list: 'ordered', indent: m[1].length / 2, marker: m[2], runs: parseInline(m[3]) };
    return { type: 'p', runs: parseInline(line) };
  });
}

export function serializeRich(blocks: Block[]): string {
  return blocks.map((b) => {
    if (b.type === 'img') return imageLine(b);
    const text = writeInline(b.runs).replace(/\n/g, ' ');
    if (b.type === 'h') return `${'#'.repeat(b.level)} ${text}`;
    if (b.type === 'li') return `${'  '.repeat(b.indent)}${b.marker} ${text}`;
    if (!BLOCKISH.test(text)) return text;
    return /^(?: {2}){0,4}\d/.test(text) ? text.replace(/(\d)([.)] )/, '$1\\$2') : `\\${text}`;
  }).join('\n');
}

/** Лише слова: для коротких уривків, пошуку й підказок. */
export function plainText(source: string): string {
  return parseRich(source).map((b) => (b.type === 'img' ? '' : b.runs.map((r) => r.text).join(''))).filter((t) => t.trim()).join('\n');
}
export const imageIds = (source: string): string[] => [...String(source ?? '').matchAll(/\]\(att:([A-Za-z0-9_]{1,80})\)/g)].map((m) => m[1]);
/** Усі вкладення, на які посилається запис: портрети та зображення в будь-якому тексті. */
export function attachmentsOf(entity: object): string[] {
  // Запис доповнення тримає свій портрет усередині data: він їде разом із записом так само.
  const top = entity as { kind?: string; data?: object }, e = (top.kind === 'mod' ? top.data || {} : top) as { portraitId?: string; portraitSourceId?: string; bgImageId?: string };
  return [...new Set([e.portraitId, e.portraitSourceId, e.bgImageId, ...imageIds(JSON.stringify(entity))].filter(Boolean) as string[])];
}
