// Прапорці можливостей: єдине місце, де вмикається те, що підготовлено наперед. Значення задає збірка:
// ні параметри акаунта, ні файли, ні доповнення змінити їх не можуть. Вмикати — лише з дозволу власника програми.
export const FEATURES = Object.freeze({
  /** Каркас доповнень: реєстр, маніфести, посередник. Без установлених доповнень нічого не показує. */
  modules: true,
  /** Доповнення, яких немає у збірці програми (потрібне ізольоване середовище виконання). */
  externalModules: false,
  /** Каталог, з якого доповнення завантажуються. */
  moduleCatalog: false,
  /** Вхід через сервер. */
  onlineAccounts: false,
  /** Обмін записами й налаштуваннями через сервер. */
  onlineSync: false,
  /** Запрошення до всесвіту через мережу. */
  onlineInvites: false,
  /** Одночасна робота кількох людей. */
  coediting: false,
});
export type Feature = keyof typeof FEATURES;
export const enabled = (f: Feature): boolean => FEATURES[f];

export class FeatureOff extends Error {
  constructor(readonly feature: Feature) { super(`Можливість «${feature}» у цій версії вимкнено.`); this.name = 'FeatureOff'; }
}
/** Стоїть на вході кожної вимкненої дії: навіть помилковий виклик нічого не зробить. */
export function requireFeature(f: Feature) { if (!enabled(f)) throw new FeatureOff(f); }
