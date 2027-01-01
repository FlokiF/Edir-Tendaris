// @vitest-environment jsdom
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';

async function app() {
  vi.resetModules();
  const store = await import('../src/lib/store');
  const backend = (await import('../src/lib/backend')).backend;
  await store.boot();
  opened.push(store);
  return { store, backend, kin: await import('../src/lib/kin'), md: await import('../src/lib/markdown'), mig: await import('../src/lib/migrate') };
}
// Відкладений запис одного тесту не має потрапити в наступний.
const opened: { flush(): Promise<void> }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
beforeEach(() => localStorage.clear());

async function family() {
  const d = await app();
  const father = d.store.create('character', { name: 'Отець', gender: 'Чоловік' });
  const one = d.store.create('character', { name: 'Перша дружина', gender: 'Жінка' });
  const two = d.store.create('character', { name: 'Друга дружина', gender: 'Жінка' });
  d.kin.addPartner(father, one);
  d.kin.addPartner(father, two);
  const kids = ['А', 'Б', 'В', 'Г', 'Д'].map((name) => d.store.create('character', { name }));
  kids.forEach((k, i) => d.kin.addParent(k, father, '', i === 1 ? 'Усиновлення' : 'Біологічне', i === 2 ? 'Позашлюбна' : ''));
  kids.forEach((k, i) => d.kin.addParent(k, i < 3 ? one : two, '', 'Біологічне'));
  d.kin.addParent(kids[0], '', 'Мати', 'Невстановлене');
  const roles = () => kids.map((k) => d.kin.parentRole(d.kin.familyOf(k).parents.find((p) => p.other?.id === father)!.rec!));
  return { ...d, father, one, two, kids, roles };
}

describe('роль батьків визначається статтю', () => {
  it('один батько й п’ятеро дітей: зміна статі змінює роль у всіх', async () => {
    const f = await family();
    expect(f.roles()).toEqual(Array(5).fill('Батько'));
    f.store.patch(f.father, { gender: 'Жінка' });
    expect(f.roles()).toEqual(Array(5).fill('Мати'));
    for (const gender of ['', 'Інше']) {
      f.store.patch(f.father, { gender });
      expect(f.roles()).toEqual(Array(5).fill(''));
    }
    f.store.patch(f.father, { gender: 'Чоловік' });
    expect(f.roles()).toEqual(Array(5).fill('Батько'));
  });
  it('експорт показує ту саму роль у кожної дитини від різних партнерів, нове ім’я теж', async () => {
    const f = await family();
    f.store.patch(f.father, { gender: 'Жінка', name: 'Нове ім’я' });
    for (const id of f.kids) {
      const text = f.md.entityMarkdown(f.store.get(id)!);
      expect(text).not.toContain('**Батько:**');
      expect(text.match(/\*\*Мати:\*\*.*/)![0]).toContain('[[Нове ім’я]]');
      expect(text).not.toContain('Отець');
    }
  });
  it('усиновлення, позашлюбність і невідомі батьки не змінюються, дублікатів немає', async () => {
    const f = await family();
    const snapshot = () => f.store.list('kin').map((k) => [k.id, k.a, k.b, k.nature, k.legit].join('|')).sort();
    const before = snapshot();
    const people = f.store.list('character').length;
    f.store.patch(f.father, { gender: 'Жінка', bio: 'інше', born: '12' });
    expect(snapshot()).toEqual(before);
    expect(f.store.list('character')).toHaveLength(people);
    const unknown = f.kin.familyOf(f.kids[0]).parents.find((p) => !p.other)!;
    expect(unknown.rec!.a).toBe('');
    expect(f.kin.parentRole(unknown.rec!)).toBe('Мати');
    // Повторне додавання того самого з батьків не створює другого запису.
    f.kin.addParent(f.kids[1], f.father);
    expect(snapshot()).toEqual(before);
    expect(f.store.list('kin').find((k) => k.b === f.kids[1] && k.a === f.father)!.nature).toBe('Усиновлення');
  });
});

describe('міграція ролей із 1.0.0', () => {
  it('виправляє лише суперечності, робить знімок і нічого не вигадує', async () => {
    const f = await family();
    const nobody = f.store.create('character', { name: 'Без статі' });
    f.kin.addParent(f.kids[4], nobody);
    // Стан, який залишала версія 1.0.0: стать змінили, а роль у зв’язку лишилася старою.
    const rec = (parent: string, child: string) => f.store.list('kin').find((k) => k.type === 'parent' && k.a === parent && k.b === child)!;
    f.store.patch(rec(f.father, f.kids[2]).id, { role: 'Мати' });
    f.store.patch(rec(nobody, f.kids[4]).id, { role: 'Мати' });
    const before = { ...rec(f.father, f.kids[2]) };
    await f.store.flush();

    const report = (await f.mig.migrate110())!;
    expect(report.fixed.map((x) => [x.from, x.to])).toEqual([['Мати', 'Батько']]);
    const after = rec(f.father, f.kids[2]);
    expect(after.role).toBe('Батько');
    for (const k of ['a', 'b', 'nature', 'legit', 'start', 'end', 'notes'] as const) expect(after[k]).toBe(before[k]);
    expect(f.store.get(nobody)!.gender).toBe('');
    expect(rec(nobody, f.kids[4]).role).toBe('Мати');
    expect((await f.backend.snapshotList()).some((s) => s.name.includes('before-migration-110'))).toBe(true);
    expect(f.mig.unresolvedRoles().map((x) => [x.parent.id, x.role])).toEqual([[nobody, 'Мати']]);
    f.mig.confirmGender(f.mig.unresolvedRoles()[0]);
    expect(f.store.get(nobody)!.gender).toBe('Жінка');
    expect(f.mig.unresolvedRoles()).toEqual([]);
    // Другий запуск нічого не робить.
    expect((await f.mig.migrate110())!.at).toBe(report.at);
  });
});
