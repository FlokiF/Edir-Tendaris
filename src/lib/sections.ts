// Реєстр розділів: єдине місце, де описано, що є в програмі. Бічна панель, пошук, атмосфера й майбутня
// мобільна навігація читають його. Новий розділ: додати рядок сюди — і він сам з'явиться у своїй групі,
// навіть у тих, хто вже переставив вкладки по-своєму.
import type { Kind } from './model';

export type GroupId = 'realm' | 'persons' | 'myth' | 'history' | 'library';
/** Фонова атмосфера розділу (див. ambient.ts). */
export type Scene = 'forest' | 'castle' | 'parchment' | 'pages' | 'mystic' | 'library' | 'crowd'
  // аметистова тема
  | 'core' | 'orbit' | 'signal';
export type Area = 'menu' | 'realm' | 'trees' | 'myth' | 'history' | 'library';

export interface Section {
  id: string; label: string; icon: string; group: GroupId;
  /** Перші частини адрес, які належать розділу. */
  routes: string[];
  kind?: Kind;
  /** Ключ у «Розділи в меню»: кілька розділів можуть ховатися разом. */
  hide?: string;
  area?: Area;
}

export const GROUPS: { id: GroupId; label: string; icon: string }[] = [
  { id: 'realm', label: 'Державотворення', icon: 'realm' },
  { id: 'persons', label: 'Персонажі та родоводи', icon: 'persons' },
  { id: 'myth', label: 'Міфологія та сутності', icon: 'myth' },
  { id: 'history', label: 'Літопис та історія', icon: 'history' },
  { id: 'library', label: 'Бібліотека знань', icon: 'library' },
];

export const SECTIONS: Section[] = [
  { id: 'states', label: 'Держави', icon: 'state', group: 'realm', routes: ['states', 'branches', 's'], kind: 'state' },
  { id: 'politics', label: 'Політична мапа', icon: 'politics', group: 'realm', routes: ['politics'], hide: 'politics' },
  { id: 'dyns', label: 'Династії', icon: 'dynasty', group: 'realm', routes: ['dyns'], kind: 'dynasty', hide: 'dyns' },
  { id: 'orgs', label: 'Організації', icon: 'org', group: 'realm', routes: ['orgs'], kind: 'org', hide: 'orgs' },
  { id: 'peoples', label: 'Народи та раси', icon: 'people', group: 'realm', routes: ['peoples'], kind: 'people', hide: 'peoples' },
  { id: 'places', label: 'Географія', icon: 'place', group: 'realm', routes: ['places'], kind: 'place', hide: 'places' },
  { id: 'chars', label: 'Персонажі', icon: 'character', group: 'persons', routes: ['chars'], kind: 'character', hide: 'chars' },
  { id: 'tree', label: 'Сімейні дерева', icon: 'tree', group: 'persons', routes: ['tree'], hide: 'chars', area: 'trees' },
  { id: 'dtree', label: 'Династичні дерева', icon: 'dtree', group: 'persons', routes: ['dtree'], hide: 'dyns', area: 'trees' },
  { id: 'gods', label: 'Пантеон богів', icon: 'god', group: 'myth', routes: ['gods', 'gtree'], kind: 'god', hide: 'gods' },
  { id: 'pantheon', label: 'Ієрархія пантеону', icon: 'hierarchy', group: 'myth', routes: ['pantheon'], hide: 'gods' },
  { id: 'creatures', label: 'Енциклопедія сутностей', icon: 'creature', group: 'myth', routes: ['creatures'], kind: 'creature', hide: 'creatures' },
  { id: 'artifacts', label: 'Артефакти', icon: 'artifact', group: 'myth', routes: ['artifacts'], kind: 'artifact', hide: 'artifacts' },
  { id: 'rels', label: 'Релігії', icon: 'religion', group: 'myth', routes: ['rels'], kind: 'religion', hide: 'rels' },
  { id: 'annals', label: 'Загальна історія', icon: 'annals', group: 'history', routes: ['annals'], hide: 'history' },
  { id: 'history', label: 'Атлас часу', icon: 'atlas', group: 'history', routes: ['history'], hide: 'history' },
  { id: 'events', label: 'Історичні події', icon: 'event', group: 'history', routes: ['events'], kind: 'event', hide: 'history' },
  { id: 'periods', label: 'Періоди', icon: 'period', group: 'history', routes: ['periods'], kind: 'period', hide: 'history' },
  { id: 'wars', label: 'Війни та конфлікти', icon: 'conflict', group: 'history', routes: ['wars'], kind: 'conflict', hide: 'history' },
  { id: 'chronicles', label: 'Хронології держав', icon: 'chronicle', group: 'history', routes: ['chronicles'], hide: 'history' },
  { id: 'terms', label: 'Термінологія', icon: 'term', group: 'library', routes: ['terms'], kind: 'term', hide: 'terms' },
  { id: 'lexicon', label: 'Енциклопедія', icon: 'lexicon', group: 'library', routes: ['lexicon'], hide: 'lexicon' },
  { id: 'own', label: 'Власні записи', icon: 'own', group: 'library', routes: ['own'], hide: 'own' },
];
/** Що можна сховати в налаштуваннях усесвіту. Ключі ті самі, що й у попередніх версіях. */
export const HIDEABLE: [string, string][] = [
  ['chars', 'Персонажі та сімейні дерева'], ['dyns', 'Династії та їхні дерева'], ['orgs', 'Організації'], ['peoples', 'Народи та раси'], ['places', 'Географія'],
  ['politics', 'Політична мапа'], ['gods', 'Пантеон та його ієрархія'], ['creatures', 'Сутності'], ['artifacts', 'Артефакти'], ['rels', 'Релігії'], ['history', 'Літопис та історія'], ['terms', 'Термінологія'], ['lexicon', 'Енциклопедія'], ['own', 'Власні записи'],
];

export const sectionOf = (route: string) => SECTIONS.find((s) => s.routes.includes(route.split('-')[0]));
/** Іконка й адреса картки для виду запису. */
export const iconOf = (kind: Kind): string => (kind === 'record' ? 'record' : SECTIONS.find((s) => s.kind === kind)?.icon || 'record');
export const routeOf = (kind: Kind): string => SECTIONS.find((s) => s.kind === kind)?.id || '';

/** Область атмосфери для адреси; null — не змінювати те, що звучить (налаштування, пошук). */
export function areaOf(route: string): Area | null {
  const first = route.split('-')[0];
  const s = sectionOf(route);
  if (s) return s.area || (s.group === 'persons' ? 'realm' : s.group);
  // Хронологія всередині держави — теж історія.
  if (first === 'cat') return 'library';
  if (first === 'home') return 'realm';
  return null;
}
