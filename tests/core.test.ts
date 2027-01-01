// @vitest-environment jsdom
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { normalize, migrateLegacy, type Entity } from '../src/lib/model';
import { compareVV, mergeOne } from '../src/lib/merge';
import { parseYear, ticks } from '../src/lib/dates';
import { layoutTree, lineage, type ParentEdge } from '../src/lib/tree';

const ent = (o: Record<string, unknown>) => normalize(o) as Entity;

const opened: { flush(): Promise<void> }[] = [];
// Відкладений запис одного тесту не має потрапити в наступний.
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
/** Свіжий «пристрій»: окремий екземпляр програми зі своїм локальним сховищем. */
async function device() {
  vi.resetModules();
  const store = await import('../src/lib/store');
  const backend = (await import('../src/lib/backend')).backend;
  await store.boot();
  opened.push(store);
  return {
    store, backend,
    kin: await import('../src/lib/kin'), sync: await import('../src/lib/sync'), md: await import('../src/lib/markdown'),
    obs: await import('../src/lib/obsidian'), refs: await import('../src/lib/refs'),
  };
}
beforeEach(() => localStorage.clear());

describe('дати', () => {
  const eras = [{ id: 'e1', name: 'Після Війни', offset: '3000', back: false }, { id: 'e2', name: 'До Війни', offset: '3000', back: true }];
  it('виділяє рік і враховує епохи', () => {
    expect(parseYear('1204 рік', [])).toBe(1204);
    expect(parseYear('5 рік Після Війни', eras)).toBe(3005);
    expect(parseYear('10 До Війни', eras)).toBe(2990);
    expect(parseYear('давно', eras)).toBeNull();
    expect(parseYear('давно', eras, '-40')).toBe(-40);
  });
  it('дає круглі поділки', () => expect(ticks(300, 500, 8)).toContain(400));
});

describe('злиття версій', () => {
  const base = ent({ id: 'a', kind: 'character', name: 'А', vv: { x: 1 }, u: 1 });
  it('старіша ніколи не замінює новішу', () => {
    const newer = { ...base, name: 'Б', vv: { x: 2 }, u: 2 };
    expect(mergeOne(newer, base).action).toBe('keep');
    expect(mergeOne(base, newer).action).toBe('take');
  });
  it('навіть якщо годинник старішої версії спішить', () => {
    const newer = { ...base, name: 'Б', vv: { x: 2 }, u: 2 };
    expect(mergeOne(newer, { ...base, u: 999999 }).action).toBe('keep');
  });
  it('незалежні правки — конфлікт', () => {
    expect(compareVV({ x: 2 }, { x: 1, y: 1 })).toBe('concurrent');
    expect(mergeOne({ ...base, name: 'Б', vv: { x: 2 } }, { ...base, name: 'В', vv: { x: 1, y: 1 } }).action).toBe('conflict');
  });
});

describe('перенесення з Kingdom Chronicle', () => {
  it('родинні зв’язки стають записами й не дублюються', () => {
    const a = ent({ id: 'ca', kind: 'character', name: 'Батько', relations: [{ type: 'Син', target: 'cb' }] });
    const b = ent({ id: 'cb', kind: 'character', name: 'Син', relations: [{ type: 'Батько', target: 'ca' }, { type: 'Учень', target: 'ca' }] });
    const out = migrateLegacy([a, b]);
    const kin = out.filter((e) => e.kind === 'kin');
    expect(kin).toHaveLength(1);
    expect([kin[0].a, kin[0].b]).toEqual(['ca', 'cb']);
    expect(out.find((e) => e.id === 'cb')!.relations).toEqual([{ type: 'Учень', target: 'ca' }]);
    expect(migrateLegacy([a, b]).filter((e) => e.kind === 'kin')[0].id).toBe(kin[0].id);
  });
});

describe('розкладка дерева', () => {
  const person = (id: string, year: number | null = null) => ({ id, name: id, sub: '', year });
  const edge = (parent: string, child: string): ParentEdge => ({ parent, child, style: 'solid' });
  const people = [person('a', 300), person('b', 300), person('c', 325), person('d', 345), person('e', 300), person('f', 300)];
  const edges = [edge('a', 'c'), edge('b', 'c'), edge('c', 'd'), edge('e', 'd')];
  const couples = [{ a: 'a', b: 'b', ended: false, informal: false }];
  it('діти нижче батьків, підписи не накладаються', () => {
    for (const byYear of [true, false]) {
      const l = layoutTree(people, edges, couples, { byYear });
      const at = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
      for (const e of edges) expect(at[e.child].y).toBeGreaterThan(at[e.parent].y);
      for (const x of l.nodes) for (const y of l.nodes) if (x.id < y.id && Math.abs(x.y - y.y) < 46) expect(Math.abs(x.x - y.x)).toBeGreaterThan(150);
      expect(l.paths.every((p) => !p.d.includes('NaN'))).toBe(true);
    }
  });
  it('згортання ховає нащадків, а лінія роду включає предків', () => {
    const l = layoutTree(people, edges, couples, { collapsed: new Set(['a']) });
    expect(l.nodes.map((n) => n.id)).not.toContain('c');
    expect([...lineage('c', edges)].sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('записи, зв’язки, копії', () => {
  it('не дає замкнути родовід у коло; партнерів може бути кілька', async () => {
    const { store, kin } = await device();
    const [a, b, c] = ['А', 'Б', 'В'].map((name) => store.create('character', { name }));
    expect(kin.addParent(b, a)).toBeNull();
    expect(kin.addParent(a, b)).toContain('коло');
    kin.addPartner(a, c); kin.addPartner(a, b);
    expect(kin.familyOf(a).partners).toHaveLength(2);
    expect(kin.familyOf(a).children.map((r) => r.other!.id)).toEqual([b]);
  });
  it('дані переживають перезапуск, копія переноситься на інший пристрій повністю', async () => {
    const one = await device();
    const s = one.store.create('state', { name: 'Держава', history: 'Текст' });
    const pic = await one.store.addAttachment({ mime: 'image/png', name: 'p.png', data: 'AAAA' });
    const c = one.store.create('character', { name: 'Особа', portraitId: pic, stateIds: [s] });
    one.store.setProject({ name: 'Світ', eras: [{ id: 'r1', name: 'Ера', offset: '10', back: false }] });
    await one.store.flush();

    const again = await device();
    expect(again.store.get(s)!.history).toBe('Текст');
    const json = await again.store.backup();

    localStorage.clear();
    const other = await device();
    const parsed = other.store.parseBackup(json);
    await other.store.importBackup(parsed, 'merge');
    expect(other.store.get(c)!.stateIds).toEqual([s]);
    expect(other.store.project()!.eras[0].name).toBe('Ера');
    expect((await other.backend.attachGet(pic))[0].data).toBe('AAAA');
  });
  it('додавання старої копії не затирає новішу правку, а скасування повертає стан', async () => {
    const { store } = await device();
    const s = store.create('state', { name: 'Стара' });
    const json = await store.backup();
    await new Promise((r) => setTimeout(r, 5));
    store.patch(s, { name: 'Нова' });
    await store.importBackup(store.parseBackup(json), 'merge');
    expect(store.get(s)!.name).toBe('Нова');
    const undo = await store.importBackup(store.parseBackup(json), 'replace');
    expect(store.get(s)!.name).toBe('Стара');
    undo();
    expect(store.get(s)!.name).toBe('Нова');
  });
  it('відхиляє чужі й пошкоджені файли', async () => {
    const { store } = await device();
    expect(() => store.parseBackup('{')).toThrow();
    expect(() => store.parseBackup('{"app":"x","entities":[]}')).toThrow();
  });
  it('згадки [[Назва]] та пошук за іншим ім’ям', async () => {
    const { store, refs } = await device();
    const c = store.create('character', { name: 'Перший', nicknames: 'Сокіл' });
    const s = store.create('state', { name: 'Край', history: 'Тут правив [[Сокіл]].' });
    expect(refs.mentions(store.get(c)!).map((e) => e.id)).toEqual([s]);
    expect(refs.search({ q: 'сокіл', kinds: [], stateId: '', dynastyId: '', periodId: '', from: '', to: '' })[0].id).toBe(c);
  });
});

describe('синхронізація через папку', () => {
  // Два пристрої мають окремі бази, але спільну папку: міняємо місцями їхнє локальне сховище.
  const keys = ['edir-dev:entities', 'edir-dev:meta', 'edir-dev:history', 'edir-dev:att', 'edir-dev:snaps'];
  const saved: Record<string, Record<string, string>> = {};
  let active: Awaited<ReturnType<typeof device>> | null = null;
  async function use(name: string) {
    await active?.store.flush();
    const cur = localStorage.getItem('who');
    if (cur) saved[cur] = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k) || '']));
    keys.forEach((k) => localStorage.removeItem(k));
    for (const [k, v] of Object.entries(saved[name] || {})) if (v) localStorage.setItem(k, v);
    localStorage.setItem('who', name);
    const d = await device();
    await d.store.setSetting('syncFolder', '/shared');
    await d.store.setSetting('deviceName', name);
    active = d;
    return d;
  }
  it('передає записи, виявляє конфлікт, після розв’язання обидва однакові', async () => {
    for (const k of Object.keys(saved)) delete saved[k];
    active = null;
    let a = await use('A');
    const id = a.store.create('character', { name: 'Спільний' });
    await a.sync.syncNow();

    let b = await use('B');
    await b.sync.syncNow();
    expect(b.store.get(id)!.name).toBe('Спільний');
    b.store.patch(id, { bio: 'правка Б' });

    a = await use('A');
    a.store.patch(id, { bio: 'правка А' });
    await a.sync.syncNow();

    b = await use('B');
    const r = await b.sync.syncNow();
    expect(r!.conflicts).toBe(1);
    expect(b.store.get(id)!.bio).toBe('правка Б');
    await b.store.resolveConflict(id, { ...b.store.get(id)!, bio: 'разом' });
    await b.sync.syncNow();

    a = await use('A');
    await a.sync.syncNow();
    expect(a.store.get(id)!.bio).toBe('разом');
    expect(Object.keys(a.store.settings.conflicts)).toHaveLength(0);
  });
  it('пошкоджений або чужий файл не ламає обмін', async () => {
    for (const k of Object.keys(saved)) delete saved[k];
    active = null;
    const a = await use('A');
    await a.backend.fsWrite('/shared', 'EdirTendaris/devices/zzz.json', '{"app":"edir-ten');
    const r = await a.sync.syncNow();
    expect(r).not.toBeNull();
    expect(a.sync.syncState.message).toContain('Не прочитано файлів: 1');
  });
});

describe('Obsidian', () => {
  async function world() {
    const d = await device();
    const p = d.store.create('character', { name: 'Старший', gender: 'Чоловік' });
    const c = d.store.create('character', { name: 'Молодший', bio: 'Біографія.\nДругий рядок.', born: '12 рік', titles: 'Князь' });
    d.kin.addParent(c, p, 'Батько');
    d.store.create('state', { name: 'Край/Північ', capital: 'Місто' });
    await d.store.flush();
    return { ...d, p, c };
  }
  it('структура папок, [[посилання]], порожні розділи пропущені', async () => {
    const { md, c } = await world();
    const notes = md.buildNotes({ type: 'all' });
    expect(notes.map((n) => n.path).sort()).toEqual(['Держави/Край Північ.md', 'Персонажі/Молодший.md', 'Персонажі/Старший.md']);
    const note = notes.find((n) => n.id === c)!.text;
    expect(note).toContain('[[Старший]]');
    expect(note).not.toContain('Дата смерті');
  });
  it('не перезаписує чужі та змінені вручну файли без дозволу', async () => {
    const { md, obs, backend, store, c } = await world();
    await backend.fsWrite('/vault', 'Едір - Тендаріс/Персонажі/Старший.md', 'моя власна нотатка');
    let plan = await obs.planVault('/vault', md.buildNotes({ type: 'all' }));
    expect(plan.blocked.map((b) => b.reason)).toEqual(['foreign']);
    await obs.applyVault('/vault', plan);
    expect(await backend.fsRead('/vault', 'Едір - Тендаріс/Персонажі/Старший.md')).toBe('моя власна нотатка');

    const path = 'Едір - Тендаріс/Персонажі/Молодший.md';
    store.patch(c, { bio: 'Оновлено' });
    plan = await obs.planVault('/vault', md.buildNotes({ type: 'one', id: c }));
    expect(plan.write).toHaveLength(1);
    await obs.applyVault('/vault', plan);
    await backend.fsWrite('/vault', path, (await backend.fsRead('/vault', path)) + 'дописано в Obsidian');
    store.patch(c, { bio: 'Ще раз' });
    plan = await obs.planVault('/vault', md.buildNotes({ type: 'one', id: c }));
    expect(plan.blocked.map((b) => b.reason)).toEqual(['edited']);
  });
  it('експортовані нотатки повертаються назад без дублікатів і втрат', async () => {
    const { md, obs, store, kin, c, p } = await world();
    const before = store.get(c)!;
    const choices = md.buildNotes({ type: 'kind', kind: 'character' }).map((n) => {
      const note = obs.parseNote(n.path, n.text);
      return { note, kind: note.kind, action: 'replace' as const };
    });
    await obs.importNotes(choices);
    expect(store.list('character')).toHaveLength(2);
    for (const f of ['bio', 'born', 'titles', 'name'] as const) expect(store.get(c)![f]).toBe(before[f]);
    expect(kin.familyOf(c).parents.map((r) => r.other!.id)).toEqual([p]);
  });
  it('читає довільну нотатку: заголовок, поля, дати, посилання, решту тексту', async () => {
    const { obs, store, kin } = await world();
    const note = obs.parseNote('Персонажі/x.md', '# Новий\n\nДата народження: 40 рік\nБатько: [[Старший]]\n\n## Інше\nВільний текст про [[Край]].');
    expect(note.title).toBe('Новий');
    expect(note.fields.born).toBe('40 рік');
    expect(note.wiki).toContain('Край');
    await obs.importNotes([{ note, kind: 'character', action: 'create' }]);
    const made = store.list('character').find((e) => e.name === 'Новий')!;
    expect(made.bio).toContain('Вільний текст');
    expect(kin.familyOf(made.id).parents[0].other!.name).toBe('Старший');
  });
});
