// Зображення з описів у нотатках Obsidian: «![[назва-ID.png|ширина]]» і самі файли поруч.
import { backend } from './backend';
import { safeName } from './markdown';

export const IMAGE_DIR = 'Зображення';
export interface NoteImage { id: string; file: string }

const EMBED = /!\[([^\]|\n]*)(?:\|(\d{1,3}))?(?:\|(?:left|center|right))?\]\(att:([A-Za-z0-9_]{1,80})\)/g;
/** Ширина в Obsidian задається в пікселях; 100% — це приблизно ширина його колонки. */
const COLUMN = 7;

export function imageFileName(alt: string, id: string) {
  const ext = /\.([a-z0-9]{2,4})$/i.exec(alt)?.[1].toLowerCase() || 'png';
  return `${safeName(alt.replace(/\.[a-z0-9]{2,4}$/i, '')) || 'Зображення'}-${id}.${ext}`;
}

/** Вставки зображень і внутрішні посилання програми → синтаксис Obsidian. names: id запису → назва нотатки. */
export function toObsidian(text: string, names: Record<string, string>): { text: string; images: NoteImage[] } {
  const images = new Map<string, string>();
  const out = text
    .replace(EMBED, (_m, alt: string, width: string | undefined, id: string) => {
      const file = imageFileName(alt, id);
      images.set(id, file);
      return `![[${file}${width && Number(width) < 100 ? `|${Number(width) * COLUMN}` : ''}]]`;
    })
    .replace(/(?<![!\\])\[((?:\\.|[^\]\\\n])*)\]\(#([^)\s]+)\)/g, (m, label: string, route: string) => {
      const id = route.split(/[-/]/).find((part) => names[part]);
      if (!id) return m;
      const shown = label.replace(/\\(.)/g, '$1').replace(/[[\]|]/g, ' ');
      return shown === names[id] ? `[[${names[id]}]]` : `[[${names[id]}|${shown}]]`;
    });
  return { text: out, images: [...images].map(([id, file]) => ({ id, file })) };
}

/** Зворотне перетворення під час імпорту: лише для зображень, які вже є в цьому всесвіті. */
export function fromObsidian(text: string, have: Set<string>): string {
  return text.replace(/!\[\[(?:[^\]|]*\/)?([^\]|/]*)-([A-Za-z0-9_]{8,80})\.([a-z0-9]{2,4})(?:\|(\d{1,4}))?\]\]/g, (m, base: string, id: string, ext: string, px: string | undefined) => {
    if (!have.has(id)) return m;
    const width = px ? Math.max(10, Math.min(100, Math.round(Number(px) / COLUMN))) : 100;
    return `![${base}.${ext}|${width}|center](att:${id})`;
  });
}

/** Дані зображень; відсутні на цьому комп’ютері пропускаються й рахуються окремо. */
export async function loadImages(images: NoteImage[]): Promise<{ files: (NoteImage & { data: string })[]; missing: number }> {
  const files: (NoteImage & { data: string })[] = [];
  let missing = 0;
  for (const image of new Map(images.map((i) => [i.id, i])).values()) {
    const [a] = await backend.attachGet(image.id);
    if (a) files.push({ ...image, data: a.data });
    else missing++;
  }
  return { files, missing };
}
