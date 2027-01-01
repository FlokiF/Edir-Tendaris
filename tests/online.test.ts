// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FEATURES, enabled, requireFeature, type Feature } from '../src/lib/features';
import { can, canAssign, canInSystem } from '../src/lib/roles';
import { scopeOf, known, snapshotOf, mergeSnapshots } from '../src/lib/settingScope';
import { writeSettingsFile, readSettingsFile, forDevice } from '../src/lib/settingsFile';
import { CHANGELOG } from '../src/changelog';
import { BUILTIN } from '../src/modules';

const root = path.resolve(__dirname, '..');
const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : /\.(ts|tsx|jsx|css)$/.test(f.name) ? [`${dir}/${f.name}`] : []));
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

describe('межі онлайну', () => {
  it('увімкнено лише дозволене, і змінити це під час роботи не можна', () => {
    expect(Object.entries(FEATURES).filter(([, v]) => v).map(([k]) => k).sort()).toEqual(['modules', 'onlineAccounts', 'onlineInvites', 'onlineSync']);
    expect(() => { (FEATURES as any).coediting = true; }).toThrow();
    for (const f of ['coediting', 'moduleCatalog', 'externalModules'] as Feature[]) { expect(enabled(f)).toBe(false); expect(() => requireFeature(f)).toThrow('вимкнено'); }
    expect(BUILTIN.map((p) => p.manifest.id)).toEqual(['zerra.rpg']);
  });
  it('у коді програми немає мережевих викликів, а вікно не має дозволу на них', () => {
    for (const f of files('src')) expect(read(f), f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|new WebSocket|EventSource|sendBeacon|@tauri-apps\/plugin-http/);
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    expect(conf.app.security.csp).toMatch(/connect-src 'self' ipc: http:\/\/ipc\.localhost$/);
  });
  it('версія для перевірки сумісності доповнень — це версія програми', () => expect(CHANGELOG[0].version).toBe(JSON.parse(read('package.json')).version));
});

describe('акаунтне й пристроєве', () => {
  it('кожен параметр програми описано', () => {
    const used = new Set(files('src').flatMap((f) => [...read(f).matchAll(/(?:usePref(?:<.*?>)?|getPref(?:<.*?>)?|setPref)\('([^']+)'/g), ...read(f).matchAll(/pref="([^"]+)"/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(30);
    expect([...used].filter((k) => !known(k))).toEqual([]);
  });
  it('шляхи, масштаб і прив’язки лишаються на пристрої, вигляд і звуки — ні', () => {
    expect(['pref:theme', 'pref:nav', 'pref:snd-volume', 'pref:motion', 'pref:fold:settings.look', 'pref:w1:tree-collapsed', 'pref:modules'].map(scopeOf)).toEqual(Array(7).fill('account'));
    expect(['pref:ui-scale', 'pref:lite', 'u:w1:syncFolder', 'u:w1:vault', 'u:w1:deviceName', 'defaultSyncFolder', 'lastUniverse', 'opened:w1', 'pref:щось-нове', 'prefsAt'].map(scopeOf)).toEqual(Array(10).fill('device'));
    expect(scopeOf('identity:server')).toBe('private');
  });
  it('знімок бере останній всесвіт за спільною позначкою; об’єднання — за часом кожного параметра', () => {
    const all: [string, string][] = [['pref:theme', '"dark"'], ['pref:ui-scale', '1.25'], ['u:w1:syncFolder', '"C:/x"'], ['identity:server', '{"externalId":"1"}'], ['lastUniverse', 'main'], ['opened:main', '50'], ['prefsAt', '{"pref:theme":100}']];
    const a = snapshotOf(all, [{ id: 'main', uid: 'w77' }]);
    expect(a).toEqual({ schema: 1, settings: { 'pref:theme': { value: '"dark"', at: 100 } }, lastUniverse: { value: 'w77', at: 50 } });
    const b = { schema: 1, settings: { 'pref:theme': { value: '"parchment"', at: 200 }, 'pref:dir': { value: '"h"', at: 1 }, 'u:w1:vault': { value: '"D:/"', at: 999 } }, lastUniverse: { value: 'w5', at: 10 } };
    const m = mergeSnapshots(a, b);
    expect(m).toEqual({ schema: 1, settings: { 'pref:theme': { value: '"parchment"', at: 200 }, 'pref:dir': { value: '"h"', at: 1 } }, lastUniverse: { value: 'w77', at: 50 } });
    expect(mergeSnapshots(b as any, a)).toEqual(m);
    expect(() => mergeSnapshots(a, { ...b, schema: 2 })).toThrow('новішою');
  });
  it('файл налаштувань з іншого комп’ютера не приносить шляхів, з цього — повертає все', () => {
    const text = writeSettingsFile({ id: 'u1', nickname: 'А', provider: 'local' }, [['pref:theme', '"dark"'], ['pref:ui-scale', '1.1'], ['u:w1:syncFolder', '"C:/x"']], 'dA');
    expect(forDevice(readSettingsFile(text), 'dA').file.settings).toHaveLength(3);
    expect(forDevice(readSettingsFile(text), 'dB')).toMatchObject({ left: 2, file: { settings: [['pref:theme', '"dark"']] } });
    const old = JSON.stringify({ app: 'edir-tendaris-settings', version: 2, settings: { 'u:w1:syncFolder': '"C:/x"' } });
    expect(forDevice(readSettingsFile(old), 'dB').file.settings).toHaveLength(1);
  });
});

describe('ролі', () => {
  it('адміністратор керує нижчими, редактор пише, переглядач дивиться', () => {
    expect(['owner', 'admin', 'editor', 'viewer'].map((r) => [can(r as any, 'edit'), can(r as any, 'invite'), can(r as any, 'delete-universe')])).toEqual([[true, true, true], [true, true, false], [true, false, false], [false, false, false]]);
    expect([canAssign('admin', 'viewer', 'editor'), canAssign('admin', 'editor', 'admin'), canAssign('admin', 'owner', 'viewer'), canAssign('admin', 'admin', null), canAssign('editor', 'viewer', null), canAssign('owner', 'admin', 'owner')]).toEqual([true, false, false, false, false, true]);
  });
  it('права на окремі системи: веде сесію, але бібліотеку лише читає', () => {
    const systems = { 'zerra.dnd': 'editor' as const };
    expect([canInSystem('viewer', systems, 'zerra.dnd', 'edit'), canInSystem('viewer', systems, 'core', 'edit'), canInSystem('editor', { core: 'viewer' }, 'core', 'edit'), canInSystem('admin', { core: 'viewer' }, 'core', 'edit')]).toEqual([true, false, false, true]);
  });
});
