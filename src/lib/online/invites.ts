// Правила запрошень: їх виконує сервер, а програма показує ті самі межі.
import { can, canAssign, type Role } from '../roles';
import { ApiError, type Invite } from './contracts';

export const MAX_HOURS = 24 * 30, MAX_USES = 50;
export function checkNewInvite(actor: Role, i: { role: Role; hours: number; maxUses: number }) {
  if (!can(actor, 'invite')) throw new ApiError('forbidden', 'Запрошувати можуть лише власник та адміністратор.');
  if (i.role === 'owner' || !canAssign(actor, null, i.role)) throw new ApiError('forbidden', 'Таку роль не можна надати запрошенням.');
  if (!(i.hours > 0 && i.hours <= MAX_HOURS) || !Number.isInteger(i.maxUses) || i.maxUses < 1 || i.maxUses > MAX_USES) throw new ApiError('invalid', 'Некоректний термін або кількість використань.');
}
/** current — роль, яку людина вже має: запрошення ніколи її не знижує й не витрачається дарма. */
export function checkAccept(i: Invite, login: string, current: Role | null, now: number): 'join' | 'already' {
  if (i.revokedAt) throw new ApiError('expired', 'Запрошення скасовано.');
  if (Date.parse(i.expiresAt) <= now) throw new ApiError('expired', 'Термін запрошення минув.');
  if (i.forLogin && i.forLogin.toLocaleLowerCase('uk') !== login.toLocaleLowerCase('uk')) throw new ApiError('forbidden', 'Це запрошення для іншої людини.');
  if (current) return 'already';
  if (i.uses >= i.maxUses) throw new ApiError('expired', 'Запрошення вже використано.');
  return 'join';
}

/** Одне запрошення: адреса сервера й код в одному рядку. Після «#» — те, що ніколи не потрапляє в мережеві журнали. */
export const inviteLink = (address: string, code: string) => `${address.replace(/\/+$/, '')}#${code}`;
/** Знаходить запрошення і в самому рядку, і в усьому скопійованому повідомленні. */
export function readInvite(text: string): { address: string; code: string } | null {
  const m = /(https?:\/\/[^\s#]+)#([A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4})+)/.exec(text);
  return m ? { address: m[1], code: m[2].toUpperCase() } : null;
}
