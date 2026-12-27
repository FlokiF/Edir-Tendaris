// Власні типи місць. Список спільний для всіх акаунтів і всесвітів цього комп’ютера.
// Тип, уже вписаний у місце, зберігається в самому записі, тож друзі бачать його після обміну.
import { backend } from './backend';
import { PLACE_TYPES } from './geo';

const KEY = 'placeTypes';
const MAX_LENGTH = 60;
const lower = (s: string) => s.trim().toLocaleLowerCase('uk');

let custom: string[] = [];
let loading: Promise<void> | null = null;
let queue: Promise<void> = Promise.resolve();
const subs = new Set<() => void>();

export function parseTypes(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string' && !!t.trim()) : [];
  } catch { return []; }
}

export function loadPlaceTypes(): Promise<void> {
  loading ??= backend.shared.get(KEY).then((raw) => { custom = parseTypes(raw); subs.forEach((f) => f()); })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

/** Зміни йдуть по черзі й лише після читання, щоб не затерти вже збережений список. */
function change(next: (list: string[]) => string[]): Promise<void> {
  const run = queue.then(async () => {
    await loadPlaceTypes();
    const list = next(custom);
    if (list === custom) return;
    await backend.shared.set(KEY, JSON.stringify(list));
    custom = list;
    subs.forEach((f) => f());
  });
  queue = run.catch(() => {});
  return run;
}

export const addPlaceType = (name: string) => {
  const type = name.trim().slice(0, MAX_LENGTH);
  return change((list) => (!type || [...PLACE_TYPES, ...list].some((t) => lower(t) === lower(type)) ? list : [...list, type]));
};
export const removePlaceType = (name: string) => change((list) => (list.includes(name) ? list.filter((t) => t !== name) : list));

export const customPlaceTypes = () => custom;
export const onPlaceTypes = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };

/** Усе, що пропонувати в полі «Тип»: звичні, свої, а також ті, що вже є в інших місцях всесвіту. */
export function placeTypeOptions(used: string[]): string[] {
  const out = new Map<string, string>();
  for (const t of [...PLACE_TYPES, ...custom, ...[...used].sort((a, b) => a.localeCompare(b, 'uk'))]) {
    if (t && t.trim() && !out.has(lower(t))) out.set(lower(t), t);
  }
  return [...out.values()];
}
