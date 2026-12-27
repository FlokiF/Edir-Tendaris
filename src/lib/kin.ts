// Родинні зв'язки. Батьки, партнери, діти та брати й сестри виводяться з записів kin,
// тож у персонажа може бути скільки завгодно батьків і партнерів.
import { create, get, list, patch, trash } from './store';
import type { Entity } from './model';

export const kinList = () => list('kin').filter((k) => (k.a === '' || get(k.a)) && get(k.b));

/* Роль «батько» чи «мати» не є окремою властивістю зв'язку: її визначає стать персонажа.
   Збережене в записі kin.role враховується лише для невідомого з батьків. */
export type ParentRole = 'Батько' | 'Мати' | '';
export const roleByGender = (gender: string | undefined): ParentRole => (gender === 'Чоловік' ? 'Батько' : gender === 'Жінка' ? 'Мати' : '');
export function parentRole(rec: Entity): ParentRole {
  if (!rec.a) return rec.role === 'Батько' || rec.role === 'Мати' ? rec.role : '';
  return roleByGender(get(rec.a)?.gender);
}

export interface Rel { rec: Entity | null; other: Entity | null; note?: string }

export function familyOf(id: string) {
  const all = kinList();
  const parents: Rel[] = all.filter((k) => k.type === 'parent' && k.b === id).map((k) => ({ rec: k, other: get(k.a) }));
  const children: Rel[] = all.filter((k) => k.type === 'parent' && k.a === id).map((k) => ({ rec: k, other: get(k.b) }));
  const partners: Rel[] = all.filter((k) => k.type === 'partner' && (k.a === id || k.b === id)).map((k) => ({ rec: k, other: get(k.a === id ? k.b : k.a) }));
  const parentIds = new Set(parents.map((p) => p.other?.id).filter(Boolean));
  const sib = new Map<string, Rel>();
  for (const k of all) {
    if (k.type === 'parent' && k.a && parentIds.has(k.a) && k.b !== id && !sib.has(k.b)) {
      const theirs = all.filter((x) => x.type === 'parent' && x.b === k.b && x.a).map((x) => x.a);
      const shared = theirs.filter((a) => parentIds.has(a)).length;
      const half = shared < Math.max(parentIds.size, theirs.length);
      sib.set(k.b, { rec: null, other: get(k.b), note: half ? 'неповнорідні або різні відомі батьки' : 'спільні батьки' });
    }
  }
  for (const k of all) {
    if (k.type === 'sibling' && (k.a === id || k.b === id)) {
      const o = k.a === id ? k.b : k.a;
      if (o) sib.set(o, { rec: k, other: get(o), note: 'вказано вручну' });
    }
  }
  return { parents, children, partners, siblings: [...sib.values()] };
}

/** Чи є anc предком id (щоб не створити коло в родоводі). */
export function isAncestor(anc: string, id: string): boolean {
  const all = kinList().filter((k) => k.type === 'parent');
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const k of all) {
      if (k.b !== cur || !k.a || seen.has(k.a)) continue;
      if (k.a === anc) return true;
      seen.add(k.a);
      stack.push(k.a);
    }
  }
  return false;
}

export function addParent(childId: string, parentId: string, role = '', nature = '', legit = ''): string | null {
  if (parentId && (parentId === childId || isAncestor(childId, parentId))) return 'Так вийшло б коло: ця людина вже є нащадком.';
  if (parentId) role = roleByGender(get(parentId)?.gender) || role;
  const exists = kinList().find((k) => k.type === 'parent' && k.a === parentId && k.b === childId && (parentId || k.role === role));
  if (exists) patch(exists.id, { role: role || exists.role, nature: nature || exists.nature, legit: legit || exists.legit });
  else create('kin', { type: 'parent', a: parentId, b: childId, role, nature, legit });
  return null;
}
export function addPartner(a: string, b: string, data: Record<string, string> = {}): string | null {
  if (a === b) return 'Персонаж не може бути власним партнером.';
  // Повторний шлюб тієї ж пари — окремий запис.
  create('kin', { type: 'partner', a, b, nature: 'Шлюб', ...data });
  return null;
}
export function addSibling(a: string, b: string) {
  if (a !== b && !familyOf(a).siblings.some((s) => s.other?.id === b)) create('kin', { type: 'sibling', a, b });
}
export const removeKin = (id: string) => trash(id);
