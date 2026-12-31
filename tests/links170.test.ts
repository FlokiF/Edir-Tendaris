// @vitest-environment jsdom
// 1.7.0: одна сутність — одне джерело. Перехід тексту в посилання й поведінка посилань.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { boot, create, everything, get, list, patch, purge, restore, trash, nameOf, backup, parseBackup, keepNewFields } from '../src/lib/store';
import { adoptRefs, adoptTexts, linkDef, linkedIds, link, namesIn, onlyMatch, opponents, periodOf, promote, statesIn } from '../src/lib/textLinks';
import { relate, relatedTo } from '../src/lib/relations';
import { politicsOf } from '../src/lib/politics';
import { search } from '../src/lib/refs';
import { entityMarkdown } from '../src/lib/markdown';
import { normalize } from '../src/lib/model';
import { mergeFields } from '../src/lib/merge';

beforeAll(async () => { await boot(); });
beforeEach(() => { for (const e of everything()) if (e.kind !== 'project') purge(e.id); });
const gods = (r: string) => linkedIds(get(r)!, linkDef('religion', 'deities')).map((id) => nameOf(get(id))).sort();
const none = { q: '', kinds: [], stateId: '', dynastyId: '', periodId: '', from: '', to: '' };

describe('назви з тексту', () => {
  it('перелік розбирається, розповідь — ні', () => {
    expect(namesIn('Азар, Мірна; Тох\n- Вей.')).toEqual(['Азар', 'Мірна', 'Тох', 'Вей']);
    expect(namesIn('[[Азар]], [[Мірна|Мати]]')).toEqual(['Азар', 'Мірна']);
    expect(namesIn('Головний бог створив світ із попелу й відтоді не говорить із людьми, хоча жерці кажуть інше')).toEqual([]);
    expect(namesIn('')).toEqual([]);
  });
  it('збіг лише однозначний, зокрема за іншою назвою', () => {
    const a = create('god', { name: 'Азар', altNames: 'Попільний, Тихий' });
    expect(onlyMatch('тихий', ['god'])?.id).toBe(a);
    create('god', { name: 'азар' });
    expect(onlyMatch('Азар', ['god'])).toBeNull();
  });
});

describe('перехід на 1.7.0', () => {
  it('боги релігії стають посиланнями; один бог у двох релігіях не дублюється', () => {
    create('god', { name: 'Азар' }); create('god', { name: 'Мірна' });
    const r = create('religion', { name: 'Попіл', deities: 'Азар, мірна' }), q = create('religion', { name: 'Тиша', deities: 'Азар' });
    expect(adoptTexts()).toBe(3);
    expect(gods(r)).toEqual(['Азар', 'Мірна']); expect(gods(q)).toEqual(['Азар']);
    expect(get(r)!.deities).toBe(''); expect(list('god').length).toBe(2);
    expect(adoptTexts()).toBe(0);
  });
  it('якщо хоч одна назва невідома або неоднозначна, текст лишається недоторканим', () => {
    create('god', { name: 'Азар' });
    const r = create('religion', { name: 'Попіл', deities: 'Азар, творець світу' });
    expect(adoptTexts()).toBe(0);
    expect(get(r)!.deities).toBe('Азар, творець світу'); expect(gods(r)).toEqual([]);
  });
  it('засновник, період і сторони війни', () => {
    const god = create('god', { name: 'Азар' }), era = create('period', { name: 'Доба попелу' }), a = create('state', { name: 'Аркен', fPeriod: 'доба попелу' }), b = create('state', { name: 'Вель' }), ord = create('org', { name: 'Орден' });
    const r = create('religion', { name: 'Попіл', founder: 'Азар' }), e = create('event', { title: 'Битва', period: 'Доба попелу' }), c = create('conflict', { name: 'Річкова', sideA: 'Аркен', sideB: 'Вель, Орден' });
    adoptTexts();
    expect(get(r)!.founderIds).toEqual([god]); expect(get(e)!.periodId).toBe(era); expect(get(a)!.fPeriodId).toBe(era);
    expect(get(c)!.sideAIds).toEqual([a]); expect(get(c)!.sideBIds).toEqual([b, ord]); expect(statesIn(get(c)!)).toEqual([a, b]);
  });
  it('пов’язані записи власних категорій видно з обох боків; повтор нічого не міняє', () => {
    const cat = create('category', { name: 'Кораблі' }), s = create('state', { name: 'Аркен' }), x = create('record', { name: 'Чайка', categoryId: cat, refIds: [s, 'gone'] });
    expect(adoptRefs()).toBe(1);
    expect(relatedTo(s).map((o) => o.other.id)).toEqual([x]); expect(get(x)!.refIds).toEqual(['gone']);
    expect(adoptRefs()).toBe(0); expect(list('rel').length).toBe(1);
  });
});

describe('посилання живуть разом із записом', () => {
  it('нове ім’я видно всюди, кошик ховає й повертає зв’язок', () => {
    const g = create('god', { name: 'Азар' }), r = create('religion', { name: 'Попіл' });
    link(r, linkDef('religion', 'deities'), g);
    patch(g, { name: 'Азарель' }); expect(gods(r)).toEqual(['Азарель']);
    trash(g); expect(gods(r)).toEqual([]);
    restore(g); expect(gods(r)).toEqual(['Азарель']);
  });
  it('стертий назавжди лишає по собі назву текстом', () => {
    const g = create('god', { name: 'Азар' }), era = create('period', { name: 'Доба' }), s = create('state', { name: 'Аркен' });
    const r = create('religion', { name: 'Попіл', founderIds: [g] }), e = create('event', { title: 'Подія', periodId: era }), c = create('conflict', { name: 'Війна', sideAIds: [s] });
    relate(r, g);
    purge(g); purge(era); purge(s);
    expect(get(r)!.deities).toBe('Азар'); expect(get(r)!.founder).toBe('Азар'); expect(get(r)!.founderIds).toEqual([]);
    expect(get(e)!.period).toBe('Доба'); expect(get(e)!.periodId).toBe(''); expect(periodOf(get(e)!)).toBe('Доба');
    expect(get(c)!.sideA).toBe('Аркен'); expect(get(c)!.sideAIds).toEqual([]);
  });
  it('назва з тексту: пов’язати наявне або створити, решта тексту лишається', () => {
    const g = create('god', { name: 'Азар' }), r = create('religion', { name: 'Попіл', deities: 'Азар, Мірна, Тох' }), t = linkDef('religion', 'deities');
    expect(promote(r, t, 'Азар')).toBe(g); expect(get(r)!.deities).toBe('Мірна, Тох');
    promote(r, t, 'Мірна'); expect(gods(r)).toEqual(['Азар', 'Мірна']); expect(list('god').length).toBe(2); expect(get(r)!.deities).toBe('Тох');
  });
});

describe('сторони війни в інших розділах', () => {
  it('політика бачить супротивника, а не союзника; пошук за державою знаходить війну', () => {
    const [a, b, d] = ['Аркен', 'Вель', 'Дор'].map((name) => create('state', { name }));
    const c = create('conflict', { name: 'Річкова', sideAIds: [a, d], sideBIds: [b] });
    expect(opponents(get(c)!, a).map((x) => x.id)).toEqual([b]); expect(opponents(get(c)!, b).map((x) => x.id)).toEqual([a, d]);
    expect(politicsOf(get(a)!).wars[0].others.map((x) => x.id)).toEqual([b]);
    expect(search({ ...none, stateId: d, kinds: ['conflict'] }).map((x) => x.id)).toEqual([c]);
    expect(entityMarkdown(get(c)!)).toMatch(/Одна сторона:\*\*\s+\[\[Аркен\]\], \[\[Дор\]\]/);
  });
  it('пошук за періодом іде за посиланням і після перейменування', () => {
    const p = create('period', { name: 'Доба' }), e = create('event', { title: 'Х', periodId: p });
    patch(p, { name: 'Нова доба' });
    expect(search({ ...none, periodId: p }).map((x) => x.id)).toContain(e);
  });
});

describe('сумісність', () => {
  it('стара програма, що не знає нових полів, їх не стирає; копія зберігає все', async () => {
    const g = create('god', { name: 'Азар' }), r = create('religion', { name: 'Попіл', founderIds: [g] });
    const { founderIds: _x, ...old } = get(r)!;
    expect(normalize(keepNewFields({ ...old, name: 'Попіл і дим' }))!.founderIds).toEqual([g]);
    expect(parseBackup(await backup()).items.find((x) => x.id === r)!.founderIds).toEqual([g]);
  });
  it('текст періоду й посилання на нього об’єднуються лише разом', () => {
    const base = normalize({ id: 'e1', kind: 'event', title: 'Х', period: 'Доба', u: 1, vv: { a: 1 } })!;
    expect(mergeFields(base, { ...base, period: '', periodId: 'p1', vv: { a: 2 } }, { ...base, period: 'Інша', vv: { a: 1, b: 1 } })).toBeNull();
    expect(mergeFields(base, { ...base, period: '', periodId: 'p1', vv: { a: 2 } }, { ...base, title: 'У', vv: { a: 1, b: 1 } })).toMatchObject({ title: 'У', periodId: 'p1', period: '' });
  });
});
