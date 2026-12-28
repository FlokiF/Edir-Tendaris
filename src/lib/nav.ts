// Порядок вкладок і груп бічної панелі. Чиста логіка без інтерфейсу: зберігається в акаунті (параметр nav).
import { GROUPS, SECTIONS, type GroupId } from './sections';

export type NavLayout = { id: string; items: string[] }[];

export const defaultLayout = (): NavLayout => GROUPS.map((g) => ({ id: g.id, items: SECTIONS.filter((s) => s.group === g.id).map((s) => s.id) }));

/**
 * Збережене розташування, доповнене всім, чого в ньому ще немає: нові розділи потрапляють у свою групу.
 * cats — власні категорії цього всесвіту. Невідомі ідентифікатори (категорії інших усесвітів) лишаються на місцях.
 */
export function layoutOf(saved: unknown, cats: string[] = []): NavLayout {
  const seen = new Set<string>();
  const out: NavLayout = [];
  if (Array.isArray(saved)) {
    for (const g of saved) {
      if (!g || !GROUPS.some((x) => x.id === g.id) || out.some((x) => x.id === g.id) || !Array.isArray(g.items)) continue;
      out.push({ id: g.id, items: g.items.filter((i: unknown): i is string => typeof i === 'string' && !seen.has(i) && !!seen.add(i)) });
    }
  }
  const base = defaultLayout();
  for (const g of base) {
    let mine = out.find((x) => x.id === g.id);
    if (!mine) { mine = { id: g.id, items: [] }; out.push(mine); }
    g.items.forEach((id, i) => {
      if (seen.has(id)) return;
      // Стаємо після найближчого сусіда з типового порядку, якщо він у цій самій групі.
      const before = g.items.slice(0, i).reverse().find((x) => mine!.items.includes(x));
      mine!.items.splice(before ? mine!.items.indexOf(before) + 1 : mine!.items.length, 0, id);
      seen.add(id);
    });
  }
  const library = out.find((x) => x.id === ('library' satisfies GroupId))!;
  for (const c of cats) if (!seen.has(c)) library.items.push(c);
  return out;
}

/** Перенести вкладку в групу перед before (або в кінець). */
export function moveItem(layout: NavLayout, id: string, group: string, before: string | null): NavLayout {
  if (id === before) return layout;
  const next = layout.map((g) => ({ ...g, items: g.items.filter((x) => x !== id) }));
  const target = next.find((g) => g.id === group);
  if (!target) return layout;
  const at = before ? target.items.indexOf(before) : -1;
  target.items.splice(at < 0 ? target.items.length : at, 0, id);
  return next;
}
export function moveGroup(layout: NavLayout, id: string, before: string | null): NavLayout {
  const g = layout.find((x) => x.id === id);
  if (!g || id === before) return layout;
  const next = layout.filter((x) => x.id !== id);
  const at = before ? next.findIndex((x) => x.id === before) : -1;
  next.splice(at < 0 ? next.length : at, 0, g);
  return next;
}
/** Крок угору чи вниз серед видимих сусідів; з краю групи вкладка переходить у сусідню групу. */
export function stepItem(layout: NavLayout, id: string, dir: -1 | 1, visible: (id: string) => boolean): NavLayout {
  const gi = layout.findIndex((g) => g.items.includes(id));
  if (gi < 0) return layout;
  const shown = layout[gi].items.filter((x) => x === id || visible(x));
  const i = shown.indexOf(id);
  if (dir < 0 && i > 0) return moveItem(layout, id, layout[gi].id, shown[i - 1]);
  if (dir > 0 && i < shown.length - 1) return moveItem(layout, id, layout[gi].id, shown[i + 2] ?? null);
  const near = layout[gi + dir];
  return near ? moveItem(layout, id, near.id, dir > 0 ? near.items.find(visible) ?? null : null) : layout;
}
export function stepGroup(layout: NavLayout, id: string, dir: -1 | 1): NavLayout {
  const i = layout.findIndex((g) => g.id === id);
  if (dir < 0) return i > 0 ? moveGroup(layout, id, layout[i - 1].id) : layout;
  return i < layout.length - 1 ? moveGroup(layout, id, layout[i + 2]?.id ?? null) : layout;
}
