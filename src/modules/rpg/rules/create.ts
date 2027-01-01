// Створення персонажа за розділом 9 і готові заготовки: початкові техніки, зілля, зброя.
import { HeroShape, ItemShape, KnownShape, RecipeShape, SpellShape, newKey, type Hero, type Item, type Known, type Owned, type OwnRace, type Part, type Recipe, type Spell } from '../model';
import { ABILITIES, ARMORS, BUY_COST, BUY_POINTS, CLASSES, JOBS, KITS, KIT_COMMON, POTIONS, RACES, SKILLS, TOOLS, WEAPONS, type Ability } from './tables';
import { derive } from './hero';
import { own } from './actions';

export const part = (fn: string, power: number, o: Partial<Part> = {}): Part => ({ fn, power, times: 1, choice: '', damage: 'heat', mode: '', ...o });
export const spell = (o: Partial<Spell>): Spell => SpellShape.fit({ ...SpellShape.def(), ...o, id: o.id || newKey() });
export const known = (s: Spell | Known, prepared = false): Known => KnownShape.fit({ ...s, from: 'from' in s ? s.from : s.id, id: newKey(), prepared });
/** «Початкові приклади технік», розділ 6.9. Елемент і форму можна змінювати. */
export const EXAMPLES: Spell[] = [
  { name: 'Вогняний спис', element: 'fire', form: 'Спис', parts: [part('destroy', 3)], range: 8 },
  { name: 'Зцілювальний дотик', element: 'light', form: 'Дотик', parts: [part('heal', 2)], range: 1 },
  { name: 'Крижаний щит', element: 'ice', form: 'Щит', parts: [part('ward', 2)], range: 0, duration: 'r1' },
  { name: 'Тіньові пута', element: 'dark', form: 'Пута', parts: [part('control', 3, { choice: 'still', mode: 'body' })], range: 3, duration: 'r1' },
  { name: 'Вибухова хвиля', element: 'fire', form: 'Хвиля', parts: [part('destroy', 2), part('move', 1)], range: 3, area: 'r1' },
  { name: 'Печатка мани', element: 'dark', form: 'Печатка', parts: [part('seal', 3, { mode: 'inner' })], range: 3, duration: 'r3' },
].map((s, i) => spell({ ...s, id: `example${i}`, draft: false }));

const item = (o: Partial<Item>): Item => ItemShape.fit({ ...ItemShape.def(), ...o, id: o.id || newKey() });
export const blankItem = (kind: Item['kind'] = 'misc'): Item => item({
  kind, name: '', ...(kind === 'weapon' ? { weapon: { type: 'longsword', dice: '1к8', damage: 'slash', size: 'medium', reach: 1, near: 0, far: 0, props: [] } } : {}), ...(kind === 'potion' ? { potion: { hp: '', mn: '', cures: '', stabilises: false } } : {}),
  ...(kind === 'artifact' || kind === 'vessel' ? { artifact: { base: '', materials: '', maker: '', mk: 0, mana: 0, manaMax: 0, element: '', source: '', activator: 'Ручна', trigger: '', rate: '', alone: false, works: [], limits: '' } } : {}),
});
export function weaponItem(key: string): Item { const w = WEAPONS[key]; return item({ kind: 'weapon', name: w.name, weapon: { type: key, dice: w.dice, damage: w.type, size: w.size, reach: w.reach, near: w.near, far: w.far, props: [...w.props] } }); }
export const armorItem = (key: string): Item => item({ kind: 'armor', name: `${ARMORS[key].name} броня`, about: ARMORS[key].about, armor: key });
export const shieldItem = (): Item => item({ kind: 'shield', name: 'Щит' });
export function potionItem(key: string): Item { const p = POTIONS[key]; return item({ kind: 'potion', name: p.name, about: p.effect, potion: { hp: p.hp, mn: p.mn, cures: p.cures, stabilises: p.stabilises } }); }
/** Каталог правил: звідси береться копія, тож змінити його неможливо. */
export const CATALOG: Item[] = [...Object.keys(WEAPONS).filter((k) => k !== 'fist').map(weaponItem), ...Object.keys(ARMORS).filter((k) => k !== 'none').map(armorItem), shieldItem(), ...Object.keys(POTIONS).map(potionItem)];
export const RECIPES: Recipe[] = Object.entries(POTIONS).map(([key, p]) => RecipeShape.fit({ id: `rule.${key}`, name: p.name, about: p.effect, tool: 'alchemy', dc: p.dc, hours: p.hours, parts: p.parts.map(([name, qty]) => ({ name, qty })), result: potionItem(key), spoil: true }));
export function kitItems(key: string): Owned[] {
  const out: Owned[] = [];
  for (const [kind, what, qty] of KITS[key]?.items || []) {
    const it = kind === 'weapon' ? weaponItem(what) : kind === 'armor' ? armorItem(what) : kind === 'shield' ? shieldItem() : kind === 'potion' ? potionItem(what) : item({ kind: kind as Item['kind'], name: what });
    const ready = ['weapon', 'armor', 'shield', 'focus'].includes(kind);
    // Один предмет напоготові, решта стосу — у рюкзаку.
    if (ready) out.push({ ...own(it, 1), equipped: true });
    if (!ready || qty > 1) out.push(own(it, ready ? qty - 1 : qty));
  }
  return [...out, ...KIT_COMMON.map((name) => own(item({ kind: 'misc', name }), 1))];
}

export const blankHero = (): Hero => HeroShape.def();
export const spentPoints = (buy: Record<Ability, number>) => ABILITIES.reduce((n, a) => n + (BUY_COST[buy[a]] ?? Infinity), 0);
/** Чернетка кроків створення. Лист із неї складає build, тож усі перевірки в одному місці. */
export interface Draft { hero: Hero; skills: string[]; weapons: string[]; tools: string[]; spells: Spell[]; kit: string }
export const newDraft = (): Draft => ({ hero: { ...blankHero(), klass: '', race: 'human' }, skills: [], weapons: [], tools: [], spells: [], kit: '' });
/** Що заважає перейти далі на кожному кроці. */
export function draftProblems(x: Draft): string[][] {
  const h = x.hero, s = h.start, steps: string[][] = [[], [], [], [], [], []];
  if (!h.name.trim()) steps[0].push('Вкажіть ім’я.');
  if (h.race === 'own' && !h.raceId) steps[0].push('Оберіть расу.');
  if (!h.klass) steps[0].push('Оберіть природжений клас.');
  if (!h.origin && !(h.originOwn.name.trim() && h.originOwn.skill)) steps[1].push('Оберіть походження або опишіть власне за згодою майстра.');
  const spent = spentPoints(s.buy);
  if (spent !== BUY_POINTS) steps[2].push(spent > BUY_POINTS ? `Забагато очок: ${spent} із ${BUY_POINTS}.` : `Розподіліть усі очки: ${spent} із ${BUY_POINTS}.`);
  if (!s.two || !s.one || s.two === s.one) steps[2].push('Додайте +2 і +1 до двох різних характеристик.');
  if (x.skills.length !== 4) steps[3].push(`Навичок обрано ${x.skills.length} із 4.`);
  if (new Set(x.weapons).size !== 2) steps[3].push(`Видів зброї обрано ${new Set(x.weapons).size} із 2.`);
  if (new Set(x.tools).size !== 2) steps[3].push(`Видів інструментів обрано ${new Set(x.tools).size} із 2.`);
  if (x.spells.length !== 3) steps[4].push(`Технік обрано ${x.spells.length} із 3.`);
  if (!x.kit) steps[5].push('Оберіть початковий набір.');
  return steps;
}
export function raceOf(h: Pick<Hero, 'race'>, race?: OwnRace | null) { return h.race === 'own' && race ? { name: race.name, element: race.element, walk: race.walk, fly: race.fly } : RACES[h.race] || RACES.human; }
const trained = (keys: string[], rank = 2) => Object.fromEntries(keys.map((k) => [k, { rank, marks: 0, day: -1 }]));
export function build(x: Draft, race?: OwnRace | null): Hero {
  const h = structuredClone(x.hero), r = raceOf(h, race), s = h.start;
  for (const a of ABILITIES) h.ab[a] = s.buy[a] + (s.two === a ? 2 : 0) + (s.one === a ? 1 : 0);
  if (h.race !== 'own') { h.raceId = ''; h.raceName = r.name; } else if (race) h.raceName = race.name;
  if (h.race !== 'demon') h.caste = ''; else if (!h.caste) h.caste = 'common';
  h.walk = r.walk; h.fly = r.fly; h.skills = trained(x.skills); h.weapons = trained(x.weapons); h.tools = trained(x.tools); h.channels = trained(CLASSES[h.klass]?.channels || []);
  h.spells = x.spells.map((sp) => known({ ...sp, element: sp.element }, true)); h.items = kitItems(x.kit);
  h.pools = [{ element: r.element, now: 0, rest: 0 }];
  const d = derive(h); h.hp = d.hpMax; h.soul = 100; h.pools[0].now = d.mana.max;
  h.spells = h.spells.map((sp, i) => ({ ...sp, prepared: i < d.slots }));
  h.growth = [{ at: Date.now(), time: 0, text: 'Персонажа створено' }];
  return HeroShape.fit(h);
}
/** Істота майстра: характеристики, елементи й здібності визначає майстер; ВОЛ немає. */
export function buildCreature(name: string): Hero { const h = blankHero(); return HeroShape.fit({ ...h, name, creature: true, wil: null, race: 'own', raceName: 'Істота', pools: [{ element: 'fire', now: 30, rest: 0 }], hp: 20, skills: {}, growth: [] }); }
export function duplicate(h: Hero): Hero { return HeroShape.fit({ ...structuredClone(h), name: `${h.name} (копія)`, demo: false, links: h.links.filter((l) => l.kind !== 'character') }); }
export const describeJob = (key: string) => { const j = JOBS[key]; return j.plus ? `+2 ${SKILLS[j.plus].name}, −2 ${SKILLS[j.minus].name}` : 'без бонусів і штрафів'; };
export const toolName = (k: string) => TOOLS[k]?.name || k;
