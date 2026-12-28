// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FEATURES, enabled, requireFeature, type Feature } from '../src/lib/features';
import { can, canAssign, canInSystem } from '../src/lib/roles';
import { scopeOf, known, snapshotOf, mergeSnapshots } from '../src/lib/settingScope';
import { writeSettingsFile, readSettingsFile, forDevice } from '../src/lib/settingsFile';
import { planMigration, runMigration, type LocalUniverse } from '../src/lib/online/migration';
import { syncUniverse, type Replica } from '../src/lib/online/sync';
import type { Entity } from '../src/lib/model';
import { CHANGELOG } from '../src/changelog';
import { BUILTIN } from '../src/modules';
import { MemoryServer } from './support/memoryServer';

const root = path.resolve(__dirname, '..');
const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : /\.(ts|tsx|jsx|css)$/.test(f.name) ? [`${dir}/${f.name}`] : []));
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.code || e.name);
const dev = (id: string) => ({ id, name: id, platform: 'windows' as const, appVersion: '1.4.0' });
const PASS = 'довгий-пароль-1';

describe('онлайн вимкнено', () => {
  it('увімкнено лише каркас доповнень, і змінити це під час роботи не можна', () => {
    expect(Object.entries(FEATURES).filter(([, v]) => v).map(([k]) => k)).toEqual(['modules']);
    expect(() => { (FEATURES as any).onlineAccounts = true; }).toThrow();
    for (const f of ['onlineAccounts', 'onlineSync', 'onlineInvites', 'coediting', 'moduleCatalog', 'externalModules'] as Feature[]) { expect(enabled(f)).toBe(false); expect(() => requireFeature(f)).toThrow('вимкнено'); }
    expect(BUILTIN).toEqual([]);
  });
  it('обмін і перенесення без дозволу не починаються', async () => {
    const s = new MemoryServer(), api = s.client();
    const r: Replica = { cursor: 0, get: () => undefined, all: () => [], put: () => {}, known: new Map() };
    expect(await code(syncUniverse(api, 'w1', r))).toBe('FeatureOff');
    expect(await code(runMigration(api, planMigration({ id: 'u1', nickname: 'А', provider: 'local' }, [], []), async () => r))).toBe('FeatureOff');
    expect(s.sessions).toEqual([]);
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

/* ---------- Контракт сервера: виконується сервером у пам'яті ---------- */
const ent = (id: string, name: string, vv: Record<string, number>, extra: object = {}) => ({ id, kind: 'character', name, u: 1, c: 1, vv, ...extra }) as unknown as Entity;
const replica = (items: Entity[] = []): Replica & { map: Map<string, Entity> } => { const map = new Map(items.map((e) => [e.id, e])); return { map, cursor: 0, known: new Map(), get: (id) => map.get(id), all: () => [...map.values()], put: (e) => void map.set(e.id, e) }; };

describe('контракт сервера', () => {
  it('сеанси: оновлення жетона, викрадений жетон, від’єднаний пристрій, відновлення', async () => {
    const s = new MemoryServer(), a = s.client();
    expect(await code(a.auth.register('Ада', 'короткий', dev('d1')))).toBe('invalid');
    const { recovery } = await a.auth.register('Ада', PASS, dev('d1'));
    expect(await code(s.client().auth.register('ада', PASS, dev('d9')))).toBe('conflict');
    const stolen = a.refreshToken();
    await a.auth.refresh(stolen);
    expect(await code(a.profile.get())).toBe('ok');
    expect(await code(s.client().auth.refresh(stolen))).toBe('unauthorized');
    expect(await code(a.profile.get())).toBe('unauthorized');
    const b = s.client(), c = s.client();
    await b.auth.login('АДА', PASS, dev('d1')); await c.auth.login('Ада', PASS, dev('d2'));
    expect((await b.auth.devices()).map((d) => d.id).sort()).toEqual(['d1', 'd2']);
    await b.auth.revokeDevice('d2');
    expect(await code(c.profile.get())).toBe('unauthorized');
    const next = await s.client().auth.recover('Ада', recovery, 'зовсім-інший-пароль');
    expect(await code(b.profile.get())).toBe('unauthorized');
    expect(await code(s.client().auth.recover('Ада', recovery, 'x'.repeat(12)))).toBe('unauthorized');
    for (const secret of [PASS, 'зовсім-інший-пароль', recovery, next.recovery]) expect(s.dump()).not.toContain(secret);
  });
  it('запрошення: ролі, термін, кількість, адресат, скасування', async () => {
    const s = new MemoryServer(), a = s.client(), b = s.client(), c = s.client();
    await a.auth.register('Ада', PASS, dev('d1')); await b.auth.register('Бор', PASS, dev('d2')); await c.auth.register('Віра', PASS, dev('d3'));
    await a.universes.create('w1', 'Світ');
    expect(await code(b.sync.pull('w1', 0, 10))).toBe('not-found');
    expect(await code(a.invites.create('w1', { role: 'owner' as any, hours: 1, maxUses: 1, forLogin: null }))).toBe('forbidden');
    expect(await code(a.invites.create('w1', { role: 'editor', hours: 9999, maxUses: 1, forLogin: null }))).toBe('invalid');
    const { code: one } = await a.invites.create('w1', { role: 'admin', hours: 24, maxUses: 1, forLogin: 'Бор' });
    expect(s.dump()).not.toContain(one);
    expect(await b.invites.preview(one)).toEqual({ universe: 'w1', name: 'Світ', role: 'admin', from: 'Ада' });
    expect(await code(c.invites.accept(one))).toBe('forbidden');
    expect((await b.invites.accept(one)).role).toBe('admin');
    expect((await b.invites.accept(one)).role).toBe('admin');
    expect(await code(b.invites.create('w1', { role: 'admin', hours: 1, maxUses: 1, forLogin: null }))).toBe('forbidden');
    const two = await b.invites.create('w1', { role: 'viewer', hours: 1, maxUses: 1, forLogin: null });
    s.now += 2 * 36e5;
    expect(await code(c.invites.accept(two.code))).toBe('expired');
    const three = await b.invites.create('w1', { role: 'viewer', hours: 1, maxUses: 1, forLogin: null });
    await a.invites.revoke(three.invite.id);
    expect(await code(c.invites.accept(three.code))).toBe('expired');
    const four = await b.invites.create('w1', { role: 'viewer', hours: 1, maxUses: 1, forLogin: null });
    await c.invites.accept(four.code);
    expect(await code(c.sync.push('w1', [{ entity: ent('x', 'X', { d3: 1 }), known: null }]))).toBe('forbidden');
    const [ada, bor, vira] = [...s.users.keys()];
    expect(await code(b.members.set('w1', ada, 'viewer'))).toBe('forbidden');
    expect(await code(a.members.set('w1', ada, 'viewer'))).toBe('conflict');
    await b.members.set('w1', vira, 'viewer', { 'zerra.dnd': 'editor' });
    expect(await code(c.sync.push('w1', [{ entity: ent('m', 'M', { d3: 1 }, { kind: 'mod', moduleId: 'zerra.dnd' }), known: null }]))).toBe('ok');
    await a.members.remove('w1', bor);
    expect(await code(b.sync.pull('w1', 0, 1))).toBe('not-found');
  });
  it('обмін: сходяться обидва пристрої, одночасні правки — конфлікт, а не втрата', async () => {
    const s = new MemoryServer(), api = s.client();
    await api.auth.register('Ада', PASS, dev('d1')); await api.universes.create('w1', 'Світ');
    const one = replica(Array.from({ length: 450 }, (_, i) => ent(`c${i}`, `Ім’я ${i}`, { d1: 1 }))), two = replica();
    expect((await syncUniverse(api, 'w1', one, true)).pushed).toBe(450);
    expect((await syncUniverse(api, 'w1', two, true)).pulled).toBe(450);
    expect((await syncUniverse(api, 'w1', two, true))).toEqual({ pulled: 0, pushed: 0, conflicts: [] });
    two.put(ent('c1', 'З другого', { d1: 1, d2: 1 })); await syncUniverse(api, 'w1', two, true); await syncUniverse(api, 'w1', one, true);
    expect(one.get('c1')!.name).toBe('З другого');
    one.put(ent('c2', 'Перший', { d1: 2 })); two.put(ent('c2', 'Другий', { d1: 1, d2: 1 }));
    await syncUniverse(api, 'w1', one, true);
    const r = await syncUniverse(api, 'w1', two, true);
    expect(r.conflicts.map((c) => [c.id, c.server.name])).toEqual([['c2', 'Перший']]);
    expect(two.get('c2')!.name).toBe('Другий');
    two.put(ent('c2', 'Разом', { d1: 2, d2: 2 }));
    await syncUniverse(api, 'w1', two, true); await syncUniverse(api, 'w1', one, true);
    expect([one.get('c2')!.name, two.get('c2')!.name]).toEqual(['Разом', 'Разом']);
  });
  it('відновлення копії на сервері доходить до пристроїв як звичайна зміна', async () => {
    const s = new MemoryServer(), api = s.client();
    await api.auth.register('Ада', PASS, dev('d1')); await api.universes.create('w1', 'Світ');
    const one = replica([ent('c1', 'Було', { d1: 1 })]);
    await syncUniverse(api, 'w1', one, true);
    const snap = s.snapshot('w1');
    one.put(ent('c1', 'Стало', { d1: 2 })); await syncUniverse(api, 'w1', one, true);
    await api.universes.restoreSnapshot('w1', snap);
    await syncUniverse(api, 'w1', one, true);
    expect(one.get('c1')!.name).toBe('Було');
    await api.universes.remove('w1'); expect(await api.universes.list()).toEqual([]);
    await api.universes.restore('w1'); expect(await api.universes.list()).toHaveLength(1);
  });
  it('перенесення локального акаунта: план без секретів, повторний запуск безпечний', async () => {
    const s = new MemoryServer(), api = s.client();
    await api.auth.register('Ада', PASS, dev('d1'));
    const worlds: LocalUniverse[] = [{ id: 'w1', uid: 'w1', name: 'Мій', role: 'owner', archived: false, records: 2 }, { id: 'main', uid: 'legacy', name: 'Давній', role: 'owner', archived: false, records: 1 }, { id: 'w3', uid: 'w3', name: 'Чужий', role: 'editor', archived: false, records: 1 }];
    const plan = planMigration({ id: 'u1', nickname: 'Ада', provider: 'local' }, [['pref:theme', '"parchment"'], ['prefsAt', '{"pref:theme":5}'], ['u:w1:syncFolder', '"C:/x"'], ['lastUniverse', 'w1']], worlds);
    expect(plan.universes.map((u) => u.action)).toEqual(['upload', 'skip', 'skip']);
    expect(plan.staysHere).toContain('u:w1:syncFolder');
    expect(JSON.stringify(plan.settings)).not.toContain('C:/x');
    const data = replica([ent('c1', 'А', { d1: 1 }), ent('c2', 'Б', { d1: 1 })]), before = JSON.stringify(data.all());
    expect(await runMigration(api, plan, async () => data, true)).toEqual({ profileSaved: true, universes: [{ uid: 'w1', pushed: 2, conflicts: 0 }] });
    const again = replica(data.all());
    expect((await runMigration(api, plan, async () => again, true)).universes[0]).toEqual({ uid: 'w1', pushed: 0, conflicts: 0 });
    expect(JSON.stringify(data.all())).toBe(before);
    expect((await api.profile.get()).displayName).toBe('Ада');
    expect((await api.profile.get()).settings.settings['pref:theme'].value).toBe('"parchment"');
    expect(s.universes.get('w1')!.log).toHaveLength(2);
  });
});
