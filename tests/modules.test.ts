// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { satisfies, compareVersions, validRange } from '../src/lib/semver';
import { parseManifest } from '../src/lib/modules/manifest';
import { journal, map } from './support/sampleModules';

const View = () => null;
const opened: { flush(): Promise<void> }[] = [];
async function app(version = '1.4.0') {
  vi.resetModules();
  const store = await import('../src/lib/store');
  await store.boot();
  opened.push(store);
  const prefs = await import('../src/lib/prefs');
  const backend = (await import('../src/lib/backend')).backend;
  prefs.loadPrefs(await backend.settings.all(), 'legacy');
  const reg = await import('../src/lib/modules/registry');
  await reg.loadRegistry(version);
  const d = { store, prefs, backend, reg, host: await import('../src/lib/modules/host'), ex: await import('../src/lib/modules/exchange'), ref: await import('../src/lib/entityRef'), rel: await import('../src/lib/relations') };
  return d;
}
type D = Awaited<ReturnType<typeof app>>;
const add = (d: D, m: any, extra: object = {}) => d.reg.register({ manifest: m, views: Object.fromEntries(m.views.map((v: any) => [v.id, View])), ...extra });
const ready = async (version?: string) => { const d = await app(version); add(d, journal()); await d.reg.install('probe.journal', journal().permissions as any); await d.reg.activate('probe.journal'); return d; };
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.code || e.message);
// Відкладений запис однієї перевірки не має потрапити в наступну.
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
beforeEach(() => localStorage.clear());

describe('версії', () => {
  it('діапазони', () => {
    expect([['1.4.0', '^1.4.0'], ['1.9.9', '^1.4.0'], ['2.0.0', '^1.4.0'], ['1.3.9', '^1.4.0'], ['0.3.5', '^0.3.0'], ['0.4.0', '^0.3.0'], ['1.4.9', '~1.4.0'], ['1.5.0', '~1.4.0'], ['1.5.0', '>=1.4.0 <2.0.0'], ['2.0.0', '>=1.4.0 <2.0.0'], ['9.0.0', '*'], ['1.4.0', 'будь-яка']]
      .map(([v, r]) => satisfies(v, r))).toEqual([true, true, false, false, true, false, true, false, true, false, true, false]);
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(validRange('^1.4')).toBe(false);
  });
});

describe('маніфест', () => {
  it('правильний приймається, сумнівний — ні', () => {
    expect(parseManifest(journal()).id).toBe('probe.journal');
    const bad = (o: object) => () => parseManifest(journal(o as any));
    for (const o of [{ id: 'core' }, { id: 'Погане ім’я' }, { id: 'a-b' }, { version: '1.2' }, { app: 'latest' }, { api: 0 }, { permissions: ['files:write'] }, { permissions: ['module:other.one:read'] }, { requires: { 'probe.journal': '*' } },
      { collections: { heroes: { label: 'x', version: 0 } } }, { accepts: { project: { collection: 'heroes', fields: {} } } }, { accepts: { character: { collection: 'немає', fields: {} } } }, { views: [{ id: 'main' }] }, { script: 'https://x' }]) expect(bad(o), JSON.stringify(o)).toThrow('маніфест');
  });
});

describe('життя доповнення', () => {
  it('встановлення, увімкнення, вимкнення, видалення без втрати даних, повернення', async () => {
    const d = await app();
    add(d, journal());
    expect(d.reg.stateOf('probe.journal').state).toBe('available');
    await expect(d.reg.activate('probe.journal')).rejects.toThrow('ще не встановлено');
    await expect(d.reg.install('probe.journal', ['library:read'])).rejects.toThrow('links:write');
    await d.reg.install('probe.journal', journal().permissions as any);
    expect(d.reg.stateOf('probe.journal').state).toBe('inactive');
    await d.reg.activate('probe.journal');
    const h = d.host.hostFor('probe.journal');
    const { id } = await h.call('data.put', { collection: 'heroes', name: 'Партія', data: { hp: 12 } });
    d.reg.deactivate('probe.journal');
    expect(await code(h.call('data.list', { collection: 'heroes' }))).toBe('inactive');
    await d.reg.remove('probe.journal');
    expect(d.reg.orphans()).toEqual([{ id: 'probe.journal', count: 1 }]);
    expect(d.store.get(id)!.data).toEqual({ hp: 12 });
    await d.reg.install('probe.journal', journal().permissions as any);
    await d.reg.activate('probe.journal');
    expect((await h.call('data.get', { id })).data).toEqual({ hp: 12 });
    await d.reg.remove('probe.journal', 'trash');
    expect(d.store.get(id)).toBeNull();
    d.store.restore(id);
    expect(d.store.get(id)!.data).toEqual({ hp: 12 });
  });
  it('встановлене памʼятає комп’ютер, увімкнене — акаунт', async () => {
    await ready();
    const d = await app();
    add(d, journal());
    expect(d.reg.stateOf('probe.journal').state).toBe('active');
    d.prefs.loadPrefs([], 'legacy');
    expect(d.reg.stateOf('probe.journal').state).toBe('inactive');
  });
  it('залежності: порядок, несумісність, коло, заборона прибрати потрібне', async () => {
    const d = await app();
    add(d, journal()); add(d, map());
    await expect(d.reg.install('probe.map', map().permissions as any)).rejects.toThrow('Пробний журнал');
    await d.reg.install('probe.journal', journal().permissions as any);
    await d.reg.install('probe.map', map().permissions as any);
    await expect(d.reg.activate('probe.map')).rejects.toThrow('спершу ввімкніть');
    await d.reg.activate('probe.journal'); await d.reg.activate('probe.map');
    expect(() => d.reg.deactivate('probe.journal')).toThrow('Пробна карта');
    await expect(d.reg.remove('probe.journal')).rejects.toThrow('Пробна карта');
    d.reg.deactivate('probe.map'); await d.reg.remove('probe.map'); await d.reg.remove('probe.journal');
    const e = await app();
    add(e, journal({ version: '2.0.0' })); add(e, map());
    await e.reg.install('probe.journal', journal().permissions as any);
    await expect(e.reg.install('probe.map', map().permissions as any)).rejects.toThrow('^1.0.0');
    const c = parseManifest(map({ id: 'probe.a', requires: { 'probe.b': '*' }, permissions: [], accepts: {} })), b = map({ id: 'probe.b', requires: { 'probe.a': '*' }, permissions: [], accepts: {} });
    add(e, c); add(e, b);
    localStorage.setItem('edir-dev:shared', JSON.stringify({ modules: JSON.stringify({ items: { 'probe.a': { version: '0.3.0', grants: [] }, 'probe.b': { version: '0.3.0', grants: [] } } }) }));
    await e.reg.loadRegistry('1.4.0');
    expect(e.reg.stateOf('probe.a').problems.join()).toContain('по колу');
  });
  it('несумісне з версією програми не працює, але лишається встановленим', async () => {
    await ready();
    const d = await app('2.0.0');
    add(d, journal());
    expect(d.reg.stateOf('probe.journal')).toMatchObject({ state: 'blocked' });
    expect(d.reg.stateOf('probe.journal').problems[0]).toContain('^1.4.0');
    const e = await app(); add(e, journal({ api: 2 }));
    expect(e.reg.stateOf('probe.journal').problems[0]).toContain('новіша версія програми');
  });
  it('оновлення переносить дані після знімка, а помилка перенесення нічого не змінює', async () => {
    const d = await ready();
    const { id } = await d.host.hostFor('probe.journal').call('data.put', { collection: 'heroes', name: 'Г', data: { hp: '7' } });
    await d.store.flush();
    const next = journal({ version: '1.3.0', collections: { ...journal().collections, heroes: { label: 'Герої', version: 2, shared: true } } });
    const bad = await app();
    add(bad, next, { migrate: { heroes: () => { throw new Error('ой'); } } });
    expect(bad.reg.updateNeeded('probe.journal')).toEqual({ from: '1.2.0', to: '1.3.0', permissions: [] });
    await bad.reg.update('probe.journal');
    expect(bad.store.get(id)).toMatchObject({ v: 1, data: { hp: '7' } });
    expect(bad.reg.stateOf('probe.journal').problems[0]).toContain('лишилися без змін');
    const good = await app();
    add(good, next, { migrate: { heroes: (x: any) => ({ hp: Number(x.hp) }) } });
    await good.reg.prepareModules();
    expect(good.store.get(id)).toMatchObject({ v: 2, data: { hp: 7 } });
    expect((await good.backend.snapshotList()).some((s) => s.name.includes('before-module-probe-journal'))).toBe(true);
    const old = await app(); add(old, journal());
    expect(old.reg.stateOf('probe.journal').problems[0]).toContain('новішою версією доповнення');
  });
  it('нові дозволи не з’являються мовчки', async () => {
    await ready();
    const d = await app();
    add(d, journal({ version: '1.3.0', permissions: ['library:read', 'links:write', 'library:write'] }));
    expect(d.reg.updateNeeded('probe.journal')!.permissions).toEqual(['library:write']);
    expect(await code(d.host.hostFor('probe.journal').call('library.create', { kind: 'character', fields: { name: 'X' } }))).toBe('denied');
    await expect(d.reg.update('probe.journal')).rejects.toThrow('нових дозволів');
  });
  it('сторонній пакет зареєструвати не можна', async () => {
    const d = await app();
    expect(() => d.reg.register({ manifest: journal(), views: { main: View } }, 'external')).toThrow('externalModules');
    expect(d.reg.allPackages()).toEqual([]);
  });
});

describe('посередник', () => {
  it('без дозволу, з чужими чи небезпечними даними — відмова', async () => {
    const d = await ready();
    const h = d.host.hostFor('probe.journal');
    const c = d.store.create('character', { name: 'Тарас', bio: 'Довга історія' }), ref = d.ref.formatRef(d.ref.refOf(d.store.get(c)!));
    expect((await h.call('library.list', { kind: 'character' })).map((x: any) => x.name)).toEqual(['Тарас']);
    const got = await h.call('library.get', { ref });
    expect(got.fields.bio).toBe('Довга історія');
    expect(['vv', 'u', 'c', 'id'].some((k) => k in got.fields)).toBe(false);
    got.fields.bio = 'зламано';
    expect(d.store.get(c)!.bio).toBe('Довга історія');
    expect(await code(h.call('library.update', { ref, fields: { name: 'X' } }))).toBe('denied');
    for (const [m, a] of [['library.list', { kind: 'kin' }], ['library.get', { ref: 'edir:legacy/core/kin/x' }], ['data.put', { collection: 'чужа', data: {} }], ['data.put', { collection: 'heroes', data: 'рядок' }], ['data.put', { collection: 'heroes', data: { x: 'я'.repeat(600000) } }], ['settings.set', { key: 'theme', value: 'x' }], ['settings.set', { key: '__proto__', value: 'x' }]] as const) expect(await code(h.call(m, a)), m).toMatch(/invalid|not-found/);
    for (const m of ['db_save', 'fs.write', 'constructor', '__proto__']) expect(await code(h.call(m))).toBe('unknown-method');
    expect(await code(h.call('data.get', { id: c }))).toBe('not-found');
  });
  it('запис у бібліотеку: лише наявні поля, без службових', async () => {
    const d = await app();
    add(d, journal({ permissions: ['library:read', 'library:write', 'links:write'] }));
    await d.reg.install('probe.journal', ['library:read', 'library:write', 'links:write']); await d.reg.activate('probe.journal');
    const h = d.host.hostFor('probe.journal');
    const { ref } = await h.call('library.create', { kind: 'place', fields: { name: 'Гавань' } });
    for (const f of [{ del: 1 }, { vv: {} }, { id: 'x' }, { purged: true }, { name: 5 }, { stateIds: ['../x'] }]) expect(await code(h.call('library.update', { ref, fields: f })), JSON.stringify(f)).toBe('invalid');
    const other = await h.call('library.create', { kind: 'character', fields: { name: 'Т' } });
    expect(await h.call('library.link', { a: ref, b: other.ref, label: 'живе' })).toEqual({ linked: true });
    expect(d.rel.relatedTo(d.ref.parseRef(ref)!.id)).toHaveLength(1);
    d.store.universe.role = 'viewer';
    expect(await code(h.call('library.create', { kind: 'place', fields: { name: 'X' } }))).toBe('read-only');
    expect(await code(h.call('data.put', { collection: 'heroes', data: {} }))).toBe('read-only');
    d.store.universe.role = 'owner';
  });
  it('чужі дані — лише відкриті збірки й за дозволом', async () => {
    const d = await ready();
    add(d, map()); await d.reg.install('probe.map', map().permissions as any); await d.reg.activate('probe.map');
    const j = d.host.hostFor('probe.journal'), m = d.host.hostFor('probe.map');
    const { id } = await j.call('data.put', { collection: 'heroes', name: 'Герой', data: { name: 'Герой' } });
    expect(await m.call('module.read', { module: 'probe.journal', collection: 'heroes' })).toHaveLength(1);
    expect(await code(m.call('module.read', { module: 'probe.journal', collection: 'secrets' }))).toBe('denied');
    expect(await code(j.call('module.read', { module: 'probe.map', collection: 'pins' }))).toBe('denied');
    expect(await code(m.call('data.remove', { id }))).toBe('not-found');
    const pin = await m.call('import.run', { ref: d.ref.formatRef(d.ref.refOf(d.store.get(id)!)), mode: 'link' });
    expect((await m.call('data.view', { id: pin.id })).name).toBe('Герой');
  });
  it('параметри доповнення поділено на акаунтні й пристроєві', async () => {
    const d = await ready();
    const h = d.host.hostFor('probe.journal');
    expect(await h.call('settings.get', { key: 'dice' })).toBe(true);
    await h.call('settings.set', { key: 'dice', value: false }); await h.call('settings.set', { key: 'port', value: 3 });
    expect(await code(h.call('settings.set', { key: 'port', value: 'три' }))).toBe('invalid');
    const { scopeOf } = await import('../src/lib/settingScope');
    expect(Object.fromEntries((await d.backend.settings.all()).filter(([k]) => k.includes('mod:')).map(([k]) => [k, scopeOf(k)]))).toEqual({ 'pref:mod:probe.journal:account:dice': 'account', 'pref:mod:probe.journal:device:port': 'device' });
  });
});

describe('посилання та імпорт', () => {
  it('посилання розбирається, перевіряє всесвіт, кошик і стирання', async () => {
    const d = await app();
    const id = d.store.create('artifact', { name: 'Клинок' }), r = d.ref.refOf(d.store.get(id)!), t = d.ref.formatRef(r);
    expect(d.ref.parseRef(t)).toEqual(r);
    for (const x of ['', 'edir:', 'edir:legacy/core/project/project', 'edir:legacy/core/artifact/../x', 'https://x/y/z/w', `${t}/зайве`]) expect(d.ref.parseRef(x), x).toBeNull();
    d.store.patch(id, { name: 'Клинок світанку' });
    expect(d.ref.resolveRef(t)).toMatchObject({ state: 'ok', name: 'Клинок світанку' });
    expect(d.ref.resolveRef({ ...r, universe: 'w9' }).state).toBe('other-universe');
    expect(d.ref.resolveRef({ ...r, kind: 'god' }).state).toBe('missing');
    d.store.trash(id); expect(d.ref.resolveRef(t).state).toBe('trashed');
    d.store.purge(id); expect(d.ref.resolveRef(t).state).toBe('missing');
  });
  it('три види імпорту без дублікатів', async () => {
    const d = await ready();
    const h = d.host.hostFor('probe.journal');
    const c = d.store.create('character', { name: 'Тарас', bio: 'v1', titles: 'Князь' }), ref = d.ref.formatRef(d.ref.refOf(d.store.get(c)!));
    const link = await h.call('import.run', { ref, mode: 'link' }), follow = await h.call('import.run', { ref, mode: 'follow' }), copy = await h.call('import.run', { ref, mode: 'copy' });
    for (const [mode, first] of [['link', link], ['follow', follow], ['copy', copy]] as const) expect(await h.call('import.run', { ref, mode })).toEqual({ id: first.id, created: false });
    expect((await h.call('import.run', { ref, mode: 'copy', again: true })).created).toBe(true);
    expect(d.rel.dependents(d.store.get(c)!)).toBe(4);
    // Своя правка в копії з оновленням, потім обидві сторони міняють.
    await h.call('data.put', { id: follow.id, data: { name: 'Тарас', story: 'v1', title: 'Герой партії', hp: 9 } });
    d.store.patch(c, { bio: 'v2', titles: 'Король' });
    expect((await h.call('data.view', { id: link.id })).data).toMatchObject({ story: 'v2', title: 'Король' });
    expect((await h.call('data.view', { id: copy.id }))).toMatchObject({ source: 'independent', data: { story: 'v1' } });
    const s = await h.call('import.status', { id: follow.id });
    expect(s.changes.map((x: any) => [x.field, x.clash])).toEqual([['story', false], ['title', true]]);
    expect(await h.call('import.apply', { id: follow.id })).toEqual({ applied: 1 });
    expect(d.store.get(follow.id)!.data).toEqual({ name: 'Тарас', story: 'v2', title: 'Герой партії', hp: 9 });
    expect(await h.call('import.apply', { id: follow.id, take: ['title'] })).toEqual({ applied: 1 });
    expect(await h.call('import.status', { id: follow.id })).toEqual({ state: 'current' });
    d.store.trash(c);
    expect((await h.call('import.status', { id: link.id })).state).toBe('trashed');
    expect(d.store.get(follow.id)!.data.story).toBe('v2');
  });
  it('на двох комп’ютерах той самий імпорт — той самий запис; прибраний повертається зі своїми правками', async () => {
    const d = await ready(), m = parseManifest(journal());
    const c = d.store.create('character', { name: 'Т' }), r = d.ref.refOf(d.store.get(c)!);
    const one = d.ex.importEntity(m, r, 'follow');
    d.store.patch(one.id, { data: { ...d.store.get(one.id)!.data, hp: 5 } });
    d.store.trash(one.id);
    expect(d.ex.importEntity(m, r, 'follow')).toEqual({ id: one.id, created: false });
    expect(d.store.get(one.id)!.data.hp).toBe(5);
    d.store.purge(one.id);
    expect(d.ex.importEntity(m, r, 'follow')).toEqual({ id: one.id, created: true });
    expect(() => d.ex.importEntity(m, { ...r, universe: 'w2' }, 'link')).toThrow('іншому всесвіту');
    const g = d.store.create('god', { name: 'Б' });
    expect(() => d.ex.importEntity(m, d.ref.refOf(d.store.get(g)!), 'link')).toThrow('не приймає');
  });
  it('дані доповнення: файл обміну, резервна копія, папка обміну', async () => {
    const d = await ready();
    const { id } = await d.host.hostFor('probe.journal').call('data.put', { collection: 'heroes', name: 'Г', data: { list: [1, { a: 2 }] } });
    const text = d.ex.exportModuleData('probe.journal');
    d.store.purge(id);
    expect(d.ex.importModuleData(text)).toBe(1);
    expect(d.ex.importModuleData(text)).toBe(0);
    expect(d.store.get(id)!.data).toEqual({ list: [1, { a: 2 }] });
    expect(() => d.ex.readExchange('{}')).toThrow('не файл');
    expect(d.store.parseBackup(await d.store.backup()).items.find((e) => e.id === id)!.data).toEqual({ list: [1, { a: 2 }] });
    expect(d.store.FILE_SCHEMA).toBe(4);
  });
});
