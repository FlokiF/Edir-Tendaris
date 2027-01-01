// Порядок подій спільний для всіх хронологій: число, яке можна вставити між двома сусідніми.
import { get, list, patchMany, project } from './store';
import { parseYear } from './dates';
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

/** Місце нової події за датою: серед подій цих держав, а якщо держав не названо — серед усіх. */
export function orderForDate(date: string, states: string[] = []): number {
  const all = allEvents(), eras = project()?.eras || [], y = parseYear(date, eras, '');
  const mine = states.length ? all.filter((e) => [e.stateId, ...e.stateIds].some((x: string) => states.includes(x))) : all;
  const before = y === null ? mine.at(-1) : mine.filter((e) => { const v = parseYear(e.dateStart, eras, e.sortYear); return v === null || v <= y; }).at(-1);
  const first = before ? null : mine[0], after = before ? all[all.findIndex((e) => e.id === before.id) + 1] : first;
  return orderBetween(first ? all[all.findIndex((e) => e.id === first.id) - 1] : before, after);
}
