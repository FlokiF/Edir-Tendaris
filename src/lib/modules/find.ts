// Записи увімкнених доповнень для спільних частин програми: загального пошуку та блоку «Зв’язки».
// Домовленість: запис доповнення, який посилається на бібліотеку, тримає це в data.links або вкладених переліках як { kind, id, name }.
import { list, nameOf } from '../store';
import type { Entity } from '../model';
import { activeModules } from './registry';

export interface Found { doc: Entity; module: string; label: string; icon: string; route: string }
function open(): { doc: Entity; module: string; label: string; icon: string; route: string }[] {
  const active = new Map(activeModules().map((p) => [p.manifest.id, p.manifest]));
  return list('mod').flatMap((doc) => {
    const m = active.get(doc.moduleId), c = m?.collections[doc.collection];
    return m && c?.open ? [{ doc, module: m.name, label: c.label, icon: m.views.find((v) => v.id === c.open)?.icon || m.icon, route: `mod-${m.id}-${c.open}-${doc.id}` }] : [];
  });
}
export function findInModules(q: string): Found[] {
  const text = q.trim().toLocaleLowerCase('uk');
  return text ? open().filter((x) => nameOf(x.doc).toLocaleLowerCase('uk').includes(text)).sort((a, b) => nameOf(a.doc).localeCompare(nameOf(b.doc), 'uk')).slice(0, 100) : [];
}
/** Які записи доповнень посилаються на цей запис бібліотеки. */
export const linkedFromModules = (id: string): Found[] => open().filter((x) => mentions(x.doc.data, id));
function mentions(v: unknown, id: string, depth = 0): boolean {
  if (!v || typeof v !== 'object' || depth > 6) return false;
  if (Array.isArray(v)) return v.some((x) => mentions(x, id, depth + 1));
  const o = v as Record<string, unknown>;
  return (o.id === id && typeof o.kind === 'string') || Object.values(o).some((x) => mentions(x, id, depth + 1));
}
