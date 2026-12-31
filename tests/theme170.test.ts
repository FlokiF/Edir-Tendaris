// @vitest-environment jsdom
// 1.7.0: третя тема, її звуки, книги доповнень.
import { beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SOUNDS, render, type SoundName } from '../src/lib/synth';
import { TECH, renderTech } from '../src/lib/synthTech';
import { AMETHYST, amethystLook, isTheme, kitOf, THEMES } from '../src/lib/theme';
import { applyLook } from '../src/lib/look';
import { loadPrefs, setPref } from '../src/lib/prefs';
import { labelOf, sceneFor } from '../src/lib/sounds';
import { SCENE_LABEL, TECH_SCENES } from '../src/lib/ambient';
import { known, scopeOf } from '../src/lib/settingScope';
import { books, opens } from '../src/lib/modules/catalog';
import { activate, install, register, resetRegistry } from '../src/lib/modules/registry';
import { journal } from './support/sampleModules';

const RATE = 24000, names = Object.keys(SOUNDS) as SoundName[];
const peak = (d: Float32Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** Косинусна схожість двох звуків: 1 — той самий сигнал, хоч би й іншої гучності. */
const alike = (a: Float32Array, b: Float32Array) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; } return Math.abs(ab) / Math.sqrt(aa * bb || 1); };
beforeEach(() => { resetRegistry('1.7.0'); loadPrefs([], 'u'); });

describe('звуки аметистової теми', () => {
  it('кожна дія має власний звук, і це не той самий сигнал з іншою гучністю', () => {
    for (const n of names) {
      const a = render(n, RATE), b = renderTech(n, RATE);
      expect(peak(b), n).toBeGreaterThan(0.03); expect(peak(b), n).toBeLessThanOrEqual(0.32);
      expect(b.every(Number.isFinite), n).toBe(true);
      expect(alike(a, b), n).toBeLessThan(0.7);
      expect(Math.abs(b.at(-1)!), n).toBeLessThan(0.001);
    }
  }, 30000);
  it('дотики набору різні, короткі; два види клавіш відрізняються', () => {
    const keys = names.filter((n) => /^quill\d/.test(n));
    for (const n of keys) { expect(TECH[n].length).toBeLessThan(0.15); expect(alike(renderTech(n, RATE, 'holo'), renderTech(n, RATE, 'soft'))).toBeLessThan(0.7); }
    expect(alike(renderTech('quill1', RATE), renderTech('quill6', RATE))).toBeLessThan(0.85);
  });
  it('набір, підписи й фон беруться з теми; інші теми не змінилися', () => {
    expect(kitOf('dark')).toBe('classic'); expect(kitOf('parchment')).toBe('classic'); expect(kitOf('amethyst')).toBe('tech');
    expect(labelOf('quill1')).toBe('Риска вниз'); expect(sceneFor('menu')).toBe('forest');
    setPref('theme', 'amethyst');
    expect(labelOf('quill1')).toBe('Дотик 1'); expect(sceneFor('menu')).toBe('core'); expect(sceneFor('history')).toBe('core');
    setPref('am-scene', 'areas'); expect(sceneFor('history')).toBe('pages');
    setPref('am-scene', 'off'); expect(sceneFor('menu')).toBe('off');
    expect(Object.keys(TECH_SCENES).some((k) => k in SCENE_LABEL)).toBe(false);
  });
});

describe('параметри теми', () => {
  it('діють лише в ній, обмежені й переживають зміну теми', () => {
    const root = document.documentElement, v = (k: string) => root.style.getPropertyValue(k);
    setPref('am-glow', 0.2); setPref('am-glass', 7); setPref('theme', 'amethyst'); applyLook();
    expect(root.dataset.theme).toBe('amethyst'); expect(v('--am-glow')).toBe('0.2'); expect(Number(v('--am-solid'))).toBeGreaterThanOrEqual(0.58); expect(root.dataset.amMotion).toBe('full');
    setPref('theme', 'parchment'); applyLook();
    expect(root.dataset.theme).toBe('parchment'); expect(v('--am-glow')).toBe(''); expect(root.dataset.amMotion).toBeUndefined();
    setPref('theme', 'amethyst'); applyLook(); expect(v('--am-glow')).toBe('0.2');
    setPref('theme', 'щось інше'); applyLook(); expect(root.dataset.theme).toBe('dark');
    expect(amethystLook().glass).toBe(1);
  });
  it('переноситься разом з акаунтом', () => {
    for (const k of Object.keys(AMETHYST)) { expect(known(k), k).toBe(true); expect(scopeOf(`pref:${k}`)).toBe('account'); }
    expect(THEMES.map(([t]) => t)).toEqual(['dark', 'parchment', 'amethyst']); expect(isTheme('violet')).toBe(false);
  });
});

describe('книги доповнень', () => {
  it('поки доповнень немає — лише заплановані й невідомі, і жодна нікуди не веде', () => {
    const all = books();
    expect(all.length).toBeGreaterThanOrEqual(4);
    expect(all.every((b) => ['future', 'unknown'].includes(b.status) && !opens(b) && !b.version)).toBe(true);
    expect(new Set(all.map((b) => b.id)).size).toBe(all.length);
  });
  it('справжнє доповнення саме стає книгою, проходить усі стани й заступає заплановане', async () => {
    const view = { main: () => null };
    register({ manifest: journal({ app: '^1.4.0' }), views: view });
    const book = () => books().find((b) => b.id === 'probe.journal')!;
    expect(book()).toMatchObject({ status: 'available', version: '1.2.0', name: 'Пробний журнал' });
    await install('probe.journal', ['library:read', 'links:write']); expect(book().status).toBe('installed');
    await activate('probe.journal'); expect(book()).toMatchObject({ status: 'active', view: 'main' }); expect(opens(book())).toBe(true); expect(books()[0].id).toBe('probe.journal');
    register({ manifest: journal({ id: 'zerra.map', name: 'Карта', app: '^1.7.0' }), views: view });
    expect(books().filter((b) => b.id === 'zerra.map')).toMatchObject([{ status: 'available', name: 'Карта' }]);
  });
  it('несумісне з версією програми не відкривається', async () => {
    register({ manifest: journal(), views: { main: () => null } });
    await install('probe.journal', ['library:read', 'links:write']);
    resetRegistry('3.0.0'); register({ manifest: journal(), views: { main: () => null } });
    await expect(install('probe.journal', ['library:read', 'links:write'])).rejects.toThrow(/сумісне/);
  });
});

it('класи заставки не збігаються із загальними правилами', () => {
  // Саме так у 1.6.0 зникла обкладинка: загальне .back зачепило внутрішній бік книги.
  const html = fs.readFileSync('src/lib/intro.ts', 'utf8'), css = fs.readFileSync('src/styles.css', 'utf8');
  const used = [...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(' '));
  expect(used.length).toBeGreaterThan(5);
  for (const c of used) expect(c, `клас «${c}» має починатися з intro-`).toMatch(/^intro-/);
  expect(css).toMatch(/\.intro-inside/);
});
