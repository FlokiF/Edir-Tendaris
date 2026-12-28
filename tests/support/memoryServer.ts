// Сервер у пам'яті: перевіряє, що контракт (src/lib/online/contracts.ts) можна виконати цілком. Лише для тестів,
// у програму не потрапляє. Паролі тут порівнюються через SHA-256 із сіллю; справжній сервер має взяти Argon2id.
import { createHash, randomBytes } from 'node:crypto';
import { ApiError, ONLINE_API, type Change, type CloudUniverse, type Device, type Invite, type Membership, type OnlineApi, type Profile, type ServerUser } from '../../src/lib/online/contracts';
import { checkAccept, checkNewInvite } from '../../src/lib/online/invites';
import { can, canAssign, canInSystem, type Role } from '../../src/lib/roles';
import { compareVV, sameContent } from '../../src/lib/merge';
import type { Entity } from '../../src/lib/model';

const token = () => randomBytes(24).toString('hex');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
type User = ServerUser & { salt: string; hash: string; recovery: string };

export class MemoryServer {
  now = Date.parse('2027-01-01T00:00:00Z');
  users = new Map<string, User>();
  devices: Device[] = [];
  sessions: { id: string; user: string; device: string; access: string; refresh: string; used: string[]; open: boolean }[] = [];
  profiles = new Map<string, Profile>();
  universes = new Map<string, CloudUniverse & { log: Change[]; files: Map<string, { mime: string; name: string; data: string }>; snaps: { id: string; at: string; entities: Entity[] }[] }>();
  members: Membership[] = [];
  invites: (Invite & { code: string })[] = [];
  iso = () => new Date(this.now).toISOString();
  /** Усе, що сервер зберіг: щоб перевірити, що секретів там немає. */
  dump = () => JSON.stringify([[...this.users.values()], this.devices, [...this.profiles.values()], this.invites]);

  /** Клієнт одного пристрою зі своїм сеансом. */
  client(): OnlineApi & { refreshToken(): string } {
    const s = this;
    let mine: { access: string; refresh: string } | null = null;
    const me = () => {
      const x = s.sessions.find((v) => v.open && v.access === mine?.access);
      const device = x && s.devices.find((d) => d.id === x.device && d.userId === x.user);
      if (!x || !device || device.revokedAt) throw new ApiError('unauthorized', 'Увійдіть знову.');
      return { user: s.users.get(x.user)!, session: x };
    };
    const role = (uid: string, id: string): Role | null => s.members.find((m) => m.universe === uid && m.userId === id)?.role ?? null;
    const world = (uid: string, action: Parameters<typeof can>[1]) => {
      const { user } = me(), w = s.universes.get(uid), r = role(uid, user.id);
      if (!w || !r) throw new ApiError('not-found', 'Такого всесвіту немає.');
      if (w.deletedAt && action !== 'delete-universe') throw new ApiError('not-found', 'Всесвіт видалено.');
      if (!can(r, action)) throw new ApiError('forbidden', 'Недостатньо прав.');
      return { w, user, role: r };
    };
    const open = (u: User, d: Pick<Device, 'id' | 'name' | 'platform' | 'appVersion'>) => {
      s.devices = [...s.devices.filter((x) => !(x.id === d.id && x.userId === u.id)), { ...d, userId: u.id, createdAt: s.iso(), lastSeenAt: s.iso(), revokedAt: null }];
      const x = { id: token(), user: u.id, device: d.id, access: token(), refresh: token(), used: [], open: true };
      s.sessions.push(x); mine = { access: x.access, refresh: x.refresh };
      return { access: x.access, refresh: x.refresh, accessExpiresAt: s.iso() };
    };
    const pub = ({ id, login, createdAt, status }: User): ServerUser => ({ id, login, createdAt, status });
    const byLogin = (login: string) => [...s.users.values()].find((u) => u.login.toLowerCase() === login.trim().toLowerCase());
    const latest = (w: { log: Change[] }) => { const m = new Map<string, Change>(); w.log.forEach((c) => m.set(c.entity.id, c)); return m; };
    return {
      refreshToken: () => mine!.refresh,
      async version() { return { api: ONLINE_API, minApi: 1, time: s.iso() }; },
      auth: {
        async register(login, password, device) {
          if (byLogin(login)) throw new ApiError('conflict', 'Такий логін уже є.');
          if (password.length < 10) throw new ApiError('invalid', 'Закороткий пароль.');
          const salt = token(), recovery = token(), id = `s${s.users.size + 1}`;
          const u: User = { id, login: login.trim(), createdAt: s.iso(), status: 'active', salt, hash: sha(salt + password), recovery: sha(salt + recovery) };
          s.users.set(id, u);
          s.profiles.set(id, { userId: id, displayName: '', avatarId: null, language: 'uk', settings: { schema: 1, settings: {}, lastUniverse: null }, rev: 0 });
          return { user: pub(u), tokens: open(u, device), recovery };
        },
        async login(login, password, device) { const u = byLogin(login); if (!u || u.hash !== sha(u.salt + password)) throw new ApiError('unauthorized', 'Неправильний логін або пароль.'); return { user: pub(u), tokens: open(u, device) }; },
        async refresh(t) {
          const stolen = s.sessions.find((x) => x.used.includes(t));
          if (stolen) { stolen.open = false; throw new ApiError('unauthorized', 'Сеанс закрито.'); }
          const x = s.sessions.find((v) => v.open && v.refresh === t);
          if (!x) throw new ApiError('unauthorized', 'Увійдіть знову.');
          x.used.push(t); x.access = token(); x.refresh = token(); mine = { access: x.access, refresh: x.refresh };
          return { access: x.access, refresh: x.refresh, accessExpiresAt: s.iso() };
        },
        async logout() { me().session.open = false; mine = null; },
        async changePassword(old, next) { const { user, session } = me(); if (user.hash !== sha(user.salt + old)) throw new ApiError('unauthorized', 'Поточний пароль неправильний.'); user.hash = sha(user.salt + next); s.sessions.forEach((x) => { if (x.user === user.id && x !== session) x.open = false; }); },
        async recover(login, code, next) { const u = byLogin(login); if (!u || u.recovery !== sha(u.salt + code)) throw new ApiError('unauthorized', 'Неправильний код.'); const recovery = token(); u.hash = sha(u.salt + next); u.recovery = sha(u.salt + recovery); s.sessions.forEach((x) => { if (x.user === u.id) x.open = false; }); return { recovery }; },
        async devices() { const { user } = me(); return s.devices.filter((d) => d.userId === user.id); },
        async revokeDevice(id) { const { user } = me(), d = s.devices.find((x) => x.id === id && x.userId === user.id); if (!d) throw new ApiError('not-found', 'Немає такого пристрою.'); d.revokedAt = s.iso(); },
      },
      profile: {
        async get() { return structuredClone(s.profiles.get(me().user.id)!); },
        async put(p) { const id = me().user.id, cur = s.profiles.get(id)!; if (p.rev !== cur.rev) throw new ApiError('conflict', 'Профіль змінено на іншому пристрої.'); const next = { ...cur, ...structuredClone(p), rev: cur.rev + 1 }; s.profiles.set(id, next); return structuredClone(next); },
      },
      universes: {
        async list() { const { user } = me(); return s.members.filter((m) => m.userId === user.id && !s.universes.get(m.universe)!.deletedAt).map((membership) => ({ universe: s.universes.get(membership.universe)!, membership })); },
        async create(uid, name) {
          const { user } = me(), old = s.universes.get(uid);
          if (old) { if (old.ownerId !== user.id) throw new ApiError('conflict', 'Цей всесвіт уже має іншого власника.'); return old; }
          const w = { uid, name, ownerId: user.id, createdAt: s.iso(), head: 0, deletedAt: null, log: [], files: new Map(), snaps: [] };
          s.universes.set(uid, w); s.members.push({ universe: uid, userId: user.id, role: 'owner', joinedAt: s.iso(), invitedBy: null });
          return w;
        },
        async remove(uid) { world(uid, 'delete-universe').w.deletedAt = s.iso(); },
        async restore(uid) { const { w } = world(uid, 'delete-universe'); w.deletedAt = null; return w; },
        async snapshots(uid) { return world(uid, 'view').w.snaps.map((x) => ({ id: x.id, universe: uid, createdAt: x.at, reason: 'manual' as const, records: x.entities.length })); },
        async restoreSnapshot(uid, id) {
          const { w, user } = world(uid, 'delete-universe'), snap = w.snaps.find((x) => x.id === id);
          if (!snap) throw new ApiError('not-found', 'Немає такої копії.');
          const cur = latest(w);
          for (const e of snap.entities) { const now = cur.get(e.id)?.entity; if (now && sameContent(now, e)) continue; w.log.push({ seq: ++w.head, entity: { ...e, vv: { ...(now?.vv || e.vv), server: (now?.vv.server || 0) + 1 } }, by: user.id, device: 'server', at: s.iso() }); }
          return { head: w.head };
        },
      },
      members: {
        async list(uid) { world(uid, 'view'); return s.members.filter((m) => m.universe === uid); },
        async set(uid, userId, next, systems) {
          const { role: actor } = world(uid, 'manage-members'), m = s.members.find((x) => x.universe === uid && x.userId === userId);
          if (!m) throw new ApiError('not-found', 'Немає такого учасника.');
          if (!canAssign(actor, m.role, next)) throw new ApiError('forbidden', 'Недостатньо прав.');
          if (m.role === 'owner' && next !== 'owner' && s.members.filter((x) => x.universe === uid && x.role === 'owner').length < 2) throw new ApiError('conflict', 'Має лишатися власник.');
          Object.assign(m, { role: next, systems }); return m;
        },
        async remove(uid, userId) {
          const { user } = me(), m = s.members.find((x) => x.universe === uid && x.userId === userId);
          if (!m) throw new ApiError('not-found', 'Немає такого учасника.');
          if (user.id !== userId && !canAssign(world(uid, 'manage-members').role, m.role, null)) throw new ApiError('forbidden', 'Недостатньо прав.');
          if (m.role === 'owner' && s.members.filter((x) => x.universe === uid && x.role === 'owner').length < 2) throw new ApiError('conflict', 'Має лишатися власник.');
          s.members = s.members.filter((x) => x !== m);
        },
      },
      invites: {
        async create(uid, i) {
          const { role: actor, user } = world(uid, 'invite'); checkNewInvite(actor, i);
          const code = token(), invite: Invite = { id: `i${s.invites.length + 1}`, universe: uid, role: i.role, systems: i.systems, createdBy: user.id, createdAt: s.iso(), expiresAt: new Date(s.now + i.hours * 36e5).toISOString(), maxUses: i.maxUses, uses: 0, revokedAt: null, forLogin: i.forLogin };
          s.invites.push({ ...invite, code: sha(code) }); return { invite, code };
        },
        async list(uid) { world(uid, 'invite'); return s.invites.filter((i) => i.universe === uid).map(({ code: _c, ...i }) => i); },
        async preview(code) { me(); const i = s.invites.find((x) => x.code === sha(code)); if (!i) throw new ApiError('not-found', 'Немає такого запрошення.'); return { universe: i.universe, name: s.universes.get(i.universe)!.name, role: i.role, from: s.users.get(i.createdBy)!.login }; },
        async accept(code) {
          const { user } = me(), i = s.invites.find((x) => x.code === sha(code));
          if (!i) throw new ApiError('not-found', 'Немає такого запрошення.');
          if (checkAccept(i, user.login, role(i.universe, user.id), s.now) === 'join') { i.uses++; s.members.push({ universe: i.universe, userId: user.id, role: i.role, systems: i.systems, joinedAt: s.iso(), invitedBy: i.createdBy }); }
          return s.members.find((m) => m.universe === i.universe && m.userId === user.id)!;
        },
        async revoke(id) { const i = s.invites.find((x) => x.id === id); if (!i) throw new ApiError('not-found', 'Немає такого запрошення.'); world(i.universe, 'invite'); i.revokedAt = s.iso(); },
      },
      sync: {
        async pull(uid, since, limit) { const { w } = world(uid, 'view'), all = w.log.filter((c) => c.seq > since), changes = all.slice(0, limit); return structuredClone({ changes, head: w.head, more: all.length > changes.length }); },
        async push(uid, items) {
          const { w, user, role: r } = world(uid, 'view'), device = me().session.device;
          const systems = s.members.find((m) => m.universe === uid && m.userId === user.id)!.systems;
          const accepted: string[] = [], conflicts: { id: string; server: Entity }[] = [];
          for (const { entity } of items) if (!canInSystem(r, systems, entity.kind === 'mod' ? entity.moduleId : 'core', 'edit')) throw new ApiError('forbidden', 'Недостатньо прав.');
          for (const { entity } of items) {
            const cur = latest(w).get(entity.id)?.entity, order = cur ? compareVV(entity.vv, cur.vv) : 'newer';
            if (order === 'newer') { w.log.push({ seq: ++w.head, entity: structuredClone(entity), by: user.id, device, at: s.iso() }); accepted.push(entity.id); }
            else if (order === 'concurrent' && !sameContent(cur!, entity)) conflicts.push({ id: entity.id, server: structuredClone(cur!) });
            else accepted.push(entity.id);
          }
          return { accepted, conflicts, head: w.head };
        },
      },
      attachments: {
        async missing(uid, ids) { const { w } = world(uid, 'view'); return ids.filter((i) => !w.files.has(i)); },
        async put(uid, id, mime, name, data) { world(uid, 'edit').w.files.set(id, { mime, name, data }); },
        async get(uid, id) { const f = world(uid, 'view').w.files.get(id); if (!f) throw new ApiError('not-found', 'Немає файлу.'); return f; },
      },
    };
  }
  snapshot(uid: string) { const w = this.universes.get(uid)!, m = new Map<string, Entity>(); w.log.forEach((c) => m.set(c.entity.id, c.entity)); const id = `snap${w.snaps.length + 1}`; w.snaps.push({ id, at: this.iso(), entities: structuredClone([...m.values()]) }); return id; }
}
