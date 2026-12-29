// @vitest-environment jsdom
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SECTIONS } from '../src/lib/sections';
import { activityFor, DEFAULTS, type Doing, type PresenceOptions } from '../src/lib/presence';

const d: Doing = { route: 'chars-c1', editing: true, universe: 'ТАЄМНИЙ-СВІТ', entity: 'ТАЄМНА-ОСОБА', field: 'Біографія', file: 'ТАЄМНИЙ-ФАЙЛ.md', readOnly: false, started: 1_700_000_000_000 };
const all = { universe: true, entity: true, file: true, action: true, time: true, image: true };
const at = (level: PresenceOptions['level'], o: Partial<PresenceOptions> = {}, doing: Partial<Doing> = {}) => activityFor({ ...DEFAULTS, ...o, level }, { ...d, ...doing });

describe('Discord: що саме йде назовні', () => {
  it('типово вимкнено; рівень 0 не дає нічого навіть з усіма дозволами', () => {
    expect(DEFAULTS.level).toBe(0);
    expect(at(0, all)).toBeNull();
  });
  it('рівень 1 — лише програма, хоч би що дозволено', () => {
    expect(at(1, all)).toEqual({ start: 1_700_000_000 });
    expect(at(1, { time: false })).toEqual({});
  });
  it('рівень 2 — рід занять без жодної назви', () => {
    const a = at(2, all)!;
    expect(a.details).toBe('Працює з персонажами');
    expect(JSON.stringify(a)).not.toMatch(/ТАЄМН|Біографія/);
    expect(at(2, all, { route: 'tree-c1', editing: false })!.details).toBe('Переглядає сімейне дерево');
    expect(at(2, all, { route: 'terms', editing: false })!.details).toBe('Переглядає бібліотеку');
  });
  it('рівні 3 і 4 без дозволів не називають нічого; кожен дозвіл відкриває лише своє', () => {
    for (const level of [3, 4] as const) expect(JSON.stringify(at(level))).not.toContain('ТАЄМН');
    expect(JSON.stringify(at(3, { universe: true }))).toMatch(/ТАЄМНИЙ-СВІТ/);
    expect(JSON.stringify(at(3, { universe: true }))).not.toMatch(/ОСОБА|ФАЙЛ/);
    expect(at(3, { entity: true })!.details).toBe('Працює з персонажами: ТАЄМНА-ОСОБА');
    expect(JSON.stringify(at(3, all))).not.toMatch(/ФАЙЛ|Біографія/);
    expect(at(4, all)!.state).toBe('Всесвіт: ТАЄМНИЙ-СВІТ · Розділ: Персонажі · Поле: Біографія · редагування · ТАЄМНИЙ-ФАЙЛ.md');
  });
  it('вимкнені дія, час і зображення зникають із самого повідомлення', () => {
    expect(at(4, { action: false, time: false, image: false })).toEqual({});
    expect(at(2, { image: false })).not.toHaveProperty('largeImage');
  });
  it('зображення є на кожній сторінці, і кожне справді лежить у репозиторії', () => {
    const image = (route: string) => at(2, {}, { route, editing: false })!;
    expect(image('menu').largeImage).toMatch(/\/menu\.png$/);
    for (const r of ['options', 'account', 'updates', 'discord', 'server', 'sync', 'backups']) expect(image(r)).toMatchObject({ details: 'Налаштовує програму', largeText: 'Налаштування' });
    expect(image('options').largeImage).toMatch(/\/settings\.png$/);
    expect(image('home').largeImage).toMatch(/\/world\.png$/);
    expect(image('cat-k1-x1')).toMatchObject({ details: 'Переглядає бібліотеку', largeText: 'Бібліотека знань' });
    for (const r of ['menu', 'home', 'search', 'options', ...SECTIONS.map((s) => s.routes[0])]) expect(fs.existsSync(`docs/discord/${image(r).largeImage!.split('/').at(-1)}`)).toBe(true);
  });
});
