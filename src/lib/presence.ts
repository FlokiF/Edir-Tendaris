// Discord Rich Presence: що саме дозволено показати. Відбір відбувається тут, до передавання: те, чого людина
// не дозволила, не потрапляє ні в Rust, ні в Discord. Зв’язок із Discord — src-tauri/src/presence.rs.
import { backend, type DiscordActivity, type DiscordStatus } from './backend';
import { getPref, onPrefs } from './prefs';
import { SECTIONS, GROUPS } from './sections';

/** Публічний номер застосунку Discord (не секрет). Порожній — людина вводить свій у налаштуваннях. */
export const DISCORD_APP = '';
export type Level = 0 | 1 | 2 | 3 | 4;
export const LEVELS: [Level, string, string][] = [
  [0, 'вимкнено', 'Discord нічого не отримує.'],
  [1, 'лише програма', 'Видно тільки те, що ви в Едір - Тендаріс.'],
  [2, 'загальна активність', 'Рід занять без назв: «Працює з персонажами», «Переглядає сімейне дерево».'],
  [3, 'детальна активність', 'Ще й розділ, а з вашого дозволу нижче — назви всесвіту та запису.'],
  [4, 'максимальна деталізація', 'Ще й що саме редагується, режим роботи, а з дозволу — назва файлу нотатки.'],
];
export interface PresenceOptions { level: Level; universe: boolean; entity: boolean; file: boolean; action: boolean; time: boolean; image: boolean }
/** Назви й файли типово заборонені: високий рівень сам по собі їх не відкриває. */
export const DEFAULTS: PresenceOptions = { level: 0, universe: false, entity: false, file: false, action: true, time: true, image: true };
export const options = (): PresenceOptions => ({
  level: getPref<Level>('discord-level', DEFAULTS.level), universe: getPref('discord-universe', DEFAULTS.universe), entity: getPref('discord-entity', DEFAULTS.entity),
  file: getPref('discord-file', DEFAULTS.file), action: getPref('discord-action', DEFAULTS.action), time: getPref('discord-time', DEFAULTS.time), image: getPref('discord-image', DEFAULTS.image),
});

/** Усе, що програма знає про поточну роботу. Далі йде лише дозволене. */
export interface Doing { route: string; editing: boolean; universe: string; entity: string; field: string; file: string; readOnly: boolean; started: number }

const DOING: Record<string, [string, string]> = {
  states: ['Переглядає держави', 'Працює з державами'], dyns: ['Переглядає династії', 'Працює з династіями'], orgs: ['Переглядає організації', 'Працює з організаціями'], peoples: ['Переглядає народи', 'Працює з народами'],
  places: ['Переглядає географію', 'Працює з географією'], chars: ['Переглядає персонажів', 'Працює з персонажами'], tree: ['Переглядає сімейне дерево', 'Працює з родоводом'], dtree: ['Переглядає династичне дерево', 'Працює з родоводом'],
  gods: ['Переглядає пантеон', 'Працює з пантеоном'], creatures: ['Переглядає сутності', 'Працює з сутностями'], artifacts: ['Переглядає артефакти', 'Працює з артефактами'], rels: ['Переглядає релігії', 'Працює з релігіями'],
  history: ['Переглядає атлас часу', 'Працює з хронологією'], terms: ['Переглядає бібліотеку', 'Працює з термінологією'],
};
const BY_GROUP: Record<string, [string, string]> = { history: ['Переглядає хронологію', 'Працює з хронологією'], library: ['Переглядає бібліотеку', 'Редагує лор'] };
const IMAGES = 'https://raw.githubusercontent.com/FlokiF/Edir-Tendaris/main/docs/discord/';

export function activityFor(o: PresenceOptions, d: Doing): DiscordActivity | null {
  if (!o.level) return null;
  const out: DiscordActivity = {}, section = SECTIONS.find((s) => s.routes.includes(d.route.split('-')[0]));
  if (o.time) out.start = Math.floor(d.started / 1000);
  if (o.level < 2) return out;
  const phrase = (section && (DOING[section.id] || BY_GROUP[section.group])) || (d.route === 'menu' ? ['У головному меню', 'У головному меню'] : d.route === 'home' || d.route === 'search' ? ['Переглядає свій світ', 'Редагує лор'] : ['Налаштовує програму', 'Налаштовує програму']);
  const entity = o.level >= 3 && o.entity ? d.entity : '';
  if (o.action) out.details = phrase[d.editing && !d.readOnly ? 1 : 0] + (entity ? `: ${entity}` : '');
  else if (entity) out.details = entity;
  const more: string[] = [];
  if (o.level >= 3 && o.universe && d.universe) more.push(`Всесвіт: ${d.universe}`);
  if (o.level >= 3 && o.action && section) more.push(`Розділ: ${section.label}`);
  if (o.level >= 4 && o.action) { if (d.editing && d.field) more.push(`Поле: ${d.field}`); more.push(d.readOnly ? 'лише перегляд' : d.editing ? 'редагування' : 'перегляд'); }
  if (o.level >= 4 && o.file && d.file) more.push(d.file);
  if (more.length) out.state = more.join(' · ');
  if (o.image && section) { out.largeImage = `${IMAGES}${section.group}.png`; out.largeText = GROUPS.find((g) => g.id === section.group)!.label; }
  return out;
}

export const discordApp = () => getPref('discord-app', '').trim() || DISCORD_APP;
export const discord = { status: { state: 'off', message: '' } as DiscordStatus, sent: null as DiscordActivity | null };
const subs = new Set<() => void>();
let version = 0;
export const onDiscord = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export const discordVersion = () => version;

let current: () => Doing;
let last = '';
/** Надіслати, якщо показане змінилося. */
export function showPresence() {
  if (!current) return;
  const o = options(), app = discordApp(), a = app ? activityFor(o, current()) : null, key = JSON.stringify([a ? app : '', a]);
  if (key === last) return;
  last = key;
  discord.sent = a;
  void backend.discord.set(a ? app : '', a).then(look, (e) => { discord.status = { state: 'error', message: String(e) }; version++; subs.forEach((f) => f()); });
}
async function look() {
  const s = await backend.discord.status();
  if (JSON.stringify(s) !== JSON.stringify(discord.status) || last) { discord.status = s; version++; subs.forEach((f) => f()); }
}
export const lookAtDiscord = () => void look().catch(() => {});
export const EDITING_MS = 120_000;
/** now — що зараз відкрито; watch — підписка на зміни, після яких варто перевірити. */
export function startPresence(now: () => Doing, watch: ((f: () => void) => void)[]) {
  current = now;
  let soon: ReturnType<typeof setTimeout> | undefined;
  // Кілька швидких переходів — одне повідомлення.
  const later = () => { clearTimeout(soon); soon = setTimeout(showPresence, 700); };
  onPrefs(showPresence);
  watch.forEach((w) => w(later));
  setInterval(showPresence, 30_000);
  showPresence();
}
