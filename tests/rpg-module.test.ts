// @vitest-environment jsdom
// Zerra RPG усередині програми: реєстр, дані, журнал, зв'язки, хронологія, файли, копії, різні всесвіти, сумісність.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const opened: { flush(): Promise<void> }[] = [];
async function app(version = '1.8.0', on = true) {
  vi.resetModules();
  const store = await import('../src/lib/store'); await store.boot(); opened.push(store);
  const prefs = await import('../src/lib/prefs'), backend = (await import('../src/lib/backend')).backend; prefs.loadPrefs(await backend.settings.all(), 'legacy');
  const reg = await import('../src/lib/modules/registry'), { BUILTIN } = await import('../src/modules'); BUILTIN.forEach((p) => reg.register(p)); await reg.loadRegistry(version);
  if (on && !reg.installedOf('zerra.rpg')) { await reg.install('zerra.rpg', BUILTIN[0].manifest.permissions); await reg.activate('zerra.rpg'); }
  const { hostFor } = await import('../src/lib/modules/host'), host = hostFor('zerra.rpg'), data = await import('../src/modules/rpg/data');
  if (on) await data.attach(host);
  return { store, prefs, backend, reg, host, data, io: await import('../src/modules/rpg/io'), files: await import('../src/modules/rpg/files'), create: await import('../src/modules/rpg/rules/create'), act: await import('../src/modules/rpg/rules/actions'), demo: await import('../src/modules/rpg/demo'), find: await import('../src/lib/modules/find'), ref: await import('../src/lib/entityRef'), model: await import('../src/modules/rpg/model') };
}
type D = Awaited<ReturnType<typeof app>>;
const hero = (d: D, name = 'Ада') => d.data.create('heroes', { ...d.demo.demoHero(), demo: false, name });
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
beforeEach(() => localStorage.clear());

describe('модуль у системі доповнень', () => {
  it('книга, встановлення, увімкнення, вимкнення; дані цілі й повертаються', async () => {
    const d = await app('1.8.0', false), { books, opens } = await import('../src/lib/modules/catalog');
    const book = () => books().find((b) => b.id === 'zerra.rpg')!;
    expect([book().status, book().cover, book().name, books().some((b) => b.id === 'tabletop')]).toEqual(['available', 'wine', 'Zerra RPG — Character Manager', false]); expect(book().about).toContain('RPG-сесій у всесвіті Зерри');
    await d.reg.install('zerra.rpg', ['library:read', 'library:write']); await d.reg.activate('zerra.rpg'); await d.data.attach(d.host); expect([book().status, opens(book()), book().view]).toEqual(['active', true, 'home']);
    const id = await hero(d), was = JSON.stringify(d.data.find('heroes', id)!.data);
    d.reg.deactivate('zerra.rpg'); expect(await d.host.call('data.list', { collection: 'heroes' }).catch((e) => e.code)).toBe('inactive'); expect(d.find.findInModules('Ада')).toEqual([]); expect(d.store.get(id)).not.toBeNull();
    await d.reg.activate('zerra.rpg'); await d.data.refresh(); expect(JSON.stringify(d.data.find('heroes', id)!.data)).toBe(was);
    await d.reg.remove('zerra.rpg'); expect(d.reg.orphans()).toEqual([{ id: 'zerra.rpg', count: 1 }]); await d.reg.install('zerra.rpg', ['library:read', 'library:write']); await d.reg.activate('zerra.rpg'); await d.data.refresh(); expect(d.data.find('heroes', id)!.name).toBe('Ада');
  });
  it('стара програма модуля не вмикає, інше доповнення працює поруч', async () => {
    const d = await app('1.7.1', false); await expect(d.reg.install('zerra.rpg', ['library:read', 'library:write'])).rejects.toThrow('^1.8.0');
    const e = await app(); const { journal } = await import('./support/sampleModules'); e.reg.register({ manifest: journal(), views: { main: () => null } }); await e.reg.install('probe.journal', journal().permissions as any); await e.reg.activate('probe.journal');
    const { hostFor } = await import('../src/lib/modules/host'), other = hostFor('probe.journal'), mine = await hero(e); const { id } = await other.call('data.put', { collection: 'heroes', name: 'Чужий', data: { x: 1 } }); await e.data.refresh();
    expect(e.data.all('heroes').map((x) => x.id)).toEqual([mine]); expect(await other.call('data.get', { id: mine }).catch((x) => x.code)).toBe('not-found'); expect((await other.call('data.list', { collection: 'heroes' })).map((x: any) => x.id)).toEqual([id]);
  });
  it('перегляд без права правити: нічого не записується', async () => { const d = await app(), id = await hero(d); d.store.universe.role = 'viewer'; await d.data.refresh(); expect(d.data.canEdit()).toBe(false); const was = d.store.get(id)!.u; expect(await d.data.act([{ id, done: d.act.gainXp(d.data.find('heroes', id)!.data, 100) }])).toBe(false); expect(d.store.get(id)!.u).toBe(was); d.store.universe.role = 'owner'; });
});

describe('дії, журнал, скасування', () => {
  it('лист і журнал записуються разом; скасування повертає обидва', async () => {
    const d = await app(), id = await hero(d), h = () => d.data.find('heroes', id)!.data, was = JSON.stringify(h());
    await d.data.act([{ id, done: d.act.takeDamage(h(), [{ type: 'slash', amount: 12 }]) }]); await d.data.act([{ id, done: d.act.gainXp(h(), 600, 'перемога') }]); expect([h().hp, h().xp.total, d.data.entries({ hero: id }).map((e) => e.kind)]).toEqual([18, 600, expect.arrayContaining(['fight', 'xp', 'growth'])]);
    expect(d.data.all('journal').length).toBe(1); expect(await d.data.undo(id)).toBe(true); expect([h().xp.total, h().hp, d.data.entries({ hero: id }).length]).toEqual([0, 18, 1]); await d.data.undo(id); expect(JSON.stringify(h())).toBe(was); expect(await d.data.undo(id)).toBe(false);
    await d.data.act([{ id, done: d.act.gainXp(h(), 10) }]); await d.data.save('heroes', id, { ...h(), notes: 'після' }); expect(await d.data.undo(id)).toBe(false); expect(h().notes).toBe('після');
  });
  it('передавання предмета: обидва листи або жоден', async () => {
    const d = await app(), a = await hero(d, 'Ада'), b = await hero(d, 'Бор'), h = (x: string) => d.data.find('heroes', x)!.data, item = h(a).items.find((i) => i.name === 'Мотузка')!, r = d.act.give(h(a), h(b), item.id, 1);
    await d.data.act([{ id: a, done: r.from }, { id: b, done: r.to }]); expect([h(a).items.some((i) => i.name === 'Мотузка'), h(b).items.filter((i) => i.name === 'Мотузка').reduce((n, i) => n + i.qty, 0)]).toEqual([false, 2]);
    const count = d.store.list('mod').length; expect(await d.host.call('data.batch', { puts: [{ collection: 'items', name: 'x', data: {} }, { id: 'немає', data: {} }] }).catch((e) => e.code)).toMatch('not-found'); expect(d.store.list('mod').length).toBe(count);
  });
  it('зміна шаблону предмета чи картки закляття не чіпає персонажа', async () => {
    const d = await app(), id = await hero(d), item = d.create.blankItem('weapon'); item.name = 'Клинок'; const t = await d.data.create('items', item), h = () => d.data.find('heroes', id)!.data; await d.data.act([{ id, done: d.act.addItem(h(), d.data.find('items', t)!.data) }]);
    await d.data.save('items', t, { ...d.data.find('items', t)!.data, name: 'Інший' }); expect(h().items.at(-1)!.name).toBe('Клинок'); const own = h().items.at(-1)!; await d.data.save('heroes', id, { ...h(), items: h().items.map((i) => (i.id === own.id ? { ...i, name: 'Мій' } : i)) }); expect(d.data.find('items', t)!.name).toBe('Інший');
  });
  it('журнал кампанії та сторінки по 120 записів', async () => { const d = await app(), id = await hero(d), c = await d.data.create('campaigns', { ...d.demo.demoCampaign([id]), demo: false }); await d.data.note({ hero: id, campaign: d.data.campaignOf(id), lines: Array.from({ length: 100 }, (_, i) => ({ kind: 'note' as const, text: `${i}` })) }); await d.data.note({ hero: id, campaign: c, lines: Array.from({ length: 50 }, () => ({ kind: 'note' as const, text: 'ще' })) }); expect([d.data.campaignOf(id), d.data.entries({ campaign: c }).length, d.data.all('journal').length]).toEqual([c, 150, 2]); });
});

describe('зв’язки з усесвітом', () => {
  it('біографія та лист незалежні; зв’язок видно з обох боків і в пошуку', async () => {
    const d = await app(), c = d.store.create('character', { name: 'Ада Леонкур', bio: 'Народилася в Аркені.' }), links = [['people', 'Птеруси'], ['god', 'Азар'], ['religion', 'Попіл'], ['place', 'Аркен'], ['state', 'Вель'], ['org', 'Гільдія'], ['dynasty', 'Леонкури']].map(([kind, name]) => ({ kind: kind as any, id: d.store.create(kind as any, { name }), name }));
    const id = await hero(d); await d.data.save('heroes', id, { ...d.data.find('heroes', id)!.data, links: [{ kind: 'character', id: c, name: 'Ада Леонкур' }, ...links] });
    for (const l of [{ id: c }, ...links]) expect(d.find.linkedFromModules(l.id).map((x) => x.route), l.id).toEqual([`mod-zerra.rpg-heroes-${id}`]);
    expect(d.find.findInModules('ад').map((x) => x.label)).toEqual(['Персонаж гри']);
    const bio = JSON.stringify(d.store.get(c)); await d.data.act([{ id, done: d.act.gainXp(d.data.find('heroes', id)!.data, 100) }]); expect(JSON.stringify(d.store.get(c))).toBe(bio);
    d.store.patch(c, { name: 'Ада Нова', bio: 'інша' }); await d.data.refresh(); expect(d.data.find('heroes', id)!.name).toBe('Ада'); d.store.trash(c); d.store.purge(c); await d.data.refresh(); expect(d.data.find('heroes', id)!.data.links[0]).toEqual({ kind: 'character', id: c, name: 'Ада Леонкур' });
  });
  it('раса всесвіту: параметри в модулі, народ незмінний', async () => { const d = await app(), p = d.store.create('people', { name: 'Туманні' }), was = JSON.stringify(d.store.get(p)), r = await d.data.create('races', { ...d.model.RaceShape.def(), name: 'Туманні', element: 'air', fly: 4, people: { kind: 'people', id: p, name: 'Туманні' } }), x = d.create.newDraft(); x.hero.race = 'own'; x.hero.raceId = r; const h = d.create.build(x, d.data.find('races', r)!.data); expect([h.pools[0].element, h.fly, h.raceName]).toEqual(['air', 4, 'Туманні']); expect(JSON.stringify(d.store.get(p))).toBe(was); });
  it('хронологія: лише за прямою дією, подія стає за датою', async () => {
    const d = await app(), s = d.store.create('state', { name: 'Вель' }), place = d.store.create('place', { name: 'Перевал' }); d.store.create('event', { title: 'Раніше', dateStart: '100', stateId: s, order: 1000 }); d.store.create('event', { title: 'Пізніше', dateStart: '300', stateId: s, order: 2000 });
    const id = await hero(d); await d.data.act([{ id, done: d.act.gainXp(d.data.find('heroes', id)!.data, 100) }]); expect(d.store.list('event').length).toBe(2);
    const ref = (x: string) => d.ref.formatRef(d.ref.refOf(d.store.get(x)!)), out = await d.data.addEvent({ fields: { title: 'Битва', dateStart: '200', placeIds: [place] }, states: [ref(s)] }); const e = d.store.get(d.ref.parseRef(out.ref)!.id)!; expect([e.stateId, e.placeIds, e.order > 1000 && e.order < 2000]).toEqual([s, [place], true]);
    expect(await d.host.call('library.event', { fields: { order: 5 } }).catch((x) => x.code)).toBe('invalid'); d.reg.deactivate('zerra.rpg'); expect(d.store.get(e.id)).not.toBeNull();
  });
});

describe('файли, копії, сумісність', () => {
  it('персонаж у файл і назад: новий незалежний запис', async () => {
    const d = await app(), id = await hero(d), h = d.data.find('heroes', id)!.data, text = d.files.write('hero', h, { portrait: { mime: 'image/png', data: 'AAAA', name: 'П' } }); expect(JSON.parse(text)).toMatchObject({ format: 'edir-zerra-rpg', version: 1, kind: 'hero' });
    const r = await d.io.importText(text), n = d.data.find('heroes', r!.id)!.data; expect(r!.id).not.toBe(id); expect({ ...n, portraitId: '' }).toEqual({ ...h, portraitId: '' }); expect(d.store.attachmentUrl(n.portraitId)).toContain('image/png'); const { attachmentsOf } = await import('../src/lib/richtext'); expect(attachmentsOf(d.store.get(r!.id)!)).toContain(n.portraitId);
  });
  it('закляття, предмет, артефакт, рецепт, кампанія з персонажами', async () => {
    const d = await app(); for (const [k, x] of [['spell', d.demo.demoSpells()[0]], ['item', d.demo.demoItems()[0]], ['item', d.demo.demoItems()[3]], ['recipe', d.demo.demoRecipe()]] as const) { const r = await d.io.importText(d.files.write(k, x)); expect(r!.kind).toBe(k); }
    expect([d.data.all('spells').length, d.data.all('items').length, d.data.all('recipes').length, d.data.all('items').some((i) => i.data.demo)]).toEqual([1, 2, 1, false]);
    const id = await hero(d), r = await d.io.importText(d.files.write('campaign', d.demo.demoCampaign([id]), { heroes: [{ id, data: d.data.find('heroes', id)!.data }] })), c = d.data.find('campaigns', r!.id)!.data; expect(c.heroes.length).toBe(1); expect(c.heroes[0]).not.toBe(id); expect([c.groups[0].heroes, c.sessions[0].events[0].heroes]).toEqual([c.heroes, c.heroes]);
  });
  it('зіпсовані, чужі й новіші файли відхиляються без змін', async () => {
    const d = await app(), count = d.store.list('mod').length, good = JSON.parse(d.files.write('spell', d.demo.demoSpells()[0])), bad = (x: object) => d.io.importText(JSON.stringify({ ...good, ...x }));
    await expect(d.io.importText('{')).rejects.toThrow('JSON'); await expect(d.io.importText('{"app":"edir-tendaris"}')).rejects.toThrow('не файл Zerra RPG'); await expect(bad({ version: 2 })).rejects.toThrow('новішою'); await expect(bad({ kind: 'сейф' })).rejects.toThrow('Невідомий вид'); await expect(bad({ data: { ...good.data, element: 'плазма' } })).rejects.toThrow('елемент'.slice(0, 0) + 'невідоме значення'); await expect(bad({ data: { ...good.data, parts: [{ fn: 'destroy', power: 9 }] } })).rejects.toThrow('від 1 до 5'); await expect(bad({ data: { name: 'x' } })).rejects.toThrow('поля немає'); expect(d.store.list('mod').length).toBe(count); await expect(d.io.importText(`\uFEFF${JSON.stringify(good)}`)).resolves.toBeTruthy();
  });
  it('запис без нових полів читається, зайве не ламає', async () => { const d = await app(), { id } = await d.host.call('data.put', { collection: 'heroes', name: 'Старий', data: { name: 'Старий', ab: { str: 14 }, hp: 'зіпсоване', майбутнє: 1 } }); await d.data.refresh(); const h = d.data.find('heroes', id)!.data; expect([h.ab.str, h.ab.dex, h.wil, Array.isArray(h.items)]).toEqual([14, 10, 10, true]); });
  it('резервна копія, відновлення, перезапуск програми', async () => {
    const d = await app(), id = await hero(d), text = await d.store.backup(); await d.data.remove(id); expect(d.data.find('heroes', id)).toBeNull(); await d.store.importBackup(d.store.parseBackup(text), 'replace'); await d.data.refresh(); expect(d.data.find('heroes', id)!.name).toBe('Ада'); await d.store.flush();
    const e = await app('1.9.0'); expect(e.reg.stateOf('zerra.rpg').state).toBe('active'); expect(e.data.find('heroes', id)!.data.hp).toBe(30);
  });
  it('інший усесвіт: чужих персонажів немає, свої лишаються', async () => { const d = await app(), id = await hero(d), u = { ...d.store.universe }; expect(d.data.all('heroes').length).toBe(1); d.store.universe.uid = 'другий'; d.store.trash(id); await d.data.refresh(); expect(d.data.all('heroes')).toEqual([]); d.store.universe.uid = u.uid; d.store.restore(id); await d.data.refresh(); expect(d.data.all('heroes').length).toBe(1); });
  it('невдале перенесення будови лишає дані й блокує модуль, вдале — переносить зі знімком', async () => {
    const d = await app(), id = await hero(d), { manifest } = await import('../src/modules/rpg/manifest'), next = structuredClone(manifest) as any; next.collections.heroes.version = 2; next.version = '1.1.0'; const views = Object.fromEntries(next.views.map((v: any) => [v.id, () => null]));
    d.reg.resetRegistry('1.8.0'); d.reg.register({ manifest: next, views, migrate: { heroes: () => { throw new Error('проба'); } } }); await d.reg.loadRegistry('1.8.0'); await d.reg.prepareModules(); expect(d.reg.stateOf('zerra.rpg').state).toBe('blocked'); expect([d.store.get(id)!.v, d.store.get(id)!.data.name]).toEqual([1, 'Ада']);
    d.reg.resetRegistry('1.8.0'); d.reg.register({ manifest: next, views, migrate: { heroes: (x) => ({ ...x, notes: 'перенесено' }) } }); await d.reg.loadRegistry('1.8.0'); await d.reg.prepareModules(); expect([d.reg.stateOf('zerra.rpg').state, d.store.get(id)!.v, d.store.get(id)!.data.notes]).toEqual(['active', 2, 'перенесено']);
  });
});

describe('демонстраційні дані та схеми', () => {
  it('усе позначене, коректне за схемою і не з’являється саме', async () => {
    const d = await app(), { problems } = await import('../src/modules/rpg/shape'), { SHAPES } = d.model, { analyse } = await import('../src/modules/rpg/rules/spell'); expect(d.store.list('mod').length).toBe(0);
    const h = d.demo.demoHero(), list = [['heroes', h], ...d.demo.demoSpells().map((x) => ['spells', x]), ...d.demo.demoItems().map((x) => ['items', x]), ['recipes', d.demo.demoRecipe()], ['campaigns', d.demo.demoCampaign([])]] as [keyof typeof SHAPES, any][]; for (const [k, x] of list) { expect(x.demo, x.name).toBe(true); expect(x.name).toContain('приклад'); expect(problems(SHAPES[k], JSON.parse(JSON.stringify(x)), x.name)).toEqual([]); } for (const s of d.demo.demoSpells()) expect(analyse(s).errors).toEqual([]);
  });
  it('JSON-схеми в docs/rpg/schema відповідають коду', async () => {
    const d = await app(), dir = path.resolve(__dirname, '../docs/rpg/schema'); for (const k of Object.keys(d.files.FILE_SHAPES) as any[]) { const text = `${JSON.stringify(d.files.schemaOf(k), null, 1)}\n`, file = path.join(dir, `${k}.schema.json`); if (process.env.WRITE_SCHEMAS) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, text); } expect(fs.readFileSync(file, 'utf8'), `${k}: WRITE_SCHEMAS=1 npx vitest run tests/rpg-module.test.ts`).toBe(text); }
  });
  it('довідник бере числа з тих самих таблиць', async () => { const { GUIDE } = await import('../src/modules/rpg/rules/guide'); expect(GUIDE.length).toBe(15); const all = JSON.stringify(GUIDE); for (const w of ['Вогняний спис', '495000', 'Пригнічення', 'Птерус', 'Мале зілля мани', 'Архідемон']) expect(all).toContain(w); });
});
