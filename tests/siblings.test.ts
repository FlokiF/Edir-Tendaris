// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { layoutTree, type ParentEdge, type SibEdge } from '../src/lib/tree';

const opened: { flush(): Promise<void> }[] = [];
async function app() {
  vi.resetModules();
  const store = await import('../src/lib/store');
  await store.boot();
  opened.push(store);
  return { store, kin: await import('../src/lib/kin'), sib: await import('../src/lib/siblings'), md: await import('../src/lib/markdown') };
}
// Відкладений запис однієї перевірки не має потрапити в наступну.
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
beforeEach(() => localStorage.clear());
type D = Awaited<ReturnType<typeof app>>;
const person = (d: D, name: string, gender = '', born = '') => d.store.create('character', { name, gender: gender === 'm' ? 'Чоловік' : gender === 'f' ? 'Жінка' : '', born });
async function world() {
  const d = await app();
  const [f1, f2, m1, m2] = [person(d, 'Батько1', 'm'), person(d, 'Батько2', 'm'), person(d, 'Мати1', 'f'), person(d, 'Мати2', 'f')];
  const kid = (name: string, f = '', m = '', born = '', nature = '') => { const id = person(d, name, '', born); if (f) d.kin.addParent(id, f, '', nature); if (m) d.kin.addParent(id, m, '', nature); return id; };
  return { ...d, f1, f2, m1, m2, kid };
}

describe('вид спорідненості за батьками', () => {
  it('рідні, єдинокровні, єдиноутробні, усиновлені й невідомі', async () => {
    const w = await world();
    const a = w.kid('А', w.f1, w.m1), b = w.kid('Б', w.f1, w.m1), c = w.kid('В', w.f1, w.m2), e = w.kid('Г', w.f2, w.m1), g = w.kid('Ґ', w.f1), h = w.kid('Д', w.f1, w.m1, '', 'Усиновлення'), x = w.kid('Е');
    expect([b, c, e, g, h, x].map((o) => w.sib.byParents(a, o))).toEqual(['Рідні', 'Єдинокровні', 'Єдиноутробні', '', 'Усиновлені', null]);
    expect(w.sib.siblingInfo(a, b).basis).toEqual(['спільний батько: Батько1', 'спільна мати: Мати1']);
    expect(w.sib.siblingInfo(a, h).basis[0]).toContain('усиновлення');
  });
  it('старий запис без виду лишається й читається як неуточнений', async () => {
    const w = await world();
    const a = person(w, 'А'), b = person(w, 'Б');
    w.store.create('kin', { type: 'sibling', a: b, b: a });
    expect(w.kin.familyOf(a).siblings.map((s) => s.other!.id)).toEqual([b]);
    const i = w.sib.siblingInfo(a, b);
    expect([i.nature, i.twin, i.conflicts, i.basis]).toEqual(['', false, [], ['зв’язок вказано вручну']]);
    w.sib.setSibling(a, b, { nature: 'Рідні' });
    expect(w.store.list('kin')).toHaveLength(1);
  });
});

describe('ручний зв’язок', () => {
  it('один запис на пару, зміна виду й близнюцтва, видалення, той самий ідентифікатор на різних комп’ютерах', async () => {
    const w = await world();
    const a = person(w, 'А'), b = person(w, 'Б');
    const id = w.sib.setSibling(a, b, { nature: 'Рідні' });
    expect(w.sib.setSibling(b, a, { twin: true })).toBe(id);
    expect(w.sib.siblingInfo(b, a)).toMatchObject({ nature: 'Рідні', twin: true, conflicts: [] });
    expect(id).toBe(`kins_${[a, b].sort().join('_')}`.slice(0, 80));
    w.kin.removeKin(id);
    expect(w.kin.familyOf(a).siblings).toEqual([]);
    w.sib.setSibling(a, b, { nature: 'Зведені' });
    expect(w.sib.siblingInfo(a, b)).toMatchObject({ nature: 'Зведені', twin: false });
    expect(w.sib.setSibling(a, a)).toBe('');
  });
  it('близнюки зі спільними батьками: ознака не замінює виду', async () => {
    const w = await world();
    const a = w.kid('А', w.f1, w.m1), b = w.kid('Б', w.f1, w.m1);
    w.sib.setSibling(a, b, { twin: true });
    expect(w.sib.siblingInfo(a, b)).toMatchObject({ nature: 'Рідні', derived: 'Рідні', twin: true, conflicts: [] });
    const text = w.md.entityMarkdown(w.store.get(a)!);
    expect(text).toContain('[[Б]] (рідні, близнюки)');
  });
  it('правка друга на 1.3.0 не стирає ознаку близнюків', async () => {
    const w = await world();
    const id = w.sib.setSibling(person(w, 'А'), person(w, 'Б'), { nature: 'Рідні', twin: true });
    const { twin: _gone, ...old } = w.store.get(id)!;
    expect(w.store.keepNewFields({ ...old, notes: 'x' })).toMatchObject({ twin: '1', nature: 'Рідні', notes: 'x' });
  });
});

describe('суперечності лише показуються', () => {
  it('кожен вид звіряється з відомими батьками', async () => {
    const w = await world();
    const a = w.kid('А', w.f1, w.m1), same = w.kid('Б', w.f1, w.m1), dad = w.kid('В', w.f1, w.m2), none = w.kid('Г', w.f2, w.m2), free = w.kid('Ґ');
    const c = (o: string, n: string, t = false) => w.sib.conflictsOf(a, o, n, t).length > 0;
    expect([c(same, 'Рідні'), c(dad, 'Рідні'), c(none, 'Рідні'), c(free, 'Рідні')]).toEqual([false, true, true, false]);
    expect([c(same, 'Єдинокровні'), c(dad, 'Єдинокровні'), c(none, 'Єдинокровні')]).toEqual([true, false, true]);
    expect([c(same, 'Єдиноутробні'), c(dad, 'Єдиноутробні')]).toEqual([true, true]);
    expect([c(dad, 'Зведені'), c(none, 'Зведені'), c(same, 'Усиновлені'), c(none, 'Усиновлені')]).toEqual([true, false, true, false]);
    expect([c(dad, '', true), c(free, 'Зведені', true), c(free, 'Рідні', true)]).toEqual([true, true, false]);
    expect(w.sib.conflictsOf(a, w.f1, 'Рідні', false)[0]).toContain('предком');
  });
  it('близнюки з різними роками народження', async () => {
    const w = await world();
    const a = person(w, 'А', '', '1100'), b = person(w, 'Б', '', '1101'), c = person(w, 'В', '', '1140');
    expect(w.sib.conflictsOf(a, b, 'Рідні', true)).toEqual([]);
    expect(w.sib.conflictsOf(a, c, 'Рідні', true)[0]).toContain('1100 і 1140');
  });
  it('батьки, додані пізніше, показують суперечність, але запису не змінюють', async () => {
    const w = await world();
    const a = w.kid('А', w.f1), b = w.kid('Б');
    const id = w.sib.setSibling(a, b, { nature: 'Рідні' });
    const before = JSON.stringify(w.store.get(id));
    w.kin.addParent(b, w.f2);
    expect(w.sib.siblingInfo(a, b).conflicts).toEqual(['різні батьки: Батько1 і Батько2']);
    expect(JSON.stringify(w.store.get(id))).toBe(before);
    expect(w.kin.familyOf(b).parents.map((p) => p.other!.id)).toEqual([w.f2]);
  });
  it('непевне батьківство суперечністю не вважається', async () => {
    const w = await world();
    const a = w.kid('А', w.f1), b = w.kid('Б', w.f2, '', '', 'Спірне');
    expect(w.sib.conflictsOf(a, b, 'Рідні', false)).toEqual([]);
  });
});

describe('на дереві', () => {
  it('пари без показаних батьків отримують лінію, зі спільним показаним батьком — ні', async () => {
    const w = await world();
    const a = w.kid('А', w.f1, w.m1), b = w.kid('Б', w.f1, w.m1), c = person(w, 'В'), e = person(w, 'Г');
    w.sib.setSibling(c, e, { nature: 'Рідні', twin: true });
    const links = (ids: string[]) => w.sib.siblingLinks(new Set(ids)).map((l) => [[l.a, l.b].sort().join(), l.style, l.joined, l.twin]);
    expect(links([a, b])).toEqual([[[a, b].sort().join(), 'full', false, false]]);
    expect(links([a, b, w.f1, c, e])).toEqual([[[c, e].sort().join(), 'full', false, true]]);
    w.sib.setSibling(a, b, { twin: true });
    expect(links([a, b, w.f1])).toEqual([[[a, b].sort().join(), 'full', true, true]]);
  });
  const P = (id: string) => ({ id, name: id, sub: '', year: null });
  const S = (a: string, b: string, style = 'full', twin = false, joined = false): SibEdge => ({ a, b, style, twin, joined });
  const ys = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
  it('дужка йде над іменами, шлюб — під ними; родичі поруч і в одному поколінні', () => {
    const people = ['a', 'b', 'c', 'w', 'x', 'y', 'z'].map(P);
    const l = layoutTree(people, [], [{ a: 'a', b: 'w', ended: false, informal: false }], { sibs: [S('a', 'b'), S('b', 'c'), S('c', 'x', 'step')] });
    const at = Object.fromEntries(l.nodes.map((n) => [n.id, n]));
    expect(l.sibs.map((s) => [s.style, [...s.people].sort().join('')]).sort()).toEqual([['full', 'abc'], ['step', 'cx']]);
    for (const s of l.sibs) expect(Math.max(...ys(s.d))).toBeLessThan(Math.max(...s.people.map((p) => at[p].y)));
    for (const p of l.paths) expect(Math.max(...ys(p.d))).toBeGreaterThan(at.a.y);
    expect(new Set(['a', 'b', 'c', 'x'].map((i) => at[i].gen)).size).toBe(1);
    expect(Math.min(...l.sibs.flatMap((s) => ys(s.d)))).toBeGreaterThan(0);
  });
  it('близнюки під спільними батьками мають лише подвійну дугу', () => {
    const e = (parent: string, child: string): ParentEdge => ({ parent, child, style: 'solid' });
    const l = layoutTree(['f', 'a', 'b'].map(P), [e('f', 'a'), e('f', 'b')], [], { sibs: [S('a', 'b', 'full', true, true)] });
    expect(l.sibs).toEqual([]);
    expect(l.twins).toHaveLength(1);
  });
  it('без братерських ліній розкладка та сама, що й раніше', () => {
    const e = (parent: string, child: string): ParentEdge => ({ parent, child, style: 'solid' });
    const args = [['f', 'a', 'b', 'c'].map(P), [e('f', 'a'), e('f', 'b'), e('a', 'c')], []] as const;
    const pick = (l: ReturnType<typeof layoutTree>) => l.nodes.map((n) => [n.id, n.x, n.y]);
    expect(pick(layoutTree(args[0] as any, args[1] as any, [], { sibs: [] }))).toEqual(pick(layoutTree(args[0] as any, args[1] as any, [])));
  });
  it('брат, що є нащадком (суперечні дані), не ламає розкладки', () => {
    const l = layoutTree(['a', 'b', 'c'].map(P), [{ parent: 'a', child: 'b', style: 'solid' }], [], { sibs: [S('a', 'b', 'full'), S('a', 'c', 'open')] });
    expect(l.nodes).toHaveLength(3);
    expect(l.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
  });
});
