// Порядок подій спільний для всіх хронологій: число, яке можна вставити між двома сусідніми.
import { get, list, patchMany } from './store';
import type { Entity } from './model';

export const allEvents = (): Entity[] => [...list('event')].sort((a, b) => a.order - b.order || a.c - b.c);

/** Нова подія між двома сусідніми. Якщо проміжок вичерпано, перенумеровуємо. */
export function orderBetween(before: Entity | null | undefined, after: Entity | null | undefined): number {
  if (!before && !after) { const all = allEvents(); return all.length ? all[all.length - 1].order + 1000 : 1000; }
  if (!before) return after!.order - 1000;
  if (!after) return before.order + 1000;
  if (after.order - before.order < 0.001) {
    patchMany(allEvents().map((e, i) => [e.id, { order: (i + 1) * 1000 }]));
    return orderBetween(get(before.id), get(after.id));
  }
  return (before.order + after.order) / 2;
}
