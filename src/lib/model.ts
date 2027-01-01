// Модель даних. Жодних наперед заповнених даних: лише порожні поля.
export type Kind =
  | 'project' | 'state' | 'event' | 'link' | 'character' | 'dynasty' | 'religion' | 'people'
  | 'period' | 'place' | 'conflict' | 'org' | 'category' | 'record' | 'kin' | 'reign' | 'holding'
  | 'god' | 'creature' | 'artifact' | 'term' | 'rel' | 'possession' | 'mod'
  | 'pantheon' | 'seat' | 'bond' | 'pact' | 'pactlog' | 'pacttype' | 'polnode' | 'mood';

/** Види, що мають власну сторінку: пошук, посилання, експорт і вибір записів беруть список звідси. */
export const CARD_KINDS: Kind[] = ['state', 'character', 'dynasty', 'religion', 'people', 'event', 'period', 'place', 'conflict', 'org', 'god', 'creature', 'artifact', 'term', 'record'];
/** Хто може мати родинні зв’язки (записи kin). */
export const KIN_KINDS: Kind[] = ['character', 'god'];

/** Версійний вектор: лічильник правок кожного пристрою (для виявлення конфліктів). */
export type VV = Record<string, number>;

export interface Entity {
  id: string;
  kind: Kind;
  /** Час останньої зміни та створення (мс). */
  u: number;
  c: number;
  vv: VV;
  del?: number;
  purged?: boolean;
  // Решта полів залежить від виду запису (див. SCHEMA).
  [field: string]: any;
}

export const SCHEMA: Record<Kind, Record<string, unknown>> = {
  project: { name: '', about: '', eras: [], hidden: [] },
  state: {
    name: '', altNames: '', nameOrigin: '', type: '', peopleIds: [], capital: '', capitalId: '', territory: '', summary: '', status: '',
    fDate: '', fPeriod: '', fPeriodId: '', fFounders: '', fFounderIds: [], fOrigin: '', fReason: '', fCircumstances: '',
    fTerritories: '', fSystem: '', fReligionIds: [], fNotes: '',
    government: '', succession: '', dynastyIds: [], institutions: '', divisions: '', polFeatures: '',
    religions: [], history: '', notes: '',
    // Прапор або символ зберігається так само, як портрет. rulerId — правитель, якщо його не видно з династичного дерева.
    portraitId: '', portraitSourceId: '', portraitCrop: '', rulerId: '',
  },
  event: {
    stateId: '', order: 0, title: '', dateStart: '', dateEnd: '', period: '', periodId: '', type: '', sortYear: '', line: '',
    desc: '', causes: '', effects: '', participants: '', characterIds: [], stateIds: [], dynastyIds: [],
    placeIds: [], orgIds: [], conflictIds: [], notes: '',
  },
  link: { from: '', to: '', type: 'Розпад', date: '', reason: '', territory: '', notes: '', eventId: '' },
  character: {
    name: '', nicknames: '', portraitId: '', portraitSourceId: '', portraitCrop: '', gender: '', mark: '', born: '', died: '', origin: '', peopleIds: [],
    relations: [], titles: '', stateIds: [], placeIds: [], bio: '', notes: '',
  },
  dynasty: {
    name: '', altNames: '', founderId: '', start: '', end: '', memberIds: [], stateIds: [], parentId: '',
    branchFromId: '', successorId: '', endReason: '', history: '', notes: '',
  },
  religion: { name: '', altNames: '', founder: '', founderIds: [], origin: '', deities: '', beliefs: '', spread: '', notes: '' },
  people: { name: '', altNames: '', origin: '', desc: '', notes: '' },
  period: { name: '', altNames: '', start: '', end: '', startYear: '', endYear: '', stateIds: [], placeIds: [], desc: '', notes: '' },
  place: { name: '', altNames: '', type: '', parentId: '', stateIds: [], desc: '', notes: '' },
  conflict: {
    name: '', altNames: '', type: '', start: '', end: '', startYear: '', endYear: '', sideA: '', sideB: '', sideAIds: [], sideBIds: [],
    stateIds: [], characterIds: [], placeIds: [], causes: '', course: '', outcome: '', notes: '',
  },
  org: { name: '', altNames: '', type: '', founded: '', dissolved: '', leaderIds: [], memberIds: [], stateIds: [], placeIds: [], desc: '', notes: '' },
  category: { name: '', fields: [] },
  record: { name: '', altNames: '', categoryId: '', values: {}, refIds: [], notes: '' },
  // Родинний зв'язок. parent: a — батько/мати, b — дитина; partner і sibling — пара. twin = '1' — близнюки (лише sibling).
  kin: { type: 'parent', a: '', b: '', role: '', nature: '', legit: '', twin: '', start: '', end: '', ended: '', notes: '' },
  // Володіння: яка держава володіла місцем. ended = '1' — зв'язок уже в минулому (запис лишається в історії).
  holding: { placeId: '', stateId: '', start: '', end: '', ended: '', notes: '' },
  god: {
    name: '', altNames: '', titles: '', portraitId: '', portraitSourceId: '', portraitCrop: '', gender: '', form: '', domain: '', symbols: '',
    origin: '', bio: '', notes: '',
  },
  creature: {
    name: '', altNames: '', portraitId: '', portraitSourceId: '', portraitCrop: '', type: '', classification: '', origin: '', look: '', abilities: '',
    weaknesses: '', habitat: '', spread: '', mind: '', lifespan: '', history: '', notes: '',
  },
  artifact: {
    name: '', altNames: '', portraitId: '', portraitSourceId: '', portraitCrop: '', type: '', material: '', start: '', origin: '', creatorIds: [],
    originPlaceId: '', placeId: '', whereabouts: '', magic: '', abilities: '', dangers: '', history: '', notes: '',
  },
  // Термін. lang і pos — для слів вигаданих мов: словник зможе вирости в конструктор мови без зміни моделі.
  term: { name: '', altNames: '', type: '', definition: '', pronunciation: '', etymology: '', lang: '', pos: '', notes: '' },
  // Універсальний зв'язок між двома будь-якими записами. Один на пару, видимий з обох боків.
  rel: { a: '', b: '', label: '', notes: '' },
  // Шлях артефакту: у кого (ownerId або ownerText) і де він був.
  possession: { artifactId: '', ownerId: '', ownerText: '', placeId: '', start: '', end: '', how: '', order: 0, notes: '' },
  // Запис доповнення: одна будова для всіх, тож копії, обмін, журнал і кошик працюють із ним без змін.
  // data належить доповненню, v — версія її будови, origin — звідки запис імпортовано (modules/exchange.ts).
  mod: { moduleId: '', collection: '', v: 1, name: '', data: {}, origin: {} },
  // Ієрархія пантеону: форма, рівні й тло. Самі боги тут не живуть: місце (seat) лише посилається на божество,
  // тож прибрати місце чи цілу ієрархію — не означає прибрати бога.
  pantheon: { name: '', form: 'pyramid', levels: [], bg: 'form', bgImageId: '', dim: 35, opacity: 100, kinLines: '1', order: 0, notes: '' },
  seat: { pantheonId: '', levelId: '', order: 0, godId: '', side: '', title: '', symbol: '', sign: '', zoom: 100, px: 50, py: 50 },
  bond: { pantheonId: '', a: '', b: '', type: 'Підпорядкування', label: '' },
  // Відносини двох держав: один спільний запис на обидві, тож сторони не можуть «бачити» різне.
  // Для нерівних відносин (васалітет, протекторат) a — старша сторона, b — залежна.
  pact: { a: '', b: '', type: '', start: '', end: '', ended: '', reason: '', notes: '', conflictId: '' },
  // Крок політичної історії: що змінилося у відносинах і коли. Сталий ідентифікатор кроку — це й ідентифікатор політичної події.
  pactlog: { pactId: '', act: '', type: '', was: '', date: '', reason: '', eventId: '', order: 0 },
  // Власний вид відносин.
  pacttype: { name: '', tone: 'neutral', icon: 'relation', line: 'solid', directed: '' },
  // Де держава стоїть на політичній мапі.
  polnode: { stateId: '', x: 0, y: 0 },
  // Ставлення знаті. Кожна зміна — окремий запис; діє останній. subjectId — династія чи організація, порожньо — знать загалом;
  // about — до кого: порожньо — до правителя, state — до держави, policy — до політичної ситуації.
  mood: { stateId: '', subjectId: '', about: '', value: 0, date: '', reason: '', order: 0 },
  // Місце в династичній послідовності.
  reign: { dynastyId: '', characterId: '', stateId: '', role: '', title: '', start: '', end: '', order: 0, prevId: '', withId: '', notes: '' },
};

/**
 * Поля, де раніше назву іншого запису вписували текстом. Тепер джерело правди — посилання, а текст лишається
 * лише для того, чого серед записів немає. field — поле з посиланням; rel — універсальний зв'язок (запис rel).
 */
export interface TextLink { kind: Kind; text: string; field?: string; rel?: true; many: boolean; targets: Kind[] }
export const TEXT_LINKS: TextLink[] = [
  { kind: 'religion', text: 'deities', rel: true, many: true, targets: ['god'] },
  { kind: 'religion', text: 'founder', field: 'founderIds', many: true, targets: ['character', 'god'] },
  { kind: 'state', text: 'fFounders', field: 'fFounderIds', many: true, targets: ['character'] },
  { kind: 'state', text: 'fPeriod', field: 'fPeriodId', many: false, targets: ['period'] },
  { kind: 'event', text: 'period', field: 'periodId', many: false, targets: ['period'] },
  { kind: 'conflict', text: 'sideA', field: 'sideAIds', many: true, targets: ['state', 'org', 'dynasty', 'people', 'character'] },
  { kind: 'conflict', text: 'sideB', field: 'sideBIds', many: true, targets: ['state', 'org', 'dynasty', 'people', 'character'] },
];

export const LINK_TYPES = ['Розпад', 'Відокремлення', 'Незалежність', 'Об’єднання', 'Завоювання', 'Поглинання', 'Відновлення', 'Спадкоємність'];
export const PARENT_NATURE = ['Біологічне', 'Усиновлення', 'Прийомне', 'Спірне', 'Невстановлене'];
export const PARTNER_NATURE = ['Шлюб', 'Партнерство', 'Позашлюбний зв’язок', 'Заручини'];
export const PARTNER_ENDED = ['Розлучення', 'Смерть партнера', 'Анульовано', 'Розійшлися'];
export const REIGN_ROLES = ['Правитель', 'Законний спадкоємець', 'Співправитель', 'Узурпатор', 'Регент', 'Спірний претендент'];

export const KIND_LABEL: Record<Kind, string> = {
  project: 'Всесвіт', state: 'Держава', event: 'Подія', link: 'Зв’язок держав', character: 'Персонаж', dynasty: 'Династія',
  religion: 'Релігія', people: 'Народ', period: 'Період', place: 'Місце', conflict: 'Війна або конфлікт', org: 'Організація',
  category: 'Власна категорія', record: 'Запис', kin: 'Родинний зв’язок', reign: 'Правління', holding: 'Володіння місцем',
  god: 'Божество', creature: 'Сутність', artifact: 'Артефакт', term: 'Термін', rel: 'Зв’язок', possession: 'Власник артефакту', mod: 'Запис доповнення',
  pantheon: 'Ієрархія пантеону', seat: 'Місце в пантеоні', bond: 'Зв’язок у пантеоні', pact: 'Відносини держав', pactlog: 'Політична подія', pacttype: 'Вид відносин', polnode: 'Місце на політичній мапі', mood: 'Ставлення знаті',
};
const UNNAMED: Partial<Record<Kind, string>> = {
  state: 'Держава без назви', event: 'Подія без назви', character: 'Персонаж без імені', dynasty: 'Династія без назви',
  religion: 'Релігія без назви', people: 'Народ без назви', period: 'Період без назви', place: 'Місце без назви',
  conflict: 'Конфлікт без назви', org: 'Організація без назви', category: 'Категорія без назви', record: 'Запис без назви',
  god: 'Божество без імені', creature: 'Сутність без назви', artifact: 'Артефакт без назви', term: 'Термін без назви', pantheon: 'Ієрархія без назви',
};

export const nameOf = (e: Entity | null | undefined): string =>
  !e ? '—' : (((e.kind === 'event' ? e.title : e.name) as string) || '').trim() || UNNAMED[e.kind] || KIND_LABEL[e.kind];

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
export const okId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(v);
const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Приводить об'єкт із бази чи файлу до очікуваної форми, щоб пошкоджені дані не ламали програму. */
export function normalize(raw: any): Entity | null {
  if (!obj(raw) || !okId(raw.id) || !Object.prototype.hasOwnProperty.call(SCHEMA, raw.kind)) return null;
  const kind = raw.kind as Kind;
  const vv: VV = {};
  if (obj(raw.vv)) for (const [k, n] of Object.entries(raw.vv)) if (Number.isFinite(Number(n))) vv[k] = Number(n);
  const e: Entity = { id: raw.id, kind, u: Number(raw.u) || 1, c: Number(raw.c) || Number(raw.u) || 1, vv };
  if (raw.purged) return { ...e, purged: true };
  if (raw.del) e.del = Number(raw.del) || 1;
  for (const [k, def] of Object.entries(SCHEMA[kind])) {
    const v = raw[k];
    if (k === 'religions') {
      e[k] = Array.isArray(v) ? v.filter((r) => obj(r) && okId(r.id)).map((r: any) => ({ id: r.id, status: str(r.status), influence: str(r.influence) })) : [];
    } else if (k === 'relations') {
      e[k] = Array.isArray(v) ? v.filter(obj).map((r) => ({ type: str(r.type), target: okId(r.target) ? r.target : '' })) : [];
    } else if (k === 'eras') {
      e[k] = Array.isArray(v) ? v.filter((r) => obj(r) && okId(r.id)).map((r: any) => ({ id: r.id, name: str(r.name), offset: str(r.offset), back: !!r.back })) : [];
    } else if (k === 'levels') {
      e[k] = Array.isArray(v) ? v.filter((r) => obj(r) && okId(r.id)).map((r: any) => ({ id: r.id, name: str(r.name) })) : [];
    } else if (k === 'fields') {
      e[k] = Array.isArray(v) ? v.filter((r) => obj(r) && okId(r.id)).map((r: any) => ({ id: r.id, label: str(r.label), long: !!r.long })) : [];
    } else if (k === 'values') {
      e[k] = obj(v) ? Object.fromEntries(Object.entries(v).filter(([key]) => okId(key)).map(([key, x]) => [key, str(x)])) : {};
    } else if (kind === 'mod' && (k === 'data' || k === 'origin')) {
      e[k] = obj(v) ? v : {};
    } else if (k === 'hidden') {
      e[k] = Array.isArray(v) ? v.map(str) : [];
    } else if (Array.isArray(def)) {
      e[k] = Array.isArray(v) ? v.filter(okId) : [];
    } else if (typeof def === 'number') {
      e[k] = Number.isFinite(Number(v)) ? Number(v) : def;
    } else {
      e[k] = v === undefined ? def : str(v);
    }
  }
  return e;
}

/** Переносить вільні «родинні зв'язки» з Kingdom Chronicle у справжні родинні записи. */
export function migrateLegacy(items: Entity[]): Entity[] {
  const byId = new Map(items.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const out = [...items];
  let n = 0;
  const add = (type: 'parent' | 'partner', a: string, b: string, role: string, at: number) => {
    const key = type === 'partner' ? `p:${[a, b].sort().join()}` : `c:${a}>${b}`;
    if (a === b || seen.has(key)) return;
    seen.add(key);
    // Сталий ідентифікатор: повторний імпорт тієї самої копії не створить дублікатів.
    const id = `kinm_${type === 'partner' ? [a, b].sort().join('_') : `${a}_${b}`}`.slice(0, 80);
    const k = normalize({ id, kind: 'kin', type, a, b, role, nature: '', u: at, c: at + n++ });
    if (k && !byId.has(k.id)) out.push(k);
  };
  for (const e of items) {
      if (e.kind !== 'character' || e.purged) continue;
      const rest: { type: string; target: string }[] = [];
      for (const r of e.relations as { type: string; target: string }[]) {
        const t = r.type.trim().toLocaleLowerCase('uk');
        if (!byId.has(r.target)) { rest.push(r); continue; }
        if (t === 'батько' || t === 'мати') add('parent', r.target, e.id, t === 'батько' ? 'Батько' : 'Мати', e.u);
        else if (t === 'син' || t === 'донька') add('parent', e.id, r.target, '', e.u);
        else if (t === 'чоловік' || t === 'дружина') add('partner', e.id, r.target, '', e.u);
        else rest.push(r);
      }
      const i = out.findIndex((x) => x.id === e.id);
      out[i] = { ...e, relations: rest };
  }
  return out;
}
