// Ролі у всесвіті та що вони дозволяють. Одна таблиця для програми, майбутнього сервера й доповнень.
export type Role = 'owner' | 'admin' | 'editor' | 'viewer';
export type Action = 'view' | 'edit' | 'invite' | 'manage-members' | 'manage-modules' | 'delete-universe';
const MAY: Record<Role, Action[]> = {
  owner: ['view', 'edit', 'invite', 'manage-members', 'manage-modules', 'delete-universe'],
  admin: ['view', 'edit', 'invite', 'manage-members', 'manage-modules'],
  editor: ['view', 'edit'],
  viewer: ['view'],
};
const RANK: Record<Role, number> = { owner: 3, admin: 2, editor: 1, viewer: 0 };
export const isRole = (r: unknown): r is Role => typeof r === 'string' && r in RANK;
export const can = (role: Role, action: Action): boolean => MAY[role].includes(action);
/** Кому можна змінити роль: лише нижчим за себе й не вище за себе. Власник може все. */
export const canAssign = (actor: Role, target: Role | null, next: Role | null): boolean =>
  can(actor, 'manage-members') && (actor === 'owner' || ((target === null || RANK[target] < RANK[actor]) && (next === null || RANK[next] < RANK[actor])));

/** Права на окремі системи всесвіту: один веде сесію, інший — лише бібліотеку. Без запису діє загальна роль. */
export type SystemRoles = Record<string, 'editor' | 'viewer'>;
export function canInSystem(role: Role, systems: SystemRoles | undefined, system: string, action: 'view' | 'edit'): boolean {
  if (role === 'owner' || role === 'admin') return true;
  return can(systems?.[system] ?? role, action);
}
export const ROLE_LABEL: Record<Role, string> = { owner: 'власник', admin: 'адміністратор', editor: 'редактор', viewer: 'лише перегляд' };
