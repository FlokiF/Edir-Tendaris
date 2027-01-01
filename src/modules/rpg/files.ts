// Файли Zerra RPG: персонаж, закляття, предмет, рецепт, раса, кампанія. JSON у UTF-8 з версією будови.
// Імпорт спершу все перевіряє і лише потім щось створює; чужий чи зіпсований файл не змінює нічого.
import { CampaignShape, HeroShape, ItemShape, RaceShape, RecipeShape, SpellShape, newKey, type Campaign, type Hero, type Item, type OwnRace, type Recipe, type Spell } from './model';
import { problems, type Shape } from './shape';
import { RULES_VERSION } from './rules/tables';
import { RpgFileUpgrades } from './upgrade';

export const FORMAT = 'edir-zerra-rpg', FILE_VERSION = 1, MAX_FILE = 8 * 1024 * 1024;
export const FILE_KINDS = { hero: 'Персонаж', spell: 'Закляття', item: 'Предмет', recipe: 'Рецепт', race: 'Раса', campaign: 'Кампанія' } as const;
export type FileKind = keyof typeof FILE_KINDS;
export const FILE_SHAPES: Record<FileKind, Shape<any>> = { hero: HeroShape, spell: SpellShape, item: ItemShape, recipe: RecipeShape, race: RaceShape, campaign: CampaignShape };
export interface Picture { mime: string; data: string; name: string }
export interface Loaded { kind: FileKind; data: Hero | Spell | Item | Recipe | OwnRace | Campaign; /** Портрет персонажа їде разом із ним. */ portrait: Picture | null; /** Ігрові параметри власної раси. */ race: OwnRace | null; /** Персонажі кампанії. */ heroes: { id: string; data: Hero }[] }

export function write(kind: FileKind, data: unknown, extra: { portrait?: Picture | null; race?: OwnRace | null; heroes?: { id: string; data: Hero }[] } = {}): string {
  return JSON.stringify({ format: FORMAT, version: FILE_VERSION, rules: RULES_VERSION, kind, exportedAt: new Date().toISOString(), data, ...(extra.portrait ? { portrait: extra.portrait } : {}), ...(extra.race ? { race: extra.race } : {}), ...(extra.heroes?.length ? { heroes: extra.heroes } : {}) }, null, 1);
}
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
export function read(text: string, want?: FileKind): Loaded {
  if (text.length > MAX_FILE) throw new Error('Файл завеликий для Zerra RPG (понад 8 МБ).');
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Це не коректний JSON. Перевірте, що файл повний.'); }
  if (!isObj(raw) || raw.format !== FORMAT) throw new Error('Це не файл Zerra RPG.');
  if (!Number.isInteger(raw.version) || raw.version < 1) throw new Error('У файлі немає версії будови.');
  if (raw.version > FILE_VERSION) throw new Error(`Файл створено новішою версією модуля (будова ${raw.version}). Спершу оновіть програму.`);
  const kind = raw.kind as FileKind;
  if (!Object.prototype.hasOwnProperty.call(FILE_SHAPES, kind)) throw new Error('Невідомий вид запису у файлі.');
  if (want && want !== kind) throw new Error(`У файлі ${FILE_KINDS[kind].toLocaleLowerCase('uk')}, а очікується ${FILE_KINDS[want].toLocaleLowerCase('uk')}.`);
  const one = (k: FileKind, v: unknown) => {
    let data = v;
    for (let n = raw.version as number; n < FILE_VERSION; n++) data = RpgFileUpgrades[n]?.(k, data) ?? data;
    const bad = problems(FILE_SHAPES[k], data, FILE_KINDS[k]);
    if (bad.length) throw new Error(`Файл не відповідає будові: ${bad.slice(0, 4).join('; ')}${bad.length > 4 ? ` і ще ${bad.length - 4}` : ''}.`);
    return FILE_SHAPES[k].fit(data);
  };
  const p = raw.portrait, portrait = isObj(p) && /^image\/(png|jpeg|webp)$/.test(p.mime) && typeof p.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(p.data) ? { mime: p.mime, data: p.data, name: String(p.name || 'Портрет').slice(0, 100) } : null;
  const heroes = Array.isArray(raw.heroes) ? raw.heroes.slice(0, 200).filter((x) => isObj(x) && typeof x.id === 'string').map((x) => ({ id: x.id as string, data: one('hero', x.data) as Hero })) : [];
  return { kind, data: one(kind, raw.data), portrait, race: raw.race ? one('race', raw.race) : null, heroes };
}
/** Чужі посилання на записи бібліотеки лишаються назвами: в іншому всесвіті таких записів немає. */
export function fresh<T extends Hero | Spell | Item | Recipe>(data: T): T { return 'ab' in data ? { ...data, portraitId: '', portraitSourceId: '', portraitCrop: '' } : { ...data, id: newKey() }; }
export const fileName = (kind: FileKind, name: string) => `${FILE_KINDS[kind]} ${(name || 'без назви').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'без назви'}.json`;
/** JSON-схеми для docs/rpg/schema. Тест стежить, щоб вони відповідали коду. */
export function schemaOf(kind: FileKind) {
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', title: `Zerra RPG: ${FILE_KINDS[kind]}`, type: 'object', required: ['format', 'version', 'kind', 'data'], properties: { format: { const: FORMAT }, version: { type: 'integer', minimum: 1, maximum: FILE_VERSION }, rules: { type: 'string' }, kind: { const: kind }, exportedAt: { type: 'string' }, data: FILE_SHAPES[kind].schema(), ...(kind === 'hero' ? { portrait: { type: 'object', required: ['mime', 'data'], properties: { mime: { enum: ['image/png', 'image/jpeg', 'image/webp'] }, data: { type: 'string' }, name: { type: 'string' } } }, race: RaceShape.schema() } : {}), ...(kind === 'campaign' ? { heroes: { type: 'array', maxItems: 200, items: { type: 'object', required: ['id', 'data'], properties: { id: { type: 'string' }, data: HeroShape.schema() } } } } : {}) } };
}
