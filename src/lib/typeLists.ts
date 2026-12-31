// Власні типи: місць, сутностей, артефактів, категорії термінів. Список спільний для всіх акаунтів і всесвітів
// цього комп’ютера. Тип, уже вписаний у запис, зберігається в самому записі, тож друзі бачать його після обміну.
import { backend, type SharedKey } from './backend';
import { PLACE_TYPES } from './geo';

const MAX_LENGTH = 60;
const lower = (s: string) => s.trim().toLocaleLowerCase('uk');

export function parseTypes(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string' && !!t.trim()) : [];
  } catch { return []; }
}

export function typeList(key: SharedKey, presets: string[]) {
  let custom: string[] = [];
  let loading: Promise<void> | null = null;
  let queue: Promise<void> = Promise.resolve();
  const subs = new Set<() => void>();
  const load = (): Promise<void> => {
    loading ??= backend.shared.get(key).then((raw) => { custom = parseTypes(raw); subs.forEach((f) => f()); })
      .catch((e) => { loading = null; throw e; });
    return loading;
  };
  /** Зміни йдуть по черзі й лише після читання, щоб не затерти вже збережений список. */
  const change = (next: (list: string[]) => string[]): Promise<void> => {
    const run = queue.then(async () => {
      await load();
      const list = next(custom);
      if (list === custom) return;
      await backend.shared.set(key, JSON.stringify(list));
      custom = list;
      subs.forEach((f) => f());
    });
    queue = run.catch(() => {});
    return run;
  };
  return {
    presets, load,
    custom: () => custom,
    onChange: (f: () => void) => { subs.add(f); return () => void subs.delete(f); },
    add: (name: string) => {
      const type = name.trim().slice(0, MAX_LENGTH);
      return change((list) => (!type || [...presets, ...list].some((t) => lower(t) === lower(type)) ? list : [...list, type]));
    },
    remove: (name: string) => change((list) => (list.includes(name) ? list.filter((t) => t !== name) : list)),
    /** Усе, що пропонувати: звичні, свої, а також ті, що вже є в інших записах усесвіту. */
    options: (used: string[]): string[] => {
      const out = new Map<string, string>();
      for (const t of [...presets, ...custom, ...[...used].sort((a, b) => a.localeCompare(b, 'uk'))]) if (t && t.trim() && !out.has(lower(t))) out.set(lower(t), t);
      return [...out.values()];
    },
  };
}

export const TYPE_LISTS = {
  state: typeList('stateTypes', ['Королівство', 'Імперія', 'Республіка', 'Князівство', 'Герцогство', 'Конфедерація', 'Місто-держава', 'Ханство', 'Теократія']),
  org: typeList('orgTypes', ['Орден', 'Гільдія', 'Фракція', 'Партія', 'Культ', 'Таємне товариство', 'Найманці']),
  conflict: typeList('conflictTypes', ['Війна', 'Громадянська війна', 'Повстання', 'Облога', 'Битва', 'Релігійний конфлікт', 'Династична усобиця']),
  event: typeList('eventTypes', ['Заснування', 'Війна', 'Революція', 'Династична зміна', 'Релігійна реформа', 'Катастрофа', 'Відкриття', 'Розпад', 'Об’єднання', 'Угода']),
  place: typeList('placeTypes', PLACE_TYPES),
  creature: typeList('creatureTypes', ['Монстр', 'Міфічна істота', 'Надприродне створіння', 'Дух', 'Демон', 'Ангел', 'Магічна істота', 'Унікальний вид']),
  artifact: typeList('artifactTypes', ['Зброя', 'Обладунок', 'Прикраса', 'Книга', 'Реліквія', 'Символ влади', 'Інструмент', 'Посудина']),
  term: typeList('termTypes', ['Слово', 'Титул', 'Посада', 'Політика', 'Релігія', 'Магія', 'Культура']),
};
export type TypedKind = keyof typeof TYPE_LISTS;
