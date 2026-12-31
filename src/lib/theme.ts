// Теми програми й власні параметри третьої теми. Без інтерфейсу: вигляд — у styles.css, звуки — у synthTech.ts.
import { getPref } from './prefs';

export type Theme = 'dark' | 'parchment' | 'amethyst';
export const THEMES: [Theme, string][] = [['dark', 'темна'], ['parchment', 'пергаментна'], ['amethyst', 'аметистова']];
export const isTheme = (v: unknown): v is Theme => THEMES.some(([t]) => t === v);
export const themeOf = (): Theme => { const t = getPref<string>('theme', 'dark'); return isTheme(t) ? t : 'dark'; };

/** Параметри аметистової теми та їхні типові значення. Діють, лише коли вона ввімкнена; в інших темах зберігаються й чекають. */
export const AMETHYST = {
  /** Фіолетове підсвічування, світлові контури, прозорість панелей, декоративна геометрія: 0…1. */
  'am-glow': 0.6, 'am-light': 0.6, 'am-glass': 0.4, 'am-deco': 0.6,
  /** Власні рухи теми: виразні, спокійні чи жодних. Загальний перемикач анімацій діє поверх них. */
  'am-motion': 'full' as 'full' | 'calm' | 'off',
  /** Гучність звуків саме цієї теми, поверх загальної. */
  'am-volume': 0.8,
  'am-keys': 'holo' as 'holo' | 'soft',
  /** Фон теми; areas — як в інших темах, окремо для кожного розділу. */
  'am-scene': 'core' as 'core' | 'orbit' | 'signal' | 'areas' | 'off',
};
export type AmethystPref = keyof typeof AMETHYST;
export const amethyst = <K extends AmethystPref>(k: K): (typeof AMETHYST)[K] => getPref(k, AMETHYST[k]);
const unit = (v: unknown, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d; };

export type AmethystLook = Record<'glow' | 'light' | 'glass' | 'deco', number> & { motion: string };
export const amethystLook = (): AmethystLook => ({
  glow: unit(amethyst('am-glow'), 0.6), light: unit(amethyst('am-light'), 0.6), glass: unit(amethyst('am-glass'), 0.4), deco: unit(amethyst('am-deco'), 0.6), motion: String(amethyst('am-motion')),
});
/** Набір звуків належить темі. */
export type Kit = 'classic' | 'tech';
export const kitOf = (t: Theme = themeOf()): Kit => (t === 'amethyst' ? 'tech' : 'classic');
