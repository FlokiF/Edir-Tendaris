// Контракти майбутнього сервера, версія 1. Тут лише форми даних і перелік дій: жодного мережевого коду в програмі немає.
// Сервер реалізує OnlineApi; перевірку контракту виконує сервер у пам’яті з tests/support/memoryServer.ts.
import type { Entity, VV } from '../model';
import type { Role, SystemRoles } from '../roles';
import type { SettingsSnapshot } from '../settingScope';

export const ONLINE_API = 1;

/** Користувач сервера. Пароль сюди не входить: його знає лише сервер (у вигляді Argon2id-хешу). */
export interface ServerUser { id: string; login: string; createdAt: string; status: 'active' | 'suspended' }
/** Те, що бачать інші, і те, що їде з користувачем. rev — для виявлення одночасних змін. */
export interface Profile { userId: string; displayName: string; avatarId: string | null; language: 'uk'; settings: SettingsSnapshot; rev: number }
export interface Device { id: string; userId: string; name: string; platform: 'windows' | 'android' | 'ios' | 'other'; appVersion: string; createdAt: string; lastSeenAt: string; revokedAt: string | null }
/** Сеанс прив’язаний до пристрою: втрачений комп’ютер можна від’єднати окремо. */
export interface Session { id: string; userId: string; deviceId: string; createdAt: string; expiresAt: string }
/** Короткий жетон доступу живе в пам’яті; довгий — лише в сховищі секретів системи (TokenVault). */
export interface Tokens { access: string; accessExpiresAt: string; refresh: string }

/** Сховище секретів операційної системи. У базу, налаштування й журнали жетони не потрапляють ніколи. */
export interface TokenVault { load(): Promise<string | null>; store(refresh: string): Promise<void>; clear(): Promise<void> }

/** uid — той самий спільний ідентифікатор, яким усесвіт уже позначено в папці обміну. */
export interface CloudUniverse { uid: string; name: string; ownerId: string; createdAt: string; head: number; /** Заповнено — у кошику сервера, ще можна повернути. */ deletedAt: string | null }
export interface Membership { universe: string; userId: string; role: Role; systems?: SystemRoles; joinedAt: string; invitedBy: string | null }
export interface Invite {
  id: string; universe: string; role: Exclude<Role, 'owner'>; systems?: SystemRoles; createdBy: string; createdAt: string; expiresAt: string;
  maxUses: number; uses: number; revokedAt: string | null; /** Якщо задано, прийняти може лише цей користувач. */ forLogin: string | null;
}

/** Один запис у потоці змін усесвіту. seq дає сервер, vv рахує пристрій — так само, як в обміні через папку. */
export interface Change { seq: number; entity: Entity; by: string; device: string; at: string }
export interface PullResult { changes: Change[]; head: number; more: boolean }
/** known — версія, яку пристрій бачив востаннє. Якщо на сервері вже інша паралельна, запис повертається як conflict. */
export interface PushItem { entity: Entity; known: VV | null }
export interface PushResult { accepted: string[]; conflicts: { id: string; server: Entity }[]; head: number }
export interface CloudSnapshot { id: string; universe: string; createdAt: string; reason: 'daily' | 'before-restore' | 'manual'; records: number }

export type ApiErrorCode = 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'invalid' | 'expired' | 'rate-limited' | 'upgrade-required' | 'unavailable';
export class ApiError extends Error { constructor(readonly code: ApiErrorCode, message: string, readonly retryAfter?: number) { super(message); this.name = 'ApiError'; } }

export interface OnlineApi {
  /** Найстаріша й чинна версії контракту: стара програма дізнається, що їй час оновитися. */
  version(): Promise<{ api: number; minApi: number; time: string }>;
  auth: {
    /** recovery показується один раз. */
    register(login: string, password: string, device: Pick<Device, 'id' | 'name' | 'platform' | 'appVersion'>): Promise<{ user: ServerUser; tokens: Tokens; recovery: string }>;
    login(login: string, password: string, device: Pick<Device, 'id' | 'name' | 'platform' | 'appVersion'>): Promise<{ user: ServerUser; tokens: Tokens }>;
    /** Довгий жетон одноразовий: повторне використання старого закриває весь сеанс. */
    refresh(token: string): Promise<Tokens>;
    logout(): Promise<void>;
    changePassword(old: string, next: string): Promise<void>;
    recover(login: string, code: string, next: string): Promise<{ recovery: string }>;
    devices(): Promise<Device[]>;
    revokeDevice(id: string): Promise<void>;
  };
  profile: { get(): Promise<Profile>; /** rev застарів — ApiError('conflict'): прочитати, об’єднати, повторити. */ put(p: Pick<Profile, 'displayName' | 'avatarId' | 'settings' | 'rev'>): Promise<Profile> };
  universes: {
    list(): Promise<{ universe: CloudUniverse; membership: Membership }[]>;
    /** Повторне створення того самого uid власником повертає наявний усесвіт. */
    create(uid: string, name: string): Promise<CloudUniverse>;
    remove(uid: string): Promise<void>;
    restore(uid: string): Promise<CloudUniverse>;
    snapshots(uid: string): Promise<CloudSnapshot[]>;
    restoreSnapshot(uid: string, snapshot: string): Promise<{ head: number }>;
  };
  members: { list(uid: string): Promise<Membership[]>; set(uid: string, userId: string, role: Role, systems?: SystemRoles): Promise<Membership>; remove(uid: string, userId: string): Promise<void> };
  invites: {
    /** code повертається лише тут; сервер зберігає його хеш. */
    create(uid: string, i: Pick<Invite, 'role' | 'maxUses' | 'forLogin' | 'systems'> & { hours: number }): Promise<{ invite: Invite; code: string }>;
    list(uid: string): Promise<Invite[]>;
    preview(code: string): Promise<{ universe: string; name: string; role: Role; from: string }>;
    accept(code: string): Promise<Membership>;
    revoke(id: string): Promise<void>;
  };
  sync: { pull(uid: string, since: number, limit: number): Promise<PullResult>; push(uid: string, items: PushItem[]): Promise<PushResult> };
  attachments: { missing(uid: string, ids: string[]): Promise<string[]>; put(uid: string, id: string, mime: string, name: string, base64: string): Promise<void>; get(uid: string, id: string): Promise<{ mime: string; name: string; data: string }> };
}
