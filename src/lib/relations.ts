// Універсальні зв'язки між будь-якими записами. Запис rel один на пару, тож зв'язок видно з обох боків,
// а дані об'єктів ніде не копіюються: показується сам об'єкт. Новим розділам досить викликати ці функції.
import { get, list, raw, patch, trash, createWithId, nameOf, CARD_KINDS } from './store';
import type { Entity, Kind } from './model';
import { mentions } from './refs';

export interface Related { rel: Entity; other: Entity }

const relId = (a: string, b: string) => `rel_${[a, b].sort().join('_')}`.slice(0, 80);

export const rels = () => list('rel').filter((r) => get(r.a) && get(r.b));
export function relatedTo(id: string, kinds?: Kind[]): Related[] {
  return list('rel').flatMap((rel) => {
    if (rel.a !== id && rel.b !== id) return [];
    const other = get(rel.a === id ? rel.b : rel.a);
    return other && (!kinds || kinds.includes(other.kind)) ? [{ rel, other }] : [];
  }).sort((x, y) => CARD_KINDS.indexOf(x.other.kind) - CARD_KINDS.indexOf(y.other.kind) || nameOf(x.other).localeCompare(nameOf(y.other), 'uk'));
}

/** Пов'язати. Повторний виклик не створює другого зв'язку. Повертає id або порожньо, якщо зв'язати не можна. */
export function relate(a: string, b: string, label = ''): string {
  if (a === b || !get(a) || !get(b) || !CARD_KINDS.includes(get(a)!.kind) || !CARD_KINDS.includes(get(b)!.kind)) return '';
  const id = relId(a, b);
  const old = raw(id);
  if (old && !old.del && !old.purged) { if (label && !old.label) patch(id, { label }); return id; }
  // Прибраний раніше зв'язок відновлюється разом зі своїм підписом.
  return createWithId('rel', id, { a, b, label: label || (old && !old.purged ? old.label : ''), notes: old?.notes || '' });
}
export function unrelate(a: string, b: string) {
  const r = raw(relId(a, b));
  if (r && !r.del && !r.purged) trash(r.id);
}

/* ---------- Шлях артефакту ---------- */
export const journeyOf = (artifactId: string) => list('possession').filter((p) => p.artifactId === artifactId).sort((a, b) => a.order - b.order || a.c - b.c);
/** Останній запис шляху без дати кінця: нинішній власник. */
export const currentOwner = (artifactId: string): Entity | null => { const last = journeyOf(artifactId).at(-1); return last && !String(last.end).trim() ? last : null; };
export const ownerName = (p: Entity) => (get(p.ownerId) ? nameOf(get(p.ownerId)) : String(p.ownerText || '').trim());
/** Артефакти, які колись належали записові або були в цьому місці. */
export function artifactsOf(id: string): { artifact: Entity; step: Entity }[] {
  return list('possession').flatMap((step) => { const artifact = get(step.artifactId); return artifact && (step.ownerId === id || step.placeId === id) ? [{ artifact, step }] : []; });
}

/** Скільки живих записів помітять зникнення цього: для попередження перед видаленням. */
export function dependents(e: Entity): number {
  const ids = new Set([...mentions(e).map((x) => x.id), ...relatedTo(e.id).map((x) => x.other.id), ...artifactsOf(e.id).map((x) => x.artifact.id)]);
  for (const k of list('kin')) if (k.a === e.id || k.b === e.id) ids.add(k.a === e.id ? k.b : k.a);
  const mark = `/${e.id}`;
  for (const d of list('mod')) if (String(d.origin?.ref || '').endsWith(mark)) ids.add(d.id);
  ids.delete('');
  return ids.size;
}
