// @vitest-environment jsdom
// Програма (один комп’ютер) проти справжнього сервера: черга, перезапуск, конфлікти, ролі, чесний стан.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestServer, type Client } from './support/server';
import { ApiError } from '../src/lib/online/contracts';

type App = Awaited<ReturnType<typeof open>>;
let s: TestServer, ada: Client, bor: Client, down = false;
/** Запуск програми: нові модулі, та сама локальна база. */
let quit = () => {};
async function open() {
  // Попередній запуск закрито: його таймери ще живі, але до сервера вже не дістаються.
  quit();
  let closed = false;
  quit = () => { closed = true; };
  vi.resetModules();
  const { backend } = await import('../src/lib/backend');
  const store = await import('../src/lib/store'), world = await import('../src/lib/online/world'), on = await import('../src/lib/online/online');
  Object.assign(backend.server, {
    saved: async () => !!ada.refresh,
    call: async (m: string, p: string, b?: unknown) => { if (down || closed) throw new ApiError('unavailable', 'Немає зв’язку.'); return ada.call(m, p, b); },
    probe: async (address: string) => ({ address, info: await ada.api.version() }),
    enter: async (address: string) => ({ address, user: ada.user, recovery: null }),
  });
  await on.loadOnline(await backend.settings.all());
  await store.boot();
  world.startServerSync();
  return { ...store, ...world, ...on, backend };
}
const settled = async (a: App) => { const idle = async () => { while (a.world.running) await new Promise((r) => setTimeout(r, 10)); }; await idle(); await a.syncServer(); await idle(); };
const server = () => bor.api.sync.pull(uid, 0, 500).then((p) => new Map(p.changes.map((c) => [c.entity.id, c.entity])));
const edit = async (id: string, ch: object) => { const e = (await server()).get(id)!; return bor.api.sync.push(uid, [{ entity: { ...e, ...ch, u: Date.now(), vv: { ...e.vv, dBor: (e.vv.dBor || 0) + 1 } } }]); };
let uid = '';

beforeAll(async () => { vi.stubGlobal('localStorage', window.localStorage); });
beforeEach(async () => { window.localStorage.clear(); down = false; s = await new TestServer().start(); ada = await s.owner(); bor = await s.guest(ada, 'Бор', 'd2'); });
afterEach(async () => { quit(); await s.end(); });
afterAll(() => vi.unstubAllGlobals());

async function shared() {
  const a = await open();
  await a.enterServer('homedroid', 'login', { login: 'Ада', password: '-' }, 'ПК');
  a.setProject({ name: 'Світ' });
  const c = a.create('character', { name: 'Аделаїда', bio: 'початок', titles: '' }), k = a.create('character', { name: 'Бруно' });
  a.create('kin', { a: c, b: k, type: 'parent' });
  expect(a.serverStatus().state).toBe('off');
  await a.shareWorld();
  uid = a.world.link!.uid;
  const { code } = await ada.api.invites.create({ universe: uid, role: 'editor', hours: 1, maxUses: 1, forLogin: null });
  await bor.api.invites.accept(code);
  return { a, c, k };
}

describe('спільний усесвіт', () => {
  it('вивантажує все, зеленим стає лише після підтвердження, правки доходять в обидва боки', async () => {
    const { a, c } = await shared();
    expect((await server()).size).toBe(4);
    expect(a.serverStatus()).toMatchObject({ state: 'ok' });
    a.patch(c, { titles: 'королева' });
    expect(a.serverStatus()).toMatchObject({ state: 'waiting', text: expect.stringContaining('Очікує відправлення на сервер: 1') });
    await settled(a);
    expect((await server()).get(c)).toMatchObject({ titles: 'королева' });
    expect(a.serverStatus().state).toBe('ok');
    await edit(c, { bio: 'від Бора' });
    await settled(a);
    expect(a.get(c)).toMatchObject({ bio: 'від Бора', titles: 'королева' });
    // Давнє підтвердження — вже не підтвердження.
    expect(a.serverStatus(Date.now() + 200_000).state).toBe('waiting');
  });
  it('без сервера працює далі; черга переживає закриття програми; повтор нічого не дублює', async () => {
    const { a, c } = await shared();
    down = true;
    a.patch(c, { bio: 'офлайн' });
    for (let i = 0; i < 11; i++) a.create('place', { name: `Місто ${i}` });
    await settled(a);
    expect(a.serverStatus()).toEqual({ state: 'off', text: 'Сервер недоступний. 12 змін очікують синхронізації.' });
    await a.flush();
    const b = await open();
    expect(b.pending()).toBe(12);
    await settled(b);
    expect(b.serverStatus().text).toContain('12 змін');
    down = false;
    // Відповідь на перше надсилання губиться дорогою.
    ada.cut = (m, p) => m === 'POST' && p.endsWith('/changes');
    await settled(b);
    await settled(b);
    expect(b.pending()).toBe(0);
    expect(b.serverStatus().state).toBe('ok');
    const all = await server();
    expect(all.size).toBe(15);
    expect(all.get(c)!.bio).toBe('офлайн');
    expect((await bor.api.sync.head(uid)).head).toBe(16);
  });
  it('різні поля об’єднуються, те саме поле лишає обидві версії до рішення', async () => {
    const { a, c } = await shared();
    down = true; a.patch(c, { titles: 'моє' }); down = false;
    await edit(c, { bio: 'його' });
    await settled(a);
    expect(a.get(c)).toMatchObject({ titles: 'моє', bio: 'його' });
    expect((await server()).get(c)).toMatchObject({ titles: 'моє', bio: 'його' });
    a.patch(c, { bio: 'мій текст' });
    await edit(c, { bio: 'його текст' });
    await settled(a);
    expect(a.get(c)!.bio).toBe('мій текст');
    expect((await server()).get(c)!.bio).toBe('його текст');
    expect(a.settings.conflicts[c]).toMatchObject({ remote: { bio: 'його текст' }, from: 'Бор, Комп’ютер d2', base: { bio: 'його', titles: 'моє' } });
    expect(a.serverStatus()).toMatchObject({ state: 'waiting', text: expect.stringContaining('Виник конфлікт. Потрібне вирішення') });
    // Після перезапуску конфлікт на місці й не надсилається.
    await a.flush();
    const b = await open();
    await settled(b);
    expect(Object.keys(b.settings.conflicts)).toEqual([c]);
    expect((await server()).get(c)!.bio).toBe('його текст');
    await b.resolveConflict(c, { ...b.get(c)!, bio: 'мій текст\n\nйого текст' });
    await settled(b);
    expect((await server()).get(c)!.bio).toBe('мій текст\n\nйого текст');
    expect(b.serverStatus().state).toBe('ok');
  });
  it('видалення доходить в обидва боки й не воскресає', async () => {
    const { a, c, k } = await shared();
    a.trash(k); a.purge(k);
    await settled(a);
    expect((await server()).get(k)).toEqual(expect.objectContaining({ purged: true }));
    const e = (await server()).get(c)!;
    await bor.api.sync.push(uid, [{ entity: { id: c, kind: 'character', u: Date.now(), c: e.c, vv: { ...e.vv, dBor: 1 }, purged: true } as any }]);
    await settled(a);
    expect(a.get(c)).toBeNull();
    await settled(a);
    expect((await server()).get(c)!.purged).toBe(true);
  });
  it('роль змінюється під час роботи; закритий доступ видно, а локальна копія лишається', async () => {
    const { a, c } = await shared();
    await ada.api.members.set(uid, bor.user.id, 'owner');
    await bor.api.members.set(uid, ada.user.id, 'viewer');
    await settled(a);
    expect(a.canEdit()).toBe(false);
    a.patch(c, { bio: 'заборонено' });
    expect(a.get(c)!.bio).toBe('початок');
    // Отримувати зміни переглядач може.
    await edit(c, { bio: 'нове' });
    await settled(a);
    expect(a.get(c)!.bio).toBe('нове');
    expect(a.serverStatus().state).toBe('ok');
    await bor.api.members.remove(uid, ada.user.id);
    await settled(a);
    expect(a.serverStatus()).toMatchObject({ state: 'error', text: expect.stringContaining('закрито') });
    expect(a.get(c)!.bio).toBe('нове');
    await a.detachWorld();
    expect(a.canEdit()).toBe(true);
  });
  it('сервер повернуто з копії: втрачене на ньому повертається з комп’ютера', async () => {
    const { a, c } = await shared();
    const copy = await ada.api.admin.backup();
    a.patch(c, { bio: 'після копії' });
    const extra = a.create('place', { name: 'Нове' });
    await settled(a);
    await ada.api.admin.restore(copy.name);
    expect((await server()).has(extra)).toBe(false);
    await settled(a);
    const all = await server();
    expect([all.get(c)!.bio, all.has(extra)]).toEqual(['після копії', true]);
    expect(a.serverStatus().state).toBe('ok');
  });
  it('зображення доходять і повертаються, якщо їх колись не вистачило', async () => {
    const { a, c } = await shared();
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const id = await a.addAttachment({ mime: 'image/png', name: 'п.png', data: png });
    a.patch(c, { portraitId: id });
    await settled(a);
    expect(await bor.api.attachments.get(uid, id)).toMatchObject({ mime: 'image/png', data: png });
    await a.flush();
    window.localStorage.removeItem('edir-dev:att');
    const b = await open();
    await settled(b);
    expect(await b.backend.attachIds()).toEqual([id]);
  });
});

describe('налаштування між своїми комп’ютерами', () => {
  it('переноситься пізніша зміна кожного параметра, тутешнє лишається', async () => {
    const a = await open();
    await a.enterServer('homedroid', 'login', { login: 'Ада', password: '-' }, 'ПК');
    const prefs = await import('../src/lib/prefs'), { syncProfile } = await import('../src/lib/online/keeper');
    prefs.loadPrefs([], '');
    prefs.setPref('theme', 'parchment'); prefs.setPref('ui-scale', 1.25);
    await syncProfile();
    const p = await ada.api.profile.get();
    expect(p.settings.settings['pref:theme'].value).toBe('"parchment"');
    expect(Object.keys(p.settings.settings)).not.toContain('pref:ui-scale');
    await ada.api.profile.put({ displayName: 'Ада', rev: p.rev, settings: { ...p.settings, settings: { ...p.settings.settings, 'pref:accent': { value: '"azure"', at: Date.now() + 1000 } } } });
    await syncProfile();
    expect([prefs.getPref('accent', ''), prefs.getPref('theme', '')]).toEqual(['azure', 'parchment']);
    const rev = (await ada.api.profile.get()).rev;
    await syncProfile();
    expect((await ada.api.profile.get()).rev).toBe(rev);
  });
});
