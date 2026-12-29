// @vitest-environment node
// Справжній сервер по справжньому HTTP: вхід, права, обмін, обриви, перезапуски, копії.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { damaged } from '../server/src/db';
import { inviteLink, readInvite } from '../src/lib/online/invites';
import { TestServer, PASS, type Client } from './support/server';
import { Service } from '../server/src/service';
import { pendingOf, syncUniverse, type Replica } from '../src/lib/online/sync';
import type { Entity } from '../src/lib/model';
import { maxVV } from '../src/lib/merge';

let s: TestServer;
beforeEach(async () => { s = await new TestServer().start(); });
afterEach(() => s.end());
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.code || e.message);

const ent = (id: string, d: string, f: Record<string, unknown> = {}, n = 1): Entity => ({ id, kind: 'character', name: id, bio: '', u: n, c: 1, vv: { [d]: n }, ...f }) as unknown as Entity;
type R = Replica & { map: Map<string, Entity>; f: Map<string, any>; edit(id: string, f: Record<string, unknown>): void; saved: { cursor: number; epoch: string; known: [string, any][] } };
function replica(d: string, items: Entity[] = []): R {
  const map = new Map(items.map((e) => [e.id, e])), f = new Map<string, any>();
  const r: R = {
    map, f, epoch: '', cursor: 0, known: new Map(), saved: { cursor: 0, epoch: '', known: [] },
    get: (id) => map.get(id), all: () => [...map.values()], put: (e) => void map.set(e.id, e),
    merge: (e) => void map.set(e.id, { ...e, vv: { ...e.vv, [d]: (e.vv[d] || 0) + 1 } }),
    edit: (id, x) => { const e = map.get(id)!; map.set(id, { ...e, ...x, u: e.u + 1, vv: { ...e.vv, [d]: (e.vv[d] || 0) + 1 } }); },
    async save() { r.saved = structuredClone({ cursor: r.cursor, epoch: r.epoch, known: [...r.known] }); },
    held: () => new Set(), read: (e) => e,
    files: (e) => (e.portraitId ? [String(e.portraitId)] : []), hasFile: (i) => f.has(i), async readFile(i) { return f.get(i) ?? null; }, async writeFile(i, x) { f.set(i, x); },
  };
  return r;
}
/** Програму закрили: у пам'яті лишається тільки те, що збережено. */
const reopen = (r: R, d: string) => { const n = replica(d, [...r.map.values()]); n.cursor = r.saved.cursor; n.epoch = r.saved.epoch; n.known = new Map(r.saved.known); r.f.forEach((v, k) => n.f.set(k, v)); return n; };
const go = (c: Client, r: R, uid = 'w001') => syncUniverse(c.api, uid, r);

describe('вхід', () => {
  it('власник — лише з кодом із журналу; без запрошення не зареєструватися', async () => {
    const x = s.client('dx');
    expect((await x.api.version()).setup).toBe(true);
    expect(await code(x.enter('/v1/setup', { code: 'AAAA-AAAA-AAAA-AAAA', login: 'Чужий', password: PASS }))).toBe('unauthorized');
    const a = await s.owner();
    expect(a.user).toMatchObject({ login: 'Ада', owner: true, canInvite: true });
    expect(s.s.setupCode()).toBeNull();
    expect((await x.api.version()).setup).toBe(false);
    expect(await code(x.enter('/v1/setup', { code: 'AAAA-AAAA-AAAA-AAAA', login: 'Чужий', password: PASS }))).toBe('forbidden');
    expect(await code(x.enter('/v1/auth/register', { login: 'Чужий', password: PASS }))).toBe('not-found');
    expect(await code(x.enter('/v1/auth/register', { invite: 'ABCD-EFGH-JKMN-PQRS', login: 'Чужий', password: PASS }))).toBe('not-found');
    expect(await code(x.api.universes.list())).toBe('unauthorized');
  });
  it('паролі й коди в базі лише хешовані; слабкий пароль і зайнятий логін відхилено', async () => {
    const a = await s.owner(), { code: invite } = await a.api.invites.create({ universe: null, role: 'viewer', hours: 1, maxUses: 3, forLogin: null });
    expect(await code(s.client('d2').enter('/v1/auth/register', { invite, login: 'Бор', password: 'короткий' }))).toBe('invalid');
    expect(await code(s.client('d2').enter('/v1/auth/register', { invite, login: ' АДА ', password: PASS }))).toBe('conflict');
    s.s.c.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const file = fs.readFileSync(s.s.file).toString('latin1');
    for (const secret of [PASS, a.recovery, a.recovery.replace(/-/g, ''), a.access, a.refresh, invite, invite.replace(/-/g, '')]) expect(file.includes(Buffer.from(secret).toString('latin1'))).toBe(false);
  });
  it('перебір паролів зупиняється, а інші люди входять далі', async () => {
    const a = await s.owner(); await s.guest(a, 'Бор', 'd2');
    for (let i = 0; i < 5; i++) expect(await code(s.client('dz').login('Ада', 'неправильний-пароль'))).toBe('unauthorized');
    expect(await code(s.client('dz').login('Ада'))).toBe('rate-limited');
    expect(await code(s.client('d2').login('Бор'))).toBe('ok');
    s.s.now = () => Date.now() + 20 * 60_000;
    expect(await code(s.client('dz').login('Ада'))).toBe('ok');
  });
  it('жетони: оновлення, втрачена відповідь, викрадений жетон, строк дії', async () => {
    const a = await s.owner(), first = a.refresh;
    // Відповідь на оновлення загубилася: старий жетон ще діє.
    a.cut = (_m, p) => p.endsWith('/refresh');
    expect(await code(a.renew())).toBe('unavailable');
    await a.renew();
    expect((await a.api.me()).login).toBe('Ада');
    // Новим уже скористалися, тож старий — ознака викрадення: сеанс закрито.
    const thief = s.client('d1'); thief.refresh = first;
    expect(await code(thief.renew())).toBe('unauthorized');
    await a.login('Ада');
    const stolen = a.refresh; await a.renew(); await a.api.me();
    const t2 = s.client('d1'); t2.refresh = stolen; expect(await code(t2.renew())).toBe('unauthorized');
    expect(await code(a.api.me())).toBe('unauthorized');
    await a.login('Ада');
    s.s.now = () => Date.now() + 16 * 60_000;
    a.calls = []; await a.api.me(); expect(a.calls).toEqual(['GET /v1/auth/me', 'POST /v1/auth/refresh', 'GET /v1/auth/me']);
    s.s.now = () => Date.now() + 200 * 86_400_000; expect(await code(a.api.me())).toBe('unauthorized');
  });
  it('пристрої від’єднуються окремо; пароль відновлюється кодом, свій або від власника', async () => {
    const a = await s.owner('d1'), a2 = await s.client('d2').login('Ада'), b = await s.guest(a, 'Бор', 'd3');
    expect((await a.api.devices.list()).map((d) => [d.id, d.current]).sort()).toEqual([['d1', true], ['d2', false]]);
    await a.api.devices.revoke('d2');
    expect(await code(a2.api.me())).toBe('unauthorized');
    expect(await code(a.api.me())).toBe('ok');
    expect(await code(b.api.admin.resetUser(a.user.id))).toBe('forbidden');
    const reset = await a.api.admin.resetUser(b.user.id);
    const r = await s.client('d3').raw('POST', '/v1/auth/recover', { login: 'Бор', code: reset.code.toLowerCase(), password: 'новий-пароль-бора' });
    expect(r.status).toBe(200);
    expect(await code(b.api.me())).toBe('unauthorized');
    expect((await s.client('d3').raw('POST', '/v1/auth/recover', { login: 'Бор', code: reset.code, password: 'ще-один-пароль-1' })).status).toBe(401);
    expect(await code(b.login('Бор', 'новий-пароль-бора'))).toBe('ok');
    expect((await s.client('d3').raw('POST', '/v1/auth/recover', { login: 'Бор', code: r.body.recovery, password: PASS })).status).toBe(200);
    expect(await code(a.api.changePassword('не-той-пароль', 'x'.repeat(12)))).toBe('invalid');
  });
});

describe('права перевіряє сервер', () => {
  it('чужого всесвіту не видно, ролі діють, доступ відкликається одразу', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); await a.api.universes.create('w002', 'Таємний');
    await a.api.sync.push('w001', [{ entity: ent('c1', 'd1') }]);
    const ed = await s.guest(a, 'Редактор', 'd2', 'w001', 'editor'), vi = await s.guest(a, 'Глядач', 'd3', 'w001', 'viewer'), ad = await s.guest(a, 'Адмін', 'd4', 'w001', 'admin'), out = await s.guest(a, 'Сторонній', 'd5');
    expect((await ed.api.universes.list()).map((x) => x.universe.uid)).toEqual(['w001']);
    for (const f of [out.api.sync.pull('w001', 0, 9), out.api.members.list('w001'), out.api.sync.history('w001', null, 0, 9), out.api.sync.version('w001', 'c1', 1), out.api.attachments.missing('w001', ['a']), out.api.sync.push('w001', []), ed.api.sync.pull('w002', 0, 9), out.api.sync.head('w999')].map(code)) expect(await f).toBe('not-found');
    expect(await code(vi.api.sync.pull('w001', 0, 9))).toBe('ok');
    expect(await code(vi.api.sync.push('w001', [{ entity: ent('c2', 'd3') }]))).toBe('forbidden');
    expect(await code(vi.api.attachments.put('w001', 'a1', { mime: 'image/png', name: '', data: 'AAAA' }))).toBe('forbidden');
    expect(await code(ed.api.members.set('w001', ed.user.id, 'owner'))).toBe('forbidden');
    expect(await code(ad.api.members.set('w001', a.user.id, 'viewer'))).toBe('forbidden');
    expect(await code(ad.api.members.set('w001', vi.user.id, 'editor'))).toBe('ok');
    expect(await code(vi.api.sync.push('w001', [{ entity: ent('c2', 'd3') }]))).toBe('ok');
    expect(await code(ad.api.universes.remove('w001'))).toBe('forbidden');
    expect(await code(a.api.members.set('w001', a.user.id, 'editor'))).toBe('conflict');
    await a.api.members.remove('w001', ed.user.id);
    expect(await code(ed.api.sync.pull('w001', 0, 9))).toBe('not-found');
    await a.api.admin.setUser(vi.user.id, { status: 'suspended' });
    expect(await code(vi.api.me())).toBe('unauthorized'); expect(await code(vi.login('Глядач'))).toBe('forbidden');
    expect(await code(ed.api.admin.users())).toBe('forbidden'); expect(await code(ed.api.admin.backups())).toBe('forbidden');
    await a.api.universes.remove('w001'); expect(await code(ad.api.sync.pull('w001', 0, 9))).toBe('not-found');
    await a.api.universes.restore('w001'); expect(await code(ad.api.sync.pull('w001', 0, 9))).toBe('ok');
  });
  it('запрошує власник сервера; інші — лише з його дозволу', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ');
    const ad = await s.guest(a, 'Адмін', 'd2', 'w001', 'admin'), c = await s.guest(a, 'Віра', 'd3');
    const inv = (o = {}) => ({ universe: 'w001', role: 'editor' as const, hours: 1, maxUses: 1, forLogin: null, ...o });
    expect(await code(ad.api.invites.create(inv()))).toBe('forbidden');
    await a.api.admin.setUser(ad.user.id, { canInvite: true });
    expect(await code(ad.api.invites.create(inv({ role: 'admin' })))).toBe('forbidden');
    expect(await code(a.api.invites.create(inv({ role: 'owner' })))).toBe('forbidden');
    expect(await code(a.api.invites.create(inv({ hours: 9999 })))).toBe('invalid');
    const one = await ad.api.invites.create(inv({ forLogin: 'віра' }));
    expect(await c.api.invites.preview(one.code)).toEqual({ universe: 'w001', name: 'Світ', role: 'editor', from: 'Адмін' });
    expect(await code(a.api.invites.accept(one.code))).toBe('forbidden');
    expect((await c.api.invites.accept(one.code.toLowerCase().replace(/-/g, ' '))).role).toBe('editor');
    expect((await c.api.invites.accept(one.code)).role).toBe('editor');
    const two = await a.api.invites.create(inv()); await a.api.invites.revoke(two.invite.id);
    expect(await code(s.client('d9').enter('/v1/auth/register', { invite: two.code, login: 'Гнат', password: PASS }))).toBe('expired');
    const three = await a.api.invites.create(inv()); s.s.now = () => Date.now() + 2 * 3_600_000;
    expect(await code(s.client('d9').enter('/v1/auth/register', { invite: three.code, login: 'Гнат', password: PASS }))).toBe('expired');
  });
  it('зіпсовані та ворожі запити відхиляються', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ');
    const bad = (e: any) => code(a.api.sync.push('w001', [{ entity: e }]));
    for (const e of [null, {}, ent('../x', 'd1'), { ...ent('c1', 'd1'), vv: {} }, { ...ent('c1', 'd1'), vv: { d1: -1 } }, { ...ent('c1', 'd1'), vv: { d1: 1e12 } }, { ...ent('c1', 'd1'), kind: 'DROP TABLE' }, ent('c1', 'd1', { bio: 'я'.repeat(5e6) })]) expect(await bad(e)).toBe('invalid');
    expect(await code(a.api.universes.create('legacy', 'x'))).toBe('invalid'); expect(await code(a.api.universes.create("w'; --", 'x'))).toBe('invalid');
    expect(await code(a.api.attachments.put('w001', 'a1', { mime: 'text/html', name: '', data: 'AAAA' }))).toBe('invalid');
    expect((await a.raw('GET', '/v1/admin/backups/..%2Fedir-server.db')).status).toBe(404); expect((await a.raw('GET', '/v1/%E0%A4%A')).status).toBeGreaterThanOrEqual(400);
    expect((await a.raw('GET', '/v1/version', undefined, { origin: 'https://evil.example' })).status).toBe(403);
    const r = await fetch(`http://127.0.0.1:${s.port}/v1/auth/login`, { method: 'POST', body: '{зламано' }); expect(r.status).toBe(400);
    expect(await code(a.api.me())).toBe('ok');
  });
});

describe('обмін', () => {
  it('чотири людини: усе сходиться, повтор нічого не дублює', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ');
    const people = [a, await s.guest(a, 'Бор', 'd2', 'w001'), await s.guest(a, 'Віра', 'd3', 'w001'), await s.guest(a, 'Гнат', 'd4', 'w001')];
    const rs = people.map((p, i) => replica(p.device, i ? [] : Array.from({ length: 450 }, (_, n) => ent(`c${n}`, 'd1'))));
    expect((await go(a, rs[0])).pushed).toBe(450);
    for (let i = 1; i < 4; i++) expect((await go(people[i], rs[i])).pulled).toBe(450);
    rs.forEach((r, i) => { r.put(ent(`new${i}`, people[i].device)); r.edit(`c${i}`, { name: `від ${i}` }); r.edit(`c${100 + i}`, { del: 5 }); });
    for (let round = 0; round < 2; round++) for (let i = 0; i < 4; i++) await go(people[i], rs[i]);
    const view = (r: R) => JSON.stringify([...r.map.values()].map((e) => [e.id, e.name, !!e.del]).sort());
    expect(new Set(rs.map(view)).size).toBe(1);
    expect(rs[3].map.size).toBe(454); expect(rs[2].map.get('c101')!.del).toBe(5);
    const { head } = await a.api.sync.head('w001');
    await a.api.sync.push('w001', [...rs[0].map.values()].slice(0, 300).map((entity) => ({ entity })));
    expect((await a.api.sync.head('w001')).head).toBe(head);
    expect(pendingOf(rs[1])).toEqual([]);
  });
  it('різні поля об’єднуються, те саме поле — конфлікт із двома версіями, після рішення сходиться', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); const b = await s.guest(a, 'Бор', 'd2', 'w001');
    const x = replica('d1', [ent('c1', 'd1', { bio: 'б', notes: 'н', placeIds: ['p1', 'p2'] })]), y = replica('d2');
    await go(a, x); await go(b, y);
    x.edit('c1', { bio: 'біографія Ади', placeIds: ['p1', 'p2', 'p3'] }); y.edit('c1', { notes: 'нотатка Бора', placeIds: ['p2'] });
    await go(a, x); expect(await go(b, y)).toMatchObject({ merged: 1, conflicts: [] }); await go(a, x);
    for (const r of [x, y]) expect(r.map.get('c1')).toMatchObject({ bio: 'біографія Ади', notes: 'нотатка Бора', placeIds: ['p2', 'p3'] });
    // Предок відомий і після власного надсилання, без повторного отримання.
    x.edit('c1', { bio: 'ще' }); y.edit('c1', { name: 'Нове ім’я' }); await go(b, y); expect((await go(a, x)).merged).toBe(1); await go(b, y);
    expect(y.map.get('c1')).toMatchObject({ bio: 'ще', name: 'Нове ім’я' });
    x.edit('c1', { bio: 'версія Ади' }); y.edit('c1', { bio: 'версія Бора' });
    await go(a, x); const r = await go(b, y);
    expect(r.conflicts.map((c) => c.server.bio)).toEqual(['версія Ади']); expect(y.map.get('c1')!.bio).toBe('версія Бора'); expect(x.map.get('c1')!.bio).toBe('версія Ади');
    expect((await go(b, y)).conflicts).toHaveLength(1); expect((await a.api.sync.pull('w001', 0, 9)).changes[0].entity.bio).toBe('версія Ади');
    y.merge({ ...y.map.get('c1')!, bio: 'разом', vv: maxVV(y.map.get('c1')!.vv, r.conflicts[0].server.vv) });
    expect((await go(b, y)).conflicts).toEqual([]); await go(a, x); expect(x.map.get('c1')!.bio).toBe('разом');
    // Один прибрав у кошик, другий правив: вирішує людина.
    x.edit('c1', { del: 9 }); y.edit('c1', { bio: 'правка' }); await go(a, x); expect((await go(b, y)).conflicts).toHaveLength(1);
    // Зв'язки не склеюються з половин.
    x.put(ent('k1', 'd1', { kind: 'kin', nature: '', notes: '' })); await go(a, x); await go(b, y);
    x.edit('k1', { nature: 'Рідні' }); y.edit('k1', { notes: 'н' }); await go(a, x); expect((await go(b, y)).conflicts.map((c) => c.id)).toContain('k1');
  });
  it('обрив після прийняття, вимкнений сервер, закрита програма: нічого не губиться й не подвоюється', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); const b = await s.guest(a, 'Бор', 'd2', 'w001');
    let x = replica('d1', Array.from({ length: 300 }, (_, i) => ent(`c${i}`, 'd1')));
    a.cut = (m, p) => m === 'POST' && p.endsWith('/changes');
    expect(await code(go(a, x))).toBe('unavailable');
    const { head } = await a.api.sync.head('w001'); expect(head).toBe(200);
    x = reopen(x, 'd1');
    expect(pendingOf(x)).toHaveLength(300);
    await s.stop();
    x.edit('c5', { name: 'без сервера' }); expect(await code(go(a, x))).toBe('unavailable'); x = reopen(x, 'd1');
    await s.up();
    await go(a, x); expect(pendingOf(x)).toEqual([]);
    expect((await a.api.sync.head('w001')).head).toBe(301);
    const y = replica('d2'); b.cut = (_m, p) => p.includes('/changes?') && !p.includes('since=0');
    expect(await code(go(b, y))).toBe('unavailable'); expect(y.saved.cursor).toBeGreaterThan(0);
    const y2 = reopen(y, 'd2'); await go(b, y2);
    expect(y2.map.size).toBe(300); expect(y2.map.get('c5')!.name).toBe('без сервера');
  });
  it('зображення: спершу файл, потім запис; обрив не лишає запису без портрета', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); const b = await s.guest(a, 'Бор', 'd2', 'w001');
    const x = replica('d1', [ent('c1', 'd1', { portraitId: 'a1' }), ent('c2', 'd1', { portraitId: 'зниклий'.length ? 'a9' : '' })]); x.f.set('a1', { mime: 'image/png', name: 'п.png', data: Buffer.from('картинка').toString('base64') });
    a.cut = (m, p) => m === 'PUT' && p.includes('/attachments/');
    expect(await code(go(a, x))).toBe('unavailable'); expect((await a.api.sync.head('w001')).head).toBe(0);
    expect(await go(a, x)).toMatchObject({ pushed: 2, lost: 1 });
    const y = replica('d2'); b.cut = (m, p) => m === 'GET' && p.includes('/attachments/a1');
    expect(await code(go(b, y))).toBe('unavailable'); expect(y.map.size).toBe(0);
    await go(b, y); expect(y.f.get('a1')).toEqual(x.f.get('a1'));
  });
  it('стерте назавжди зникає з сервера разом із версіями; журнал каже, хто й коли', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); const b = await s.guest(a, 'Бор', 'd2', 'w001');
    const x = replica('d1', [ent('c1', 'd1', { bio: 'таємниця-1' })]), y = replica('d2'); await go(a, x); await go(b, y);
    y.edit('c1', { bio: 'таємниця-2' }); await go(b, y);
    expect((await a.api.sync.history('w001', 'c1', 0, 9)).map((h) => [h.action, h.by, h.device])).toEqual([['update', 'Бор', 'Комп’ютер d2'], ['create', 'Ада', 'Комп’ютер d1']]);
    expect((await a.api.sync.version('w001', 'c1', 1))!.bio).toBe('таємниця-1');
    await go(a, x); const e = x.map.get('c1')!; x.map.set('c1', { id: 'c1', kind: 'character', u: 9, c: 1, purged: true, vv: { ...e.vv, d1: 5 } } as any); await go(a, x); await go(b, y);
    expect(y.map.get('c1')).toMatchObject({ purged: true });
    expect(await a.api.sync.version('w001', 'c1', 1)).toBeNull();
    s.s.c.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)'); expect(fs.readFileSync(s.s.file).includes(Buffer.from('таємниця'))).toBe(false);
  });
});

describe('надійність', () => {
  it('аварійне вимкнення: сервер піднімається з тими самими даними й сеансами', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); await a.api.sync.push('w001', [{ entity: ent('c1', 'd1') }]);
    s.http.closeAllConnections(); await new Promise((r) => s.http.close(r)); // базу не закрито, як після kill -9
    await s.up(); expect((await a.api.sync.pull('w001', 0, 9)).changes).toHaveLength(1);
  });
  it('копія: щоденна, перевірена, стара не зникає раніше за нову', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ');
    expect(s.s.daily()).toMatchObject({ reason: 'daily' }); expect(s.s.daily()).toBeNull();
    let t = Date.now(); s.s.now = () => (t += 86_400_000); for (let i = 0; i < 20; i++) s.s.daily();
    const last = t; s.s.now = () => last;
    expect((await s.client('d1').login('Ада').then((c) => c.api.admin.backups())).filter((b) => b.reason === 'daily')).toHaveLength(14);
  });
  it('відновлення з копії: програми самі повертають те, чого в копії не було', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); const b = await s.guest(a, 'Бор', 'd2', 'w001');
    const x = replica('d1', [ent('c1', 'd1')]), y = replica('d2'); await go(a, x); await go(b, y);
    const copy = await a.api.admin.backup();
    x.edit('c1', { name: 'після копії' }); x.put(ent('c2', 'd1')); await go(a, x); await go(b, y);
    const before = (await a.api.version()).epoch;
    await a.api.admin.restore(copy.name);
    expect((await a.api.version()).epoch).not.toBe(before);
    expect((await a.api.sync.pull('w001', 0, 9)).changes.map((c) => c.entity.name)).toEqual(['c1']);
    await go(b, y); const z = replica('d9'); await go(a, z);
    expect(z.map.get('c1')!.name).toBe('після копії'); expect(z.map.has('c2')).toBe(true);
    expect((await a.api.admin.backups()).map((k) => k.reason)).toContain('before-restore');
  });
  it('пошкоджена база: відкладена поруч, піднято останню справну копію', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); await a.api.sync.push('w001', Array.from({ length: 200 }, (_, i) => ({ entity: ent(`c${i}`, 'd1', { bio: 'текст '.repeat(200) }) })));
    s.s.backup('manual'); await s.stop();
    const h = fs.openSync(s.s.file, 'r+'); fs.writeSync(h, Buffer.alloc(200_000, 7), 0, 200_000, 8192); fs.closeSync(h);
    const err = console.error; console.error = () => {}; await s.up(); console.error = err;
    await a.login('Ада'); expect((await a.api.sync.pull('w001', 0, 500)).changes).toHaveLength(200);
    expect((await a.api.admin.status()).recovered).toMatchObject({ from: expect.stringContaining('manual') });
    expect(fs.readdirSync(s.dir).some((f) => f.includes('.broken-'))).toBe(true);
  });
  it('зайнята або недоступна база — не пошкодження: копія її не замінює', () => {
    expect(damaged(Object.assign(new Error('database is locked'), { errcode: 5 }))).toBe(false);
    expect(damaged(Object.assign(new Error('database or disk is full'), { errcode: 13 }))).toBe(false);
    expect(damaged(Object.assign(new Error('database disk image is malformed'), { errcode: 11 }))).toBe(true);
    expect(damaged(Object.assign(new Error('file is not a database'), { errcode: 26 }))).toBe(true);
  });
  it('сервер, відкритий в інтернет: чужі спроби не замикають вхід справжній людині, дорогі запити обмежено', async () => {
    const s = await new TestServer().start(), ada = await s.owner();
    const from = (ip: string) => ({ 'x-forwarded-for': `1.1.1.1, ${ip}` }), body = (password: string) => ({ login: 'Ада', password, device: { id: 'd9', name: 'x', platform: 'windows', appVersion: '1' } });
    const stranger = s.client('d8');
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await stranger.raw('POST', '/v1/auth/login', body('хибний-пароль'), from('6.6.6.6'))).status);
    expect(codes).toEqual([401, 401, 401, 401, 401, 429, 429]);
    expect((await stranger.raw('POST', '/v1/auth/login', body(PASS), from('7.7.7.7'))).status).toBe(200);
    // Різні логіни з однієї адреси: перевірка пароля дорога, тож і їхня кількість обмежена.
    const many: number[] = [];
    for (let i = 0; i < 24; i++) many.push((await stranger.raw('POST', '/v1/auth/login', { ...body('хибний-пароль'), login: `хтось${i}` }, from('8.8.8.8'))).status);
    expect(many.filter((x) => x === 429).length).toBe(4);
    // Великий запит без входу відкидається, з входом — ні.
    const big = { code: 'x'.repeat(100_000) };
    expect((await stranger.raw('POST', '/v1/invites/preview', big)).body.message).toBe('Запит завеликий.');
    expect((await ada.raw('POST', '/v1/invites/preview', big)).status).toBe(404);
    await s.end();
  }, 30_000);
  it('публічна адреса: лише https і лише від власника; потрапляє в запрошення одним рядком', async () => {
    const s = await new TestServer().start(), ada = await s.owner(), bor = await s.guest(ada, 'Бор', 'd2');
    for (const x of ['http://edir.ts.net:8443', 'https://a.b/x', 'ftp://a', 'https://u:p@a.b']) await expect(ada.api.admin.setPublic(x)).rejects.toMatchObject({ code: 'invalid' });
    await expect(bor.api.admin.setPublic('https://evil.example')).rejects.toMatchObject({ code: 'forbidden' });
    await ada.api.admin.setPublic('https://edir.tail1.ts.net:8443/');
    expect((await bor.api.version()).publicAddress).toBe('https://edir.tail1.ts.net:8443');
    const { code } = await ada.api.invites.create({ universe: null, role: 'viewer', hours: 1, maxUses: 1, forLogin: null });
    const link = inviteLink('https://edir.tail1.ts.net:8443/', code);
    expect(readInvite(`Привіт!\n\n${link}\n\nДіє до завтра.`)).toEqual({ address: 'https://edir.tail1.ts.net:8443', code });
    expect(readInvite('https://edir.tail1.ts.net:8443')).toBeNull();
    await ada.api.admin.setPublic(null);
    expect((await ada.api.version()).publicAddress).toBeNull();
    await s.end();
  });
  it('новий телефон: порожній сервер приймає копію за кодом налаштування', async () => {
    const a = await s.owner(); await a.api.universes.create('w001', 'Світ'); const b = await a.api.admin.backup();
    const file = fs.readFileSync(path.join(s.dir, 'backups', b.name)); const n = await new TestServer().start();
    try {
      const put = (c: string, body: Buffer) => fetch(`http://127.0.0.1:${n.port}/v1/setup/restore`, { method: 'POST', headers: { 'x-setup-code': c }, body: new Uint8Array(body) });
      const setup = n.s.setupCode()!;
      expect((await put('XXXX', file)).status).toBe(401); expect((await put(setup, Buffer.from('сміття'))).status).toBe(400);
      expect((await put(setup, file)).status).toBe(200);
      const c = await n.client('d7').login('Ада'); expect((await c.api.universes.list()).map((u) => u.universe.name)).toEqual(['Світ']);
      expect((await put(setup, file)).status).toBe(403);
    } finally { await n.end(); }
  });
  it('новіша база старому серверу не дається', async () => {
    s.s.c.exec('PRAGMA user_version = 99'); await s.stop(); expect(() => new Service(s.dir)).toThrow('новішим сервером'); expect(fs.readdirSync(s.dir).some((f) => f.includes('broken'))).toBe(false); s.s = new Service(fs.mkdtempSync(`${s.dir}/x`)); await s.start();
  });
});
