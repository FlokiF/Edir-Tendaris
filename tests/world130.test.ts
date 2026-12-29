// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { boot, create, get, list, patch, trash, restore, purge, raw, allRaw, applyRemote, FILE_SCHEMA } from '../src/lib/store';
import { relate, unrelate, relatedTo, journeyOf, currentOwner, ownerName, artifactsOf, dependents } from '../src/lib/relations';
import { normalize, CARD_KINDS } from '../src/lib/model';
import { mentions, search } from '../src/lib/refs';
import { buildNotes } from '../src/lib/markdown';
import { parseNote, importNotes } from '../src/lib/obsidian';
import { defaultLayout, layoutOf, moveItem, moveGroup, stepItem, stepGroup } from '../src/lib/nav';
import { GROUPS, SECTIONS, HIDEABLE, areaOf, routeOf } from '../src/lib/sections';
import { lookalikes, letterOf, distance } from '../src/lib/terms';
import { folderProvider } from '../src/lib/cloud';
import { settings } from '../src/lib/store';
import { SYNC_GROUPS, syncState } from '../src/lib/sync';
import { SCHEMA } from '../src/lib/store';

beforeAll(() => boot());

describe('універсальні зв’язки', () => {
  it('один на пару, видимий з обох боків, без дублікатів', () => {
    const g = create('god', { name: 'Арон' }), r = create('religion', { name: 'Віра' });
    const a = relate(g, r, 'верховний бог'), b = relate(r, g);
    expect(a).toBe(b);
    expect(relatedTo(g).map((x) => x.other.id)).toEqual([r]);
    expect(relatedTo(r)[0].rel.label).toBe('верховний бог');
    expect(relate(g, g)).toBe('');
    expect(relate(g, 'немає')).toBe('');
    unrelate(r, g);
    expect(relatedTo(g)).toEqual([]);
    relate(g, r);
    expect(relatedTo(g)[0].rel.label).toBe('верховний бог');
  });
  it('видалення запису не чіпає інших, повернення повертає зв’язок', () => {
    const c = create('creature', { name: 'Змій' }), p = create('place', { name: 'Печера' });
    relate(c, p);
    expect(dependents(get(c)!)).toBe(1);
    trash(p);
    expect(get(c)).toBeTruthy();
    expect(relatedTo(c)).toEqual([]);
    restore(p);
    expect(relatedTo(c)).toHaveLength(1);
    purge(p);
    expect(relatedTo(c)).toEqual([]);
    expect(get(c)?.name).toBe('Змій');
  });
  it('зміна імені видна всюди: зберігається посилання, а не копія', () => {
    const c = create('character', { name: 'Старе' }), t = create('term', { name: 'Титул' });
    relate(c, t); patch(c, { name: 'Нове' });
    expect(relatedTo(t)[0].other.name).toBe('Нове');
  });
});

describe('історія артефакту', () => {
  it('порядок, нинішній власник і стертий назавжди власник', () => {
    const a = create('artifact', { name: 'Клинок' }), c = create('character', { name: 'Тарас' });
    create('possession', { artifactId: a, ownerId: c, end: '1130', order: 1000 });
    const last = create('possession', { artifactId: a, ownerText: 'мандрівник', order: 2000 });
    expect(journeyOf(a)).toHaveLength(2);
    expect(currentOwner(a)?.id).toBe(last);
    expect(artifactsOf(c)[0].artifact.id).toBe(a);
    trash(c); purge(c);
    expect(journeyOf(a).map(ownerName)).toEqual(['Тарас', 'мандрівник']);
    patch(last, { end: '1200' });
    expect(currentOwner(a)).toBeNull();
  });
  it('творець бачить артефакт у згадках', () => {
    const g = create('god', { name: 'Коваль' });
    const a = create('artifact', { name: 'Молот', creatorIds: [g] });
    expect(mentions(get(g)!).map((e) => e.id)).toContain(a);
  });
});

describe('пошук і обмін', () => {
  it('пошук знаходить нові види й фільтрує', () => {
    create('term', { name: 'Вей', definition: 'сила **слова**' });
    const base = { q: 'слова', kinds: [], stateId: '', dynastyId: '', periodId: '', from: '', to: '' };
    expect(search(base).map((e) => e.name)).toContain('Вей');
    expect(search({ ...base, kinds: ['god'] })).toEqual([]);
  });
  it('кожен вид запису потрапляє рівно в одну групу обміну', () => {
    const all = SYNC_GROUPS.flatMap((g) => g.kinds);
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(SCHEMA).filter((k) => k !== 'project').sort()).toEqual([...all].sort());
  });
  it('формат лишився 4, а друг зі старою версією не стирає нових записів', () => {
    expect(FILE_SCHEMA).toBe(4);
    const g = create('god', { name: 'Вціліла' });
    // Стара версія не знає виду god, тож у її файлі його просто немає.
    const known = new Set(['project', 'state', 'event', 'link', 'character', 'dynasty', 'religion', 'people', 'period', 'place', 'conflict', 'org', 'category', 'record', 'kin', 'reign', 'holding']);
    applyRemote(allRaw().filter((e) => known.has(e.kind)).map((e) => normalize(JSON.parse(JSON.stringify(e)))!), 'друг');
    expect(get(g)?.name).toBe('Вціліла');
  });
});

describe('Obsidian: нові види туди й назад', () => {
  it('поля та зв’язки переживають експорт та імпорт', async () => {
    const g = create('god', { name: 'Сварог', domain: 'вогонь', bio: 'Перший.\n\nДругий абзац.' });
    const t = create('term', { name: 'Горн', type: 'Слово', definition: 'Піч коваля.', pronunciation: 'ґорн' });
    const c = create('creature', { name: 'Саламандра', type: 'Дух', look: 'Ящірка у вогні.', abilities: 'Не горить.' });
    relate(g, t, 'знаряддя');
    const notes = buildNotes({ type: 'all' }).filter((n) => [g, t, c].includes(n.id));
    expect(notes.map((n) => n.path).sort()).toEqual(['Пантеон/Сварог.md', 'Сутності/Саламандра.md', 'Термінологія/Горн.md']);
    unrelate(g, t);
    for (const id of [g, t, c]) patch(id, { domain: '', bio: '', definition: '', look: '', pronunciation: '', abilities: '', type: '' });
    const parsed = notes.map((n) => parseNote(n.path, n.text));
    await importNotes(parsed.map((note) => ({ note, kind: note.kind, action: 'fill' as const })));
    expect(get(g)).toMatchObject({ domain: 'вогонь', bio: 'Перший.\n\nДругий абзац.' });
    expect(get(t)).toMatchObject({ definition: 'Піч коваля.', pronunciation: 'ґорн', type: 'Слово' });
    expect(get(c)).toMatchObject({ look: 'Ящірка у вогні.', abilities: 'Не горить.', type: 'Дух' });
    expect(relatedTo(g).map((x) => x.other.id)).toContain(t);
  });
  it('нотатка без зв’язків не отримує зайвого розділу', () => {
    const id = create('people', { name: 'Горяни' });
    expect(buildNotes({ type: 'one', id })[0].text).not.toContain('Пов’язані записи');
  });
});

describe('навігація', () => {
  it('кожен розділ має групу, адресу й область атмосфери', () => {
    expect(new Set(SECTIONS.map((s) => s.id)).size).toBe(SECTIONS.length);
    for (const s of SECTIONS) { expect(GROUPS.some((g) => g.id === s.group)).toBe(true); expect(areaOf(s.id)).toBeTruthy(); }
    for (const s of SECTIONS) if (s.hide) expect(HIDEABLE.some(([k]) => k === s.hide)).toBe(true);
    for (const k of CARD_KINDS) if (k !== 'record') expect(routeOf(k)).toBeTruthy();
  });
  it('новий розділ сам стає у свою групу поруч із сусідом', () => {
    const old = defaultLayout().map((g) => ({ ...g, items: g.items.filter((i) => i !== 'creatures') }));
    const custom = moveGroup(moveItem(old, 'rels', 'myth', 'gods'), 'myth', 'realm');
    const l = layoutOf(custom);
    expect(l[0]).toEqual({ id: 'myth', items: ['rels', 'gods', 'pantheon', 'creatures', 'artifacts'] });
  });
  it('перенесення між групами, кроки, чужі категорії та зіпсовані дані', () => {
    let l = moveItem(defaultLayout(), 'gods', 'realm', 'states');
    expect(l[0].items[0]).toBe('gods');
    l = stepItem(l, 'gods', 1, () => true);
    expect(l[0].items.slice(0, 2)).toEqual(['states', 'gods']);
    expect(stepItem(defaultLayout(), 'places', 1, () => true)[1].items[0]).toBe('places');
    expect(stepGroup(defaultLayout(), 'realm', 1)[1].id).toBe('realm');
    const foreign = moveItem(defaultLayout(), 'cat-x', 'library', null);
    expect(layoutOf(foreign, ['cat-y']).at(-1)!.items.slice(-2)).toEqual(['cat-x', 'cat-y']);
    for (const bad of [null, 5, [{ id: 'realm' }], [{ id: 'немає', items: ['states'] }], [{ id: 'realm', items: ['states', 'states', 7] }]]) {
      const items = layoutOf(bad).flatMap((g) => g.items);
      expect(new Set(items).size).toBe(items.length);
      expect(SECTIONS.every((s) => items.includes(s.id))).toBe(true);
    }
  });
});

describe('словник', () => {
  it('літери, відстань, дублікати й схожі', () => {
    expect([letterOf('«їжак»'), letterOf('42'), letterOf('ґава')]).toEqual(['Ї', '#', 'Ґ']);
    expect(distance('гард', 'гадр')).toBe(1);
    const mk = (id: string, name: string, altNames = '') => ({ ...normalize({ id, kind: 'term', name, altNames })! });
    const all = [mk('a', 'Аеларн'), mk('b', 'аеларн'), mk('c', 'Аеларан'), mk('d', 'Берта'), mk('e', 'Князь', 'Аеларн'), mk('f', 'Дол')];
    const r = lookalikes(all[0], all);
    expect(r.same.map((x) => x.id).sort()).toEqual(['b', 'e']);
    expect(r.close.map((x) => x.id)).toEqual(['c']);
    expect(lookalikes(mk('n', ''), all)).toEqual({ same: [], close: [] });
  });
});

describe('індикатор обміну не прикрашає', () => {
  it('усі стани', () => {
    settings.syncFolder = ''; expect(folderProvider.status().state).toBe('off');
    settings.syncFolder = '/x'; settings.lastSync = 0; expect(folderProvider.status().state).toBe('waiting');
    settings.lastSync = Date.now() + 1e6; expect(folderProvider.status()).toMatchObject({ state: 'ok' });
    settings.lastSync = 1; expect(folderProvider.status().state).toBe('waiting');
    syncState.error = 'збій'; expect(folderProvider.status().state).toBe('error');
    syncState.error = ''; settings.syncFolder = ''; void list; void raw;
  });
});
