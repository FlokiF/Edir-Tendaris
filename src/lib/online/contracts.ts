// Контракт сервера, версія 1: форми даних і перелік дій. Його виконує server/, а програма говорить лише через OnlineApi,
// тому переїзд із HomeDroid на інший хостинг не зачіпає ні обміну, ні інтерфейсу.
import type { Entity, VV } from '../model';
import type { Role } from '../roles';
import type { SettingsSnapshot } from '../settingScope';

export const ONLINE_API = 1;

/** Користувач сервера. Пароль сюди не входить: його знає лише сервер, і то як scrypt-хеш із сіллю. */
export interface ServerUser { id: string; login: string; createdAt: string; status: 'active' | 'suspended'; /** Власник сервера. */ owner: boolean; canInvite: boolean }
export interface Profile { userId: string; displayName: string; avatarId: string | null; language: 'uk'; settings: SettingsSnapshot; rev: number }
export interface Device { id: string; userId: string; name: string; platform: string; appVersion: string; createdAt: string; lastSeenAt: string; revokedAt: string | null; current: boolean }
export type DeviceInfo = Pick<Device, 'id' | 'name' | 'platform' | 'appVersion'>;
/** Короткий жетон доступу живе в пам’яті; довгий — лише в сховищі секретів системи. У вікно програми не потрапляє жоден. */
export interface Tokens { access: string; accessExpiresAt: string; refresh: string }

export interface ServerInfo { app: 'edir-server'; api: number; minApi: number; version: string; id: string; /** Змінюється, коли базу повернуто з копії. */ epoch: string; /** Власника ще немає. */ setup: boolean; time: string; /** Адреса https для тих, у кого немає Tailscale. */ publicAddress?: string | null }
export interface CloudUniverse { uid: string; name: string; ownerId: string; createdAt: string; head: number; deletedAt: string | null }
export interface Membership { universe: string; userId: string; login: string; role: Role; joinedAt: string; invitedBy: string | null }
export interface Invite {
  id: string; /** null — лише акаунт на сервері, без усесвіту. */ universe: string | null; role: Role; createdBy: string; createdAt: string; expiresAt: string;
  maxUses: number; uses: number; revokedAt: string | null; forLogin: string | null;
}

/** Один запис у потоці змін. seq дає сервер, vv рахує пристрій — так само, як в обміні через папку. */
export interface Change { seq: number; entity: Entity; /** Ім’я автора та назва його пристрою. */ by: string; device: string; at: string }
export interface PullResult { changes: Change[]; head: number; more: boolean; epoch: string; role: Role }
export interface PushItem { entity: Entity }
export interface PushResult { accepted: { id: string; seq: number }[]; conflicts: { id: string; server: Entity; seq: number; by: string; device: string }[]; head: number; epoch: string }
export interface HistoryItem { seq: number; id: string; kind: string; action: 'create' | 'update' | 'delete' | 'restore' | 'purge'; title: string; at: string; by: string; device: string; /** Чи збережено саму версію. */ kept: boolean }
export interface CloudBackup { name: string; at: string; reason: string; size: number }
export interface ServerStatus { version: string; startedAt: string; size: number; free: number; users: number; universes: number; records: number; attachments: number; lastBackup: string | null; recovered: { at: number; from: string; why: string } | null }

export type ApiErrorCode = 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'invalid' | 'expired' | 'rate-limited' | 'upgrade-required' | 'unavailable';
export class ApiError extends Error { constructor(readonly code: ApiErrorCode, message: string, readonly retryAfter?: number) { super(message); this.name = 'ApiError'; } }

export type NewInvite = { universe: string | null; role: Role; hours: number; maxUses: number; forLogin: string | null };
export interface OnlineApi {
  version(): Promise<ServerInfo>;
  me(): Promise<ServerUser>;
  changePassword(old: string, next: string): Promise<{ recovery: string }>;
  devices: { list(): Promise<Device[]>; revoke(id: string): Promise<void> };
  profile: { get(): Promise<Profile>; /** rev застарів — «conflict»: прочитати, об’єднати, повторити. */ put(p: Pick<Profile, 'displayName' | 'settings' | 'rev'>): Promise<Profile> };
  universes: {
    list(): Promise<{ universe: CloudUniverse; membership: Membership; members: number }[]>;
    /** Повторне створення того самого uid власником повертає наявний усесвіт. */
    create(uid: string, name: string): Promise<CloudUniverse>;
    remove(uid: string): Promise<void>;
    restore(uid: string): Promise<CloudUniverse>;
  };
  members: { list(uid: string): Promise<Membership[]>; set(uid: string, userId: string, role: Role): Promise<Membership>; remove(uid: string, userId: string): Promise<void> };
  invites: {
    /** code видно лише тут; сервер зберігає його хеш. */
    create(i: NewInvite): Promise<{ invite: Invite; code: string }>;
    list(uid: string | null): Promise<Invite[]>;
    preview(code: string): Promise<{ universe: string | null; name: string | null; role: Role; from: string }>;
    accept(code: string): Promise<Membership>;
    revoke(id: string): Promise<void>;
  };
  sync: {
    head(uid: string): Promise<{ head: number; epoch: string; role: Role }>;
    pull(uid: string, since: number, limit: number): Promise<PullResult>;
    push(uid: string, items: PushItem[]): Promise<PushResult>;
    history(uid: string, entity: string | null, before: number, limit: number): Promise<HistoryItem[]>;
    version(uid: string, entity: string, seq: number): Promise<Entity | null>;
  };
  attachments: { missing(uid: string, ids: string[]): Promise<string[]>; put(uid: string, id: string, f: { mime: string; name: string; data: string }): Promise<void>; get(uid: string, id: string): Promise<{ mime: string; name: string; data: string }> };
  admin: {
    status(): Promise<ServerStatus>;
    setPublic(address: string | null): Promise<ServerInfo>;
    users(): Promise<(ServerUser & { lastSeenAt: string | null })[]>;
    setUser(id: string, p: { canInvite?: boolean; status?: 'active' | 'suspended' }): Promise<ServerUser>;
    /** Одноразовий код на добу: нового пароля власник не бачить. */
    resetUser(id: string): Promise<{ login: string; code: string; expiresAt: string }>;
    backups(): Promise<CloudBackup[]>;
    backup(): Promise<CloudBackup>;
    restore(name: string): Promise<ServerInfo>;
  };
}
export type { VV };
