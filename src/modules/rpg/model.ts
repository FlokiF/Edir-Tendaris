// Будова ігрових даних. Записи бібліотеки всесвіту сюди не копіюються: лише посилання (сталий id, вид і назва на випадок,
// якщо запис зник або файл відкрили в іншому всесвіті). Ігрове — тут, лор — у бібліотеці; одне не перезаписує інше.
import { dict, flag, many, maybe, num, oneOf, rec, text, type Of } from './shape';
import { ABILITIES, ACTIVATORS, AREAS, ARMORS, CASTES, CHANNELS, CLASSES, DAMAGE, DEFENCES, DURATIONS, ELEMENTS, EMOTIONS, FUNCTIONS, GUARDS, JOBS, MAX_POWER, ORIGINS, PACTS, RACES, SKILLS, START_WILL, TOOLS, WEAPON_PROPS, type Ability } from './rules/tables';

const keys = (o: object) => Object.keys(o);
const id = text(60), day = num(-1, 1e7, -1);
const BIG = 1e9;
export const LINK_KINDS = ['character', 'people', 'state', 'place', 'religion', 'god', 'org', 'dynasty', 'event', 'period', 'artifact', 'creature', 'conflict'] as const;
export const LinkShape = rec({ kind: oneOf(LINK_KINDS, 'character'), id, name: text(300) }, ['kind', 'id']);
export type Link = Of<typeof LinkShape>;

/* ---------- Закляття ---------- */
export const PartShape = rec({ fn: oneOf(keys(FUNCTIONS), 'destroy'), power: num(1, MAX_POWER, 1), /** Скільки разів спрацьовує (кожен раз оплачено). */ times: num(1, 20, 1), /** Обраний ефект контролю, предмет пошуку тощо. */ choice: text(200), damage: oneOf(keys(DAMAGE), 'heat'), /** Контроль: фізичне утримання чи прямий вплив; запечатування: зовнішнє чи внутрішнє. */ mode: oneOf(['', 'mind', 'body', 'outer', 'inner'], '') }, ['fn', 'power']);
const spellFields = {
  id, name: text(120), element: oneOf(keys(ELEMENTS), 'fire'), form: text(120), about: text(20000), parts: many(PartShape, 12),
  range: num(0, 60, 1), area: oneOf(keys(AREAS), 'one'), duration: oneOf(keys(DURATIONS), 'instant'), defence: oneOf(['', ...keys(DEFENCES)], ''), channel: oneOf(['', ...keys(CHANNELS)], ''), trigger: text(300),
};
export const SpellShape = rec({ ...spellFields, draft: flag(true), demo: flag() }, ['name', 'element', 'parts']);
export type Spell = Of<typeof SpellShape>;
export type Part = Of<typeof PartShape>;
/** Вивчене закляття належить персонажеві: зміна картки в бібліотеці його не змінює. */
export const KnownShape = rec({ ...spellFields, from: id, prepared: flag() }, ['name', 'element', 'parts']);
export type Known = Of<typeof KnownShape>;
const StudyShape = rec({ id, spell: KnownShape, dc: num(1, 60, 10), hours: num(0, 1000, 2, false), tries: num(0, 1000, 0) });
export type Study = Of<typeof StudyShape>;

/* ---------- Предмети ---------- */
export const ITEM_KINDS = { weapon: 'Зброя', armor: 'Броня', shield: 'Щит', potion: 'Зілля', focus: 'Підсилювач', magic: 'Магічний предмет', artifact: 'Артефакт', ammo: 'Боєприпаси', tool: 'Інструменти', material: 'Матеріал', vessel: 'Вмістилище мани', misc: 'Інше' } as const;
export type ItemKind = keyof typeof ITEM_KINDS;
/** На що може впливати власний бонус предмета чи рішення майстра. */
export const TARGETS: Record<string, string> = {
  ac: 'КБ', init: 'Ініціатива', walk: 'Швидкість, кл.', fly: 'Політ, кл.', hpMax: 'Максимум ЗД', mnMax: 'Максимум МН', mk: 'МК усіх каналів', attack: 'Влучання зброєю', damage: 'Шкода зброєю', slots: 'Комірки заклять', conc: 'Концентрації',
  ...Object.fromEntries(Object.entries(SKILLS).map(([k, s]) => [`skill.${k}`, `Навичка: ${s.name}`])),
};
const BonusShape = rec({ target: oneOf(keys(TARGETS), 'ac'), value: num(-100, 100, 1) }, ['target', 'value']);
const WeaponShape = rec({ type: text(60), dice: text(30, '1к6'), damage: oneOf(keys(DAMAGE), 'slash'), size: oneOf(['small', 'medium', 'large'] as const, 'medium'), reach: num(1, 60, 1), near: num(0, 1000, 0), far: num(0, 1000, 0), props: many(oneOf(keys(WEAPON_PROPS), 'finesse'), 10) });
const PotionShape = rec({ hp: text(30), mn: text(30), cures: text(200), stabilises: flag() });
const ArtifactShape = rec({
  base: text(300), materials: text(2000), maker: text(200), mk: num(-10, 60, 0), /** Накопичувач. */ mana: num(0, BIG, 0), manaMax: num(0, BIG, 0), element: oneOf(['', ...keys(ELEMENTS)], ''), source: text(300), activator: oneOf(ACTIVATORS, 'Ручна'), trigger: text(500), rate: text(300),
  /** Автономний механізм підтримує один ефект сам, якщо так вирішив майстер. */ alone: flag(), works: many(KnownShape, 20), limits: text(5000),
});
const itemFields = {
  id, kind: oneOf(keys(ITEM_KINDS) as ItemKind[], 'misc'), name: text(120), about: text(20000), qty: num(0, BIG, 1), weight: num(0, BIG, 0, false), price: num(0, BIG, 0, false), rarity: text(60),
  bonuses: many(BonusShape, 20), /** Власні властивості словами й числами. */ props: many(rec({ name: text(80), value: text(200) }), 40), weapon: maybe(WeaponShape), armor: oneOf(keys(ARMORS), 'light'), /** Власне КБ броні, якщо відрізняється від таблиці. */ acBase: maybe(num(0, 60, 10)), /** Власний бонус щита. */ shieldBonus: maybe(num(0, 20, 2)),
  potion: maybe(PotionShape), artifact: maybe(ArtifactShape), link: maybe(LinkShape),
};
export const ItemShape = rec({ ...itemFields, demo: flag() }, ['name', 'kind']);
export type Item = Of<typeof ItemShape>;
export const OwnedShape = rec({ ...itemFields, from: id, equipped: flag(), /** Зброю тримають двома руками. */ both: flag() }, ['name', 'kind']);
export type Owned = Of<typeof OwnedShape>;
export type Artifact = NonNullable<Item['artifact']>;
export const RecipeShape = rec({ id, name: text(120), about: text(20000), tool: oneOf(keys(TOOLS), 'alchemy'), dc: num(1, 60, 15), hours: num(0, 100000, 1, false), parts: many(rec({ name: text(120), qty: num(1, BIG, 1) }), 40), result: ItemShape, /** Провал витрачає матеріали. */ spoil: flag(true), failure: text(2000), demo: flag() }, ['name', 'tool', 'dc', 'result']);
export type Recipe = Of<typeof RecipeShape>;

/* ---------- Персонаж ---------- */
const TrainShape = rec({ rank: num(0, 6, 0), marks: num(0, 1000, 0), /** Ігрова доба останньої відмітки. */ day });
export type Train = Of<typeof TrainShape>;
export const EffectShape = rec({
  id, name: text(120), /** mine — я підтримую; onMe — діє на мене. */ mine: flag(true), onMe: flag(), target: text(200), conc: flag(), channel: text(20), mk: num(-20, 100, 0), dc: num(0, 100, 0), defence: text(20), rounds: maybe(num(0, 1e6, 0)), until: text(200),
  barrier: num(0, BIG, 0), /** Скільки мани заблоковано в моєму запасі. */ sealed: num(0, BIG, 0), pool: num(0, 3, 0), /** Вмістилище зовнішньої печаті. */ item: id, creature: maybe(rec({ hp: num(0, BIG, 0), hpMax: num(0, BIG, 0), ac: num(0, 100, 10), attack: num(0, 100, 0), damage: text(30) })), note: text(2000),
});
export type Effect = Of<typeof EffectShape>;
const PoolShape = rec({ element: oneOf(keys(ELEMENTS), 'fire'), now: num(0, BIG, 0), rest: num(0, 1, 0, false) });
export type Pool = Of<typeof PoolShape>;
const abilities = (def: number) => rec(Object.fromEntries(ABILITIES.map((a) => [a, num(0, 1e6, def)])) as Record<Ability, ReturnType<typeof num>>);
export const HeroShape = rec({
  name: text(200), player: text(200), archived: flag(), demo: flag(),
  age: text(60), sex: text(60), height: text(60), weight: text(60), looks: text(20000), nature: text(20000), motives: text(20000), ties: text(20000), notes: text(50000),
  portraitId: text(80), portraitSourceId: text(80), portraitCrop: text(2000),
  /** Істота майстра: без ВОЛ, без походження й обмеження двома елементами. */ creature: flag(),
  race: oneOf([...keys(RACES), 'own'], 'human'), /** Раса всесвіту з ігровими параметрами (збірка races). */ raceId: id, raceName: text(200), caste: oneOf(['', ...keys(CASTES)], ''),
  klass: oneOf(['', ...keys(CLASSES)], ''), origin: oneOf(['', ...keys(ORIGINS)], ''), originOwn: rec({ name: text(200), skill: text(40), when: text(300) }), job: oneOf(keys(JOBS), 'none'),
  links: many(LinkShape, 60),
  ab: abilities(10), wil: maybe(num(0, 1e6, START_WILL), START_WILL), start: rec({ buy: abilities(8), two: text(10), one: text(10) }),
  xp: rec({ total: num(0, BIG, 0), free: num(0, BIG, 0), bank: abilities(0), turn: num(0, 5, 0) }),
  hp: num(0, BIG, 20), hpRest: num(0, 1, 0, false), soul: num(0, 100, 100, false), pools: many(PoolShape, 4), stable: flag(), /** Знепритомнів від нестачі мани: прокинеться від 1/10 запасу. */ drained: flag(), /** Ігрова година смерті. */ diedAt: maybe(num(0, BIG, 0, false)),
  emotion: oneOf(keys(EMOTIONS), 'calm'), km: num(0, 10, 1, false), /** Прожитий ігровий час у годинах. */ time: num(0, BIG, 0, false),
  walk: num(0, 1000, 5), fly: num(0, 1000, 0),
  skills: dict(TrainShape, keys(SKILLS)), channels: dict(TrainShape, keys(CHANNELS)), weapons: dict(TrainShape), tools: dict(TrainShape),
  spells: many(KnownShape, 300), studies: many(StudyShape, 50), effects: many(EffectShape, 100), charges: many(rec({ id, name: text(120), spell: KnownShape, holder: text(200), rounds: maybe(num(0, 1e6, 0)) }), 100),
  items: many(OwnedShape, 1000), money: num(-BIG, BIG, 0, false),
  pacts: many(rec({ key: oneOf(keys(PACTS), 'dreams'), who: text(200), wish: text(1000), terms: text(1000), usedAt: num(-1, BIG, -1, false), paused: flag() }), 20),
  /** Опанування спеціальних технік (розділ 6.5). */ arts: many(oneOf(['soul', 'revive'] as const, 'soul'), 2),
  guards: dict(oneOf(keys(GUARDS), 'resist'), keys(DAMAGE)), tweaks: many(rec({ id, target: oneOf(keys(TARGETS), 'ac'), value: num(-1000, 1000, 1), note: text(300) }), 60),
  turn: rec({ round: num(0, 1e6, 0), main: flag(), bonus: flag(), reaction: flag(), special: flag() }),
  growth: many(rec({ at: num(0, 1e14, 0), time: num(0, BIG, 0, false), text: text(500) }), 1000),
}, ['name', 'ab']);
export type Hero = Of<typeof HeroShape>;
/** Ігрові параметри раси всесвіту. Сам народ лишається записом бібліотеки. */
export const RaceShape = rec({ name: text(200), people: maybe(LinkShape), /** Расові походження правил, які пасують. */ like: oneOf(['', ...keys(RACES)], ''), element: oneOf(keys(ELEMENTS), 'fire'), walk: num(0, 1000, 5), fly: num(0, 1000, 0), about: text(20000) }, ['name', 'element']);
export type OwnRace = Of<typeof RaceShape>;

/* ---------- Кампанії та журнал ---------- */
export const SessionShape = rec({ id, title: text(200), date: text(60), game: text(120), about: text(50000), events: many(rec({ id, title: text(300), game: text(120), about: text(5000), places: many(LinkShape, 20), heroes: many(id, 50), /** Подія в хронології всесвіту, якщо людина її додала. */ event: maybe(LinkShape) }), 200) });
export type Session = Of<typeof SessionShape>;
export const CampaignShape = rec({
  name: text(200), about: text(50000), status: oneOf(['plan', 'on', 'done'] as const, 'on'), now: text(120), master: text(200), notes: text(100000), heroes: many(id, 200), groups: many(rec({ id, name: text(120), heroes: many(id, 100), note: text(2000) }), 50), links: many(LinkShape, 200), sessions: many(SessionShape, 1000), demo: flag(),
}, ['name']);
export type Campaign = Of<typeof CampaignShape>;
export const LOG_KINDS = { note: 'Запис', resource: 'Ресурси', spell: 'Закляття', dice: 'Кидок', xp: 'Досвід', growth: 'Розвиток', item: 'Предмети', conc: 'Концентрація', soul: 'Життєва енергія', rest: 'Час і відпочинок', fight: 'Бій', craft: 'Крафт', edit: 'Правка вручну' } as const;
export type LogKind = keyof typeof LOG_KINDS;
export const EntryShape = rec({ id, at: num(0, 1e14, 0), kind: oneOf(keys(LOG_KINDS) as LogKind[], 'note'), text: text(4000), game: text(120), time: maybe(num(0, BIG, 0, false)), event: maybe(LinkShape) });
export type Entry = Of<typeof EntryShape>;
/** Сторінка журналу. Кожен запуск програми пише у власну сторінку, тож двоє людей не перезаписують записи одне одного. */
export const PageShape = rec({ hero: id, campaign: id, entries: many(EntryShape, 400) });
export type LogPage = Of<typeof PageShape>;

export const SHAPES = { heroes: HeroShape, spells: SpellShape, items: ItemShape, recipes: RecipeShape, races: RaceShape, campaigns: CampaignShape, journal: PageShape };
export type Collection = keyof typeof SHAPES;
export type DataOf<C extends Collection> = Of<(typeof SHAPES)[C]>;
export const newKey = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const linkOf = (h: { links: Link[] }, kind: Link['kind']) => h.links.filter((l) => l.kind === kind);
