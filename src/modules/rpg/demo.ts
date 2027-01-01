// Демонстраційні записи: додаються лише на пряме прохання, кожен позначений demo і прибирається однією кнопкою.
import { CampaignShape, RecipeShape, SessionShape, newKey, type Campaign, type Hero, type Item, type Recipe, type Spell } from './model';
import { addItem, equip } from './rules/actions';
import { EXAMPLES, blankItem, build, known, newDraft, part, spell } from './rules/create';

/** Вейр — приклад із правил, розділ 9. */
export function demoHero(): Hero {
  const x = newDraft();
  Object.assign(x.hero, { name: 'Вейр (приклад)', race: 'demon', klass: 'assassin', origin: 'demonCity', job: 'scout', age: '23', looks: 'Сіро-фіолетова шкіра, два роги.', notes: 'Приклад із правил Zerra RPG для демонстрації розрахунків, не окремий канонічний персонаж.' });
  x.hero.start = { buy: { str: 10, dex: 15, con: 14, int: 13, wis: 12, cha: 8 }, two: 'dex', one: 'con' };
  Object.assign(x, { skills: ['stealth', 'acrobatics', 'investigation', 'perception'], weapons: ['dagger', 'shortsword'], tools: ['leather', 'engineer'], kit: 'assassin', spells: demoSpells().slice(0, 3) });
  let h = build(x);
  h = addItem(h, demoItems()[1]).hero; h = equip(h, h.items.at(-1)!.id, true).hero;
  return { ...h, demo: true };
}
export const demoSpells = (): Spell[] => [
  { ...EXAMPLES[3], id: newKey(), name: 'Тіньові пута (приклад)' },
  spell({ name: 'Тіньовий кинджал (приклад)', element: 'dark', form: 'Кинджал', parts: [part('destroy', 2, { damage: 'decay' })], range: 3, channel: 'sharp', about: 'Лезо з темряви.' }),
  spell({ name: 'Покров сутінків (приклад)', element: 'dark', form: 'Плащ', parts: [part('support', 2)], range: 0, duration: 'r3', about: '+2 до однієї перевірки, поки діє.' }),
  spell({ name: 'Крижаний вовк (приклад)', element: 'ice', form: 'Вовк', parts: [part('summon', 2)], range: 3, duration: 'r10', about: 'Приклад прикликання з правил: 13 МН.' }),
].map((s) => ({ ...s, draft: false, demo: true }));
export function demoItems(): Item[] {
  const sword = blankItem('weapon'), cloak = blankItem('magic'), ring = blankItem('artifact'), tower = blankItem('artifact');
  Object.assign(sword, { name: 'Вугільний клинок (приклад)', about: 'Власний предмет на основі короткого меча.', weapon: { type: 'shortsword', dice: '1к6', damage: 'heat', size: 'medium', reach: 1, near: 0, far: 0, props: ['finesse'] } });
  Object.assign(cloak, { name: 'Плащ розвідника (приклад)', bonuses: [{ target: 'skill.stealth', value: 1 }], about: 'Бонус дав майстер: у правилах таких чисел немає.' });
  Object.assign(ring, { name: 'Кільце бар’єра (приклад)', about: 'Простий приклад із правил: бар’єр П2 на раунд за 4 МН.', artifact: { ...ring.artifact!, base: 'Кільце', manaMax: 12, mana: 12, element: 'dark', trigger: 'дотик до каменя', works: [known(spell({ name: 'Бар’єр', element: 'dark', parts: [part('ward', 2)], range: 0, duration: 'r1' }))] } });
  Object.assign(tower, { name: 'Охоронна башта (приклад)', about: 'Складний артефакт із правил: повний цикл 18 МН, без цілі лише 12.', artifact: { ...tower.artifact!, base: 'Башта', manaMax: 90, mana: 90, element: 'fire', activator: 'Умовна', trigger: 'виявлено допустиму ціль', rate: 'раз на раунд', alone: true, mk: 4, works: [known(spell({ name: 'Виявлення', element: 'fire', parts: [part('detect', 3, { choice: 'розташування істот' })], range: 0, area: 'r1' })), known(spell({ name: 'Постріл', element: 'fire', parts: [part('destroy', 3)], range: 1 }))] } });
  return [sword, cloak, ring, tower].map((i) => ({ ...i, demo: true }));
}
export const demoRecipe = (): Recipe => RecipeShape.fit({ ...RecipeShape.def(), id: newKey(), name: 'Вугільний клинок (приклад)', tool: 'smith', dc: 15, hours: 8, parts: [{ name: 'Сталевий злиток', qty: 2 }, { name: 'Жаркий вуглець', qty: 1 }], result: demoItems()[0], failure: 'Заготовка тріснула.', demo: true });
export function demoCampaign(heroes: string[]): Campaign {
  return CampaignShape.fit({ ...CampaignShape.def(), name: 'Попіл над перевалом (приклад)', about: 'Приклад кампанії: як виглядають група, сесія та події.', now: 'перший день подорожі', heroes, groups: [{ id: newKey(), name: 'Розвідники', heroes, note: 'перевал' }], demo: true,
    sessions: [SessionShape.fit({ id: newKey(), title: 'Сесія 1 (приклад)', game: 'перший день подорожі', about: 'Загін дістався перевалу.', events: [{ id: newKey(), title: 'Зустріч на перевалі', game: 'вечір', about: 'До хронології всесвіту ця подія потрапить, лише якщо ви самі її додасте.', places: [], heroes, event: null }] })] });
}
