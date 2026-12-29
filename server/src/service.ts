// Уся поведінка сервера без мережі: кожна дія сама перевіряє, хто її просить і чи має він право.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ApiError, ONLINE_API, type ServerStatus } from '../../src/lib/online/contracts';
import { checkAccept, checkNewInvite } from '../../src/lib/online/invites';
import { can, canAssign, isRole, type Action, type Role } from '../../src/lib/roles';
import { compareVV, sameContent } from '../../src/lib/merge';
import type { Entity } from '../../src/lib/model';
import { backupDir, damaged, listBackups, makeBackup, meta, migrate, newEpoch, openDb, setMeta, tx, validBackupName, verify, type Conn } from './db';

declare const __SERVER_VERSION__: string;
export const VERSION = typeof __SERVER_VERSION__ === 'string' ? __SERVER_VERSION__ : 'dev';
const ACCESS_MS = 15 * 60_000, REFRESH_MS = 90 * 86_400_000, RESET_MS = 24 * 3_600_000;
export const MAX_ENTITY = 4 * 1024 * 1024, MAX_FILE = 16 * 1024 * 1024;
/** Скільки останніх версій запису лишається цілими: за ними об’єднуються правки, зроблені без зв’язку. */
const KEEP_VERSIONS = 200;

const token = (n = 32) => randomBytes(n).toString('base64url');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** Код, який людина переписує з екрана: без схожих знаків. */
const code = (groups: number) => Array.from({ length: groups }, () => Array.from(randomBytes(4), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')).join('-');
const plainCode = (s: string) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const fold = (s: string) => s.normalize('NFC').trim().toLocaleLowerCase('uk');
const iso = (ms: number) => new Date(ms).toISOString();
const isoOr = (ms: number | null) => (ms ? iso(ms) : null);
const bad = (m: string): never => { throw new ApiError('invalid', m); };
const okId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(v);

// scrypt N=2^15, r=8, p=3 — рекомендація OWASP; 32 МБ на перевірку телефон витримує.
const derive = (password: string, salt: string) => scryptSync(password.normalize('NFC'), Buffer.from(salt, 'hex'), 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString('hex');
const equal = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export interface DeviceInfo { id: string; name: string; platform: string; appVersion: string }
export interface Who { user: any; session: any }
type Row = Record<string, any>;

const AUTHORED = 'SELECT e.*, u.login, d.name device_name FROM entities e JOIN users u ON u.id = e.by_user LEFT JOIN devices d ON d.user = e.by_user AND d.id = e.device';

export class Service {
  c: Conn;
  now = () => Date.now();
  log: (line: string) => void = () => {};
  private fails = new Map<string, { n: number; until: number }>();
  private started = Date.now();
  readonly file: string;

  constructor(readonly dir: string) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = path.join(dir, 'edir-server.db');
    this.c = this.openSafe();
  }

  /** Пошкоджену базу не стираємо: відкладаємо поруч і піднімаємо останню справну копію. */
  private openSafe(): Conn {
    try {
      if (fs.existsSync(this.file)) verifyLive(this.file);
      const c = openDb(this.file);
      try { migrate(c, (from) => makeBackup(c, this.dir, `before-schema-${'abcdefghij'[from]}`)); } catch (e) { c.close(); throw e; }
      return c;
    } catch (e) {
      const text = (e as Error).message;
      // Лише справжнє пошкодження. Зайнята база чи брак місця — не привід повертатися до копії.
      if (!damaged(e) || !fs.existsSync(this.file)) throw e;
      const good = listBackups(this.dir).find((b) => { try { verify(path.join(backupDir(this.dir), b.name)); return true; } catch { return false; } });
      if (!good) throw new Error(`База пошкоджена (${text}), а справної копії немає. Файл не змінено: ${this.file}`);
      const aside = `${this.file}.broken-${Date.now()}`;
      for (const s of ['', '-wal', '-shm']) if (fs.existsSync(this.file + s)) fs.renameSync(this.file + s, aside + s);
      fs.copyFileSync(path.join(backupDir(this.dir), good.name), this.file);
      const c = openDb(this.file);
      migrate(c); newEpoch(c);
      setMeta(c, 'recovered', JSON.stringify({ at: Date.now(), from: good.name, why: text }));
      console.error(`Базу пошкоджено (${text}). Відновлено з копії ${good.name}; пошкоджену збережено як ${path.basename(aside)}.`);
      return c;
    }
  }
  close() { this.c.close(); }

  private one(sql: string, ...a: any[]): Row | undefined { return this.c.prepare(sql).get(...a) as Row | undefined; }
  private all(sql: string, ...a: any[]): Row[] { return this.c.prepare(sql).all(...a) as Row[]; }
  private run(sql: string, ...a: any[]) { return this.c.prepare(sql).run(...a); }

  epoch() { return meta(this.c, 'epoch')!; }
  hasOwner() { return !!this.one('SELECT 1 FROM users WHERE owner = 1'); }
  info() { return { app: 'edir-server', api: ONLINE_API, minApi: 1, version: VERSION, id: meta(this.c, 'id')!, epoch: this.epoch(), setup: !this.hasOwner(), time: iso(this.now()), publicAddress: meta(this.c, 'public') || null }; }

  /** Лише https: цією адресою підуть паролі через відкритий інтернет. */
  setPublic(w: Who, given: unknown) {
    this.admin(w);
    let address = '';
    if (given) {
      try { const u = new URL(String(given)); if (u.protocol === 'https:' && u.pathname === '/' && !u.username && !u.search && !u.hash) address = u.origin; } catch { /* нижче */ }
      if (!address) bad('Публічна адреса має починатися з https://.');
    }
    setMeta(this.c, 'public', address || null);
    return this.info();
  }

  /* ---------- Перше налаштування ---------- */
  /** Код бачить лише той, хто має доступ до HomeDroid. Діє, доки немає власника. */
  setupCode(): string | null {
    if (this.hasOwner()) return null;
    const c = code(4);
    setMeta(this.c, 'setup', sha(plainCode(c)));
    return c;
  }
  checkSetup(given: string) {
    if (this.hasOwner()) throw new ApiError('forbidden', 'Власник сервера вже є.');
    this.guard('setup');
    if (!equal(meta(this.c, 'setup') || '', sha(plainCode(given)))) { this.failed('setup'); throw new ApiError('unauthorized', 'Код налаштування неправильний. Візьміть останній код із журналу сервера в HomeDroid.'); }
  }
  setup(given: string, login: string, password: string, device: DeviceInfo) {
    this.checkSetup(given);
    return tx(this.c, () => { const r = this.addUser(login, password, true); setMeta(this.c, 'setup', null); return { ...r, tokens: this.openSession(r.user.id, device) }; });
  }

  /* ---------- Вхід ---------- */
  /** Звідки запит: його ставить http.ts перед кожним викликом. */
  from = '';
  /** Перевірка пароля навмисно дорога, тож без обмеження нею можна було б зайняти весь телефон. */
  private costly = new Map<string, { n: number; until: number }>();
  private spend() {
    const now = this.now();
    for (const [key, max] of [[this.from, 20], ['*', 90]] as const) {
      const c = this.costly.get(key), next = c && c.until > now ? c : { n: 0, until: now + 60_000 };
      if (++next.n > max) throw new ApiError('rate-limited', 'Забагато спроб. Зачекайте хвилину.', Math.ceil((next.until - now) / 1000));
      this.costly.set(key, next);
    }
    if (this.costly.size > 5000) this.costly.clear();
  }
  /** Окремо за адресою: чужі невдалі спроби не мають замикати вхід справжньому власникові логіна. */
  private guard(key: string) { this.hold(`${key}|${this.from}`, 5); this.hold(key, 60); }
  private failed(key: string) { this.fault(`${key}|${this.from}`, 4); this.fault(key, 59); }
  private forgive(key: string) { this.fails.delete(`${key}|${this.from}`); this.fails.delete(key); }
  private hold(key: string, max: number) {
    const f = this.fails.get(key);
    if (f && f.n >= max && f.until > this.now()) throw new ApiError('rate-limited', 'Забагато спроб. Зачекайте кілька хвилин.', Math.ceil((f.until - this.now()) / 1000));
  }
  private fault(key: string, free: number) {
    const f = this.fails.get(key), n = f && f.until > this.now() ? f.n + 1 : 1;
    this.fails.set(key, { n, until: this.now() + 60_000 * Math.min(15, 2 ** Math.max(0, n - free)) });
    if (this.fails.size > 5000) this.fails.clear();
  }
  private addUser(login: string, password: string, owner = false) {
    const name = String(login ?? '').normalize('NFC').trim();
    if (name.length < 2 || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) bad('Логін має містити від 2 до 40 знаків.');
    checkPassword(password);
    if (this.one('SELECT 1 FROM users WHERE folded = ?', fold(name))) throw new ApiError('conflict', 'Такий логін на сервері вже є.');
    const salt = randomBytes(16).toString('hex'), recovery = code(5), id = `s${randomBytes(9).toString('hex')}`;
    this.run('INSERT INTO users (id, login, folded, salt, hash, recovery, owner, can_invite, created) VALUES (?,?,?,?,?,?,?,?,?)', id, name, fold(name), salt, derive(password, salt), sha(salt + plainCode(recovery)), owner ? 1 : 0, owner ? 1 : 0, this.now());
    this.run('INSERT INTO profiles (user, name, settings, rev) VALUES (?,?,?,0)', id, name, JSON.stringify({ schema: 1, settings: {}, lastUniverse: null }));
    return { user: this.publicUser(this.one('SELECT * FROM users WHERE id = ?', id)!), recovery };
  }
  private publicUser(u: Row) { return { id: u.id, login: u.login, createdAt: iso(u.created), status: u.status, owner: !!u.owner, canInvite: !!u.can_invite }; }
  private openSession(user: string, d: DeviceInfo) {
    if (!okId(d?.id)) bad('Немає ідентифікатора пристрою.');
    const now = this.now(), text = (v: unknown, max: number) => String(v ?? '').slice(0, max);
    // Повторний вхід після від'єднання — це новий вхід із паролем, тож пристрій знову дозволено.
    this.run(`INSERT INTO devices (id, user, name, platform, app, created, seen) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(user, id) DO UPDATE SET name = excluded.name, platform = excluded.platform, app = excluded.app, seen = excluded.seen, revoked = NULL`, d.id, user, text(d.name, 80) || 'Комп’ютер', text(d.platform, 20), text(d.appVersion, 20), now, now);
    this.run('DELETE FROM sessions WHERE (user = ? AND device = ?) OR expires < ?', user, d.id, now);
    const access = token(), refresh = token();
    this.run('INSERT INTO sessions (id, user, device, access, access_until, refresh, expires, created) VALUES (?,?,?,?,?,?,?,?)', token(9), user, d.id, sha(access), now + ACCESS_MS, sha(refresh), now + REFRESH_MS, now);
    return { access, refresh, accessExpiresAt: iso(now + ACCESS_MS) };
  }
  register(invite: string, login: string, password: string, device: DeviceInfo) {
    this.guard('invite'); this.spend();
    return tx(this.c, () => {
      const i = this.inviteBy(invite);
      checkAccept(this.publicInvite(i), String(login ?? '').trim(), null, this.now());
      const r = this.addUser(login, password);
      this.useInvite(i, r.user.id);
      return { ...r, tokens: this.openSession(r.user.id, device) };
    });
  }
  login(login: string, password: string, device: DeviceInfo) {
    const key = `login:${fold(String(login ?? ''))}`;
    this.guard(key); this.spend();
    const u = this.one('SELECT * FROM users WHERE folded = ?', fold(String(login ?? '')));
    // Невідомий логін коштує стільки ж часу, скільки й неправильний пароль.
    const hash = derive(String(password ?? ''), u?.salt || '00'.repeat(16));
    if (!u || !equal(hash, u.hash)) { this.failed(key); throw new ApiError('unauthorized', 'Неправильний логін або пароль.'); }
    if (u.status !== 'active') throw new ApiError('forbidden', 'Доступ до сервера призупинено власником.');
    this.forgive(key);
    return { user: this.publicUser(u), tokens: tx(this.c, () => this.openSession(u.id, device)) };
  }
  refresh(given: string, app?: unknown) {
    const h = sha(String(given ?? '')), now = this.now();
    let s = this.one('SELECT * FROM sessions WHERE refresh = ?', h);
    if (!s) {
      const old = this.one('SELECT * FROM sessions WHERE previous = ?', h);
      // Відповідь могла загубитися дорогою: доки новим жетоном не скористалися, старий можна обміняти ще раз.
      if (old && !old.confirmed) s = old;
      else { if (old) this.run('DELETE FROM sessions WHERE id = ?', old.id); throw new ApiError('unauthorized', old ? 'Сеанс закрито: старий жетон використано вдруге. Увійдіть знову.' : 'Увійдіть знову.'); }
    }
    this.alive(s, now);
    if (typeof app === 'string' && app) this.run('UPDATE devices SET app = ? WHERE user = ? AND id = ?', app.slice(0, 20), s.user, s.device);
    const access = token(), refresh = token();
    this.run('UPDATE sessions SET access = ?, access_until = ?, refresh = ?, previous = ?, confirmed = 0, expires = ? WHERE id = ?', sha(access), now + ACCESS_MS, sha(refresh), h, now + REFRESH_MS, s.id);
    return { access, refresh, accessExpiresAt: iso(now + ACCESS_MS) };
  }
  private alive(s: Row, now: number): Row {
    const u = this.one('SELECT * FROM users WHERE id = ?', s.user), d = this.one('SELECT * FROM devices WHERE user = ? AND id = ?', s.user, s.device);
    if (!u || !d || d.revoked || s.expires < now) throw new ApiError('unauthorized', d?.revoked ? 'Цей пристрій від’єднано. Увійдіть знову.' : 'Увійдіть знову.');
    if (u.status !== 'active') throw new ApiError('forbidden', 'Доступ до сервера призупинено власником.');
    return u;
  }
  auth(access: string | undefined): Who {
    const s = access ? this.one('SELECT * FROM sessions WHERE access = ?', sha(access)) : undefined, now = this.now();
    if (!s || s.access_until < now) throw new ApiError('unauthorized', 'Увійдіть знову.');
    const user = this.alive(s, now);
    if (!s.confirmed) this.run('UPDATE sessions SET confirmed = 1 WHERE id = ?', s.id);
    const d = this.one('SELECT seen FROM devices WHERE user = ? AND id = ?', s.user, s.device)!;
    if (now - d.seen > 60_000) this.run('UPDATE devices SET seen = ? WHERE user = ? AND id = ?', now, s.user, s.device);
    return { user, session: s };
  }
  me(w: Who) { return this.publicUser(w.user); }
  logout(w: Who) { this.run('DELETE FROM sessions WHERE id = ?', w.session.id); }
  private setPassword(id: string, next: string, keep = '') {
    checkPassword(next);
    const salt = randomBytes(16).toString('hex'), recovery = code(5);
    this.run('UPDATE users SET salt = ?, hash = ?, recovery = ?, reset = NULL, reset_until = NULL WHERE id = ?', salt, derive(next, salt), sha(salt + plainCode(recovery)), id);
    this.run('DELETE FROM sessions WHERE user = ? AND id <> ?', id, keep);
    return recovery;
  }
  changePassword(w: Who, old: string, next: string) {
    this.spend();
    if (!equal(derive(String(old ?? ''), w.user.salt), w.user.hash)) throw new ApiError('invalid', 'Поточний пароль неправильний.');
    return { recovery: tx(this.c, () => this.setPassword(w.user.id, next, w.session.id)) };
  }
  /** Код відновлення самої людини або одноразовий код, який їй видав власник сервера. */
  recover(login: string, given: string, next: string) {
    const key = `recover:${fold(String(login ?? ''))}`;
    this.guard(key);
    const u = this.one('SELECT * FROM users WHERE folded = ?', fold(String(login ?? ''))), h = sha((u?.salt || '') + plainCode(given));
    if (!u || !(equal(h, u.recovery) || (u.reset && u.reset_until > this.now() && equal(h, u.reset)))) { this.failed(key); throw new ApiError('unauthorized', 'Неправильний логін або код.'); }
    this.forgive(key); this.forgive(`login:${u.folded}`);
    return { recovery: tx(this.c, () => this.setPassword(u.id, next)) };
  }
  devices(w: Who) { return this.all('SELECT * FROM devices WHERE user = ? ORDER BY seen DESC', w.user.id).map((d) => ({ id: d.id, userId: d.user, name: d.name, platform: d.platform, appVersion: d.app, createdAt: iso(d.created), lastSeenAt: iso(d.seen), revokedAt: isoOr(d.revoked), current: d.id === w.session.device })); }
  revokeDevice(w: Who, id: string) {
    if (!this.run('UPDATE devices SET revoked = ? WHERE user = ? AND id = ?', this.now(), w.user.id, id).changes) throw new ApiError('not-found', 'Немає такого пристрою.');
    this.run('DELETE FROM sessions WHERE user = ? AND device = ?', w.user.id, id);
  }

  /* ---------- Профіль ---------- */
  profile(w: Who) { const p = this.one('SELECT * FROM profiles WHERE user = ?', w.user.id)!; return { userId: w.user.id, displayName: p.name, avatarId: null, language: 'uk' as const, settings: JSON.parse(p.settings), rev: p.rev }; }
  putProfile(w: Who, p: Row) {
    const settings = JSON.stringify(p?.settings ?? null);
    if (!p?.settings || typeof p.settings !== 'object' || settings.length > 256 * 1024) bad('Некоректні налаштування.');
    if (!this.run('UPDATE profiles SET name = ?, settings = ?, rev = rev + 1 WHERE user = ? AND rev = ?', String(p.displayName ?? '').slice(0, 80), settings, w.user.id, Number(p.rev)).changes) throw new ApiError('conflict', 'Профіль змінено на іншому пристрої.');
    return this.profile(w);
  }

  /* ---------- Всесвіти та учасники ---------- */
  private role(uid: string, user: string): Role | null { const m = this.one('SELECT role FROM members WHERE universe = ? AND user = ?', uid, user); return m && isRole(m.role) ? m.role : null; }
  /** Чужий усесвіт і неіснуючий відповідають однаково: назви не витікають. */
  private world(w: Who, uid: string, action: Action, deletedToo = false) {
    const u = this.one('SELECT * FROM universes WHERE uid = ?', String(uid)), role = u && this.role(u.uid, w.user.id);
    if (!u || !role || (u.deleted && !deletedToo)) throw new ApiError('not-found', 'Такого всесвіту на сервері немає або доступ до нього закрито.');
    if (!can(role, action)) throw new ApiError('forbidden', 'Недостатньо прав для цієї дії.');
    return { u, role };
  }
  private cloud(u: Row) { return { uid: u.uid, name: u.name, ownerId: u.owner, createdAt: iso(u.created), head: u.head, deletedAt: isoOr(u.deleted) }; }
  private member(m: Row) { return { universe: m.universe, userId: m.user, login: m.login, role: m.role as Role, joinedAt: iso(m.joined), invitedBy: m.invited_by }; }
  universes(w: Who) {
    return this.all('SELECT u.*, m.role, m.joined, m.invited_by FROM universes u JOIN members m ON m.universe = u.uid WHERE m.user = ? AND (u.deleted IS NULL OR m.role = \'owner\') ORDER BY u.name', w.user.id)
      .map((r) => ({ universe: this.cloud(r), membership: this.member({ ...r, universe: r.uid, user: w.user.id, login: w.user.login }), members: Number(this.one('SELECT COUNT(*) n FROM members WHERE universe = ?', r.uid)!.n) }));
  }
  createUniverse(w: Who, uid: string, name: string) {
    if (typeof uid !== 'string' || !/^[A-Za-z0-9]{4,64}$/.test(uid) || uid === 'legacy') bad('Некоректний ідентифікатор усесвіту.');
    const title = String(name ?? '').trim().slice(0, 120) || 'Всесвіт без назви';
    return tx(this.c, () => {
      const old = this.one('SELECT * FROM universes WHERE uid = ?', uid);
      if (old) { if (old.owner !== w.user.id || old.deleted) throw new ApiError('conflict', old.deleted ? 'Цей усесвіт лежить у кошику сервера. Спершу поверніть його.' : 'Цей усесвіт уже має іншого власника.'); return this.cloud(old); }
      this.run('INSERT INTO universes (uid, name, owner, created) VALUES (?,?,?,?)', uid, title, w.user.id, this.now());
      this.run('INSERT INTO members (universe, user, role, joined) VALUES (?,?,\'owner\',?)', uid, w.user.id, this.now());
      return this.cloud(this.one('SELECT * FROM universes WHERE uid = ?', uid)!);
    });
  }
  removeUniverse(w: Who, uid: string) { this.world(w, uid, 'delete-universe'); this.run('UPDATE universes SET deleted = ? WHERE uid = ?', this.now(), uid); }
  restoreUniverse(w: Who, uid: string) { this.world(w, uid, 'delete-universe', true); this.run('UPDATE universes SET deleted = NULL WHERE uid = ?', uid); return this.cloud(this.one('SELECT * FROM universes WHERE uid = ?', uid)!); }
  members(w: Who, uid: string) { this.world(w, uid, 'view'); return this.all('SELECT m.*, u.login FROM members m JOIN users u ON u.id = m.user WHERE m.universe = ? ORDER BY m.joined', uid).map((m) => this.member(m)); }
  private lastOwner(uid: string) { return Number(this.one('SELECT COUNT(*) n FROM members WHERE universe = ? AND role = \'owner\'', uid)!.n) < 2; }
  setMember(w: Who, uid: string, user: string, next: unknown) {
    const { role: actor } = this.world(w, uid, 'manage-members'), current = this.role(uid, user);
    if (!isRole(next)) return bad('Невідома роль.');
    if (!current) throw new ApiError('not-found', 'Немає такого учасника.');
    if (!canAssign(actor, current, next)) throw new ApiError('forbidden', 'Недостатньо прав, щоб змінити цю роль.');
    if (current === 'owner' && next !== 'owner' && this.lastOwner(uid)) throw new ApiError('conflict', 'У всесвіту має лишатися власник.');
    tx(this.c, () => { this.run('UPDATE members SET role = ? WHERE universe = ? AND user = ?', next, uid, user); this.fixOwner(uid); });
    return this.members(w, uid).find((m) => m.userId === user) ?? null;
  }
  removeMember(w: Who, uid: string, user: string) {
    const self = user === w.user.id, { role: actor } = this.world(w, uid, self ? 'view' : 'manage-members'), current = this.role(uid, user);
    if (!current) throw new ApiError('not-found', 'Немає такого учасника.');
    if (!self && !canAssign(actor, current, null)) throw new ApiError('forbidden', 'Недостатньо прав, щоб прибрати цього учасника.');
    if (current === 'owner' && this.lastOwner(uid)) throw new ApiError('conflict', 'У всесвіту має лишатися власник.');
    tx(this.c, () => { this.run('DELETE FROM members WHERE universe = ? AND user = ?', uid, user); this.fixOwner(uid); });
  }
  private fixOwner(uid: string) {
    this.run(`UPDATE universes SET owner = (SELECT user FROM members WHERE universe = uid AND role = 'owner' ORDER BY joined LIMIT 1) WHERE uid = ? AND owner NOT IN (SELECT user FROM members WHERE universe = ? AND role = 'owner')`, uid, uid);
  }

  /* ---------- Запрошення ---------- */
  private publicInvite(i: Row) { return { id: i.id, universe: i.universe as string | null, role: i.role, createdBy: i.created_by, createdAt: iso(i.created), expiresAt: iso(i.expires), maxUses: i.max_uses, uses: i.uses, revokedAt: isoOr(i.revoked), forLogin: i.for_login as string | null }; }
  private inviteBy(given: string): Row {
    const i = this.one('SELECT * FROM invites WHERE code = ?', sha(plainCode(given)));
    if (!i) { this.failed('invite'); throw new ApiError('not-found', 'Такого запрошення немає. Перевірте код.'); }
    return i;
  }
  private useInvite(i: Row, user: string) {
    this.run('UPDATE invites SET uses = uses + 1 WHERE id = ?', i.id);
    if (i.universe) this.run('INSERT INTO members (universe, user, role, joined, invited_by) VALUES (?,?,?,?,?)', i.universe, user, i.role, this.now(), i.created_by);
  }
  createInvite(w: Who, i: Row) {
    if (!w.user.can_invite) throw new ApiError('forbidden', 'Запрошувати може власник сервера та ті, кому він це дозволив.');
    const uid = i?.universe ? String(i.universe) : null;
    const actor: Role = uid ? this.world(w, uid, 'invite').role : 'owner';
    if (!isRole(i?.role)) bad('Невідома роль.');
    checkNewInvite(actor, { role: i.role, hours: Number(i.hours), maxUses: Number(i.maxUses) });
    const c = code(4), id = `i${randomBytes(8).toString('hex')}`, now = this.now();
    this.run('INSERT INTO invites (id, code, universe, role, created_by, created, expires, max_uses, for_login) VALUES (?,?,?,?,?,?,?,?,?)', id, sha(plainCode(c)), uid, uid ? i.role : 'viewer', w.user.id, now, now + Number(i.hours) * 3_600_000, Number(i.maxUses), i.forLogin ? String(i.forLogin).trim().slice(0, 40) : null);
    return { invite: this.publicInvite(this.one('SELECT * FROM invites WHERE id = ?', id)!), code: c };
  }
  invites(w: Who, uid: string | null) {
    if (uid) { this.world(w, uid, 'invite'); return this.all('SELECT * FROM invites WHERE universe = ? ORDER BY created DESC LIMIT 100', uid).map((i) => this.publicInvite(i)); }
    return this.all('SELECT * FROM invites WHERE universe IS NULL AND (created_by = ? OR ?) ORDER BY created DESC LIMIT 100', w.user.id, w.user.owner).map((i) => this.publicInvite(i));
  }
  preview(given: string) {
    this.guard('invite');
    const i = this.inviteBy(given);
    checkAccept(this.publicInvite(i), i.for_login || '', null, this.now());
    return { universe: i.universe, name: i.universe ? this.one('SELECT name FROM universes WHERE uid = ?', i.universe)!.name : null, role: i.role as Role, from: this.one('SELECT login FROM users WHERE id = ?', i.created_by)!.login };
  }
  accept(w: Who, given: string) {
    this.guard('invite');
    return tx(this.c, () => {
      const i = this.inviteBy(given);
      if (!i.universe) throw new ApiError('invalid', 'Це запрошення лише для створення акаунта, а він у вас уже є.');
      if (this.one('SELECT deleted FROM universes WHERE uid = ?', i.universe)!.deleted) throw new ApiError('expired', 'Всесвіт із цього запрошення видалено.');
      if (checkAccept(this.publicInvite(i), w.user.login, this.role(i.universe, w.user.id), this.now()) === 'join') this.useInvite(i, w.user.id);
      return this.members(w, i.universe).find((m) => m.userId === w.user.id)!;
    });
  }
  revokeInvite(w: Who, id: string) {
    const i = this.one('SELECT * FROM invites WHERE id = ?', id);
    if (!i || (!w.user.owner && i.created_by !== w.user.id && !(i.universe && can(this.role(i.universe, w.user.id) || 'viewer', 'invite')))) throw new ApiError('not-found', 'Немає такого запрошення.');
    this.run('UPDATE invites SET revoked = coalesce(revoked, ?) WHERE id = ?', this.now(), id);
  }

  /* ---------- Обмін ---------- */
  pull(w: Who, uid: string, since: number, limit: number) {
    const { u, role } = this.world(w, uid, 'view'), n = Math.min(500, Math.max(1, limit || 200));
    const rows = this.all(`${AUTHORED} WHERE e.universe = ? AND e.seq > ? ORDER BY e.seq LIMIT ?`, uid, Math.max(0, since || 0), n + 1);
    // Не більше кількох мегабайтів за раз: повільний зв'язок не має починати велику сторінку спочатку.
    let size = 0; const page: Row[] = [];
    for (const r of rows.slice(0, n)) { size += r.data.length; if (page.length && size > 3_000_000) break; page.push(r); }
    return { changes: page.map((r) => ({ seq: r.seq, entity: JSON.parse(r.data) as Entity, by: r.login, device: r.device_name || r.device, at: iso(r.at) })), head: u.head, more: rows.length > page.length, epoch: this.epoch(), role };
  }
  head(w: Who, uid: string) { const { u, role } = this.world(w, uid, 'view'); return { head: u.head, epoch: this.epoch(), role }; }
  push(w: Who, uid: string, items: Row[]) {
    this.world(w, uid, 'edit');
    if (!Array.isArray(items) || items.length > 500) bad('Некоректний перелік змін.');
    const incoming = items.map((i) => checkEntity(i?.entity));
    return tx(this.c, () => {
      let head = Number(this.one('SELECT head FROM universes WHERE uid = ?', uid)!.head);
      const accepted: { id: string; seq: number }[] = [], conflicts: { id: string; server: Entity; seq: number; by: string; device: string }[] = [], now = this.now();
      for (const e of incoming) {
        const row = this.one(`${AUTHORED} WHERE e.universe = ? AND e.id = ?`, uid, e.id), cur = row && (JSON.parse(row.data) as Entity);
        const order = cur ? compareVV(e.vv, cur.vv) : 'newer';
        // Однакова версія з різним змістом можлива, якщо теку даних скопіювали на другий комп'ютер.
        if ((order === 'concurrent' || order === 'equal') && !sameContent(cur!, e)) { conflicts.push({ id: e.id, server: cur!, seq: row!.seq, by: row!.login, device: row!.device_name || row!.device }); continue; }
        // Та сама або старіша версія вже врахована: повторне надсилання нічого не додає.
        if (order === 'equal' || order === 'older') { accepted.push({ id: e.id, seq: row!.seq }); continue; }
        const next = order === 'concurrent' ? { ...e, vv: join(e.vv, cur!.vv) } : e, data = JSON.stringify(next);
        head++;
        const action = e.purged ? 'purge' : !cur ? 'create' : e.del && !cur.del ? 'delete' : !e.del && cur.del ? 'restore' : 'update';
        this.run(`INSERT INTO entities (universe, id, seq, kind, data, by_user, device, at) VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(universe, id) DO UPDATE SET seq = excluded.seq, kind = excluded.kind, data = excluded.data, by_user = excluded.by_user, device = excluded.device, at = excluded.at`, uid, e.id, head, e.kind, data, w.user.id, w.session.device, now);
        if (action === 'purge') this.run('UPDATE log SET data = NULL WHERE universe = ? AND id = ?', uid, e.id);
        this.run('INSERT INTO log (universe, seq, id, kind, action, data, by_user, device, at) VALUES (?,?,?,?,?,?,?,?,?)', uid, head, e.id, e.kind, action, data, w.user.id, w.session.device, now);
        this.run('UPDATE log SET data = NULL WHERE universe = ? AND id = ? AND data IS NOT NULL AND seq NOT IN (SELECT seq FROM log WHERE universe = ? AND id = ? ORDER BY seq DESC LIMIT ?)', uid, e.id, uid, e.id, KEEP_VERSIONS);
        if (e.id === 'project' && typeof e.name === 'string' && e.name.trim()) this.run('UPDATE universes SET name = ? WHERE uid = ?', e.name.trim().slice(0, 120), uid);
        accepted.push({ id: e.id, seq: head });
      }
      this.run('UPDATE universes SET head = ? WHERE uid = ?', head, uid);
      return { accepted, conflicts, head, epoch: this.epoch() };
    });
  }
  /** Хто, коли й що змінив. */
  history(w: Who, uid: string, entity: string | null, before: number, limit: number) {
    this.world(w, uid, 'view');
    return this.all(`SELECT l.seq, l.id, l.kind, l.action, l.at, l.device, l.data IS NOT NULL kept, u.login, d.name device_name,
        coalesce(json_extract(l.data, '$.name'), json_extract(l.data, '$.title'), json_extract(e.data, '$.name'), json_extract(e.data, '$.title'), '') title
      FROM log l JOIN users u ON u.id = l.by_user LEFT JOIN devices d ON d.user = l.by_user AND d.id = l.device LEFT JOIN entities e ON e.universe = l.universe AND e.id = l.id
      WHERE l.universe = ? AND (? IS NULL OR l.id = ?) AND l.seq < ? ORDER BY l.seq DESC LIMIT ?`, uid, entity, entity, before || Number.MAX_SAFE_INTEGER, Math.min(200, limit || 50))
      .map((r) => ({ seq: r.seq, id: r.id, kind: r.kind, action: r.action, title: String(r.title).slice(0, 200), at: iso(r.at), by: r.login, device: r.device_name || r.device, kept: !!r.kept }));
  }
  version(w: Who, uid: string, entity: string, seq: number): Entity | null {
    this.world(w, uid, 'view');
    const r = this.one('SELECT data FROM log WHERE universe = ? AND id = ? AND seq = ?', uid, entity, seq);
    return r?.data ? JSON.parse(r.data) : null;
  }

  /* ---------- Вкладення ---------- */
  missing(w: Who, uid: string, ids: unknown) {
    this.world(w, uid, 'view');
    if (!Array.isArray(ids) || ids.length > 5000 || !ids.every(okId)) return bad('Некоректний перелік вкладень.');
    const has = this.c.prepare('SELECT 1 FROM attachments WHERE universe = ? AND id = ?');
    return (ids as string[]).filter((i) => !has.get(uid, i));
  }
  putFile(w: Who, uid: string, id: string, f: Row) {
    this.world(w, uid, 'edit');
    if (!okId(id) || typeof f?.mime !== 'string' || !/^image\/[a-z0-9.+-]{1,40}$/.test(f.mime) || typeof f.data !== 'string') bad('Некоректне вкладення.');
    const bytes = Buffer.from(f.data, 'base64');
    if (!bytes.length || bytes.length > MAX_FILE) bad('Зображення порожнє або більше за 16 МБ.');
    this.run('INSERT OR IGNORE INTO attachments (universe, id, mime, name, data, by_user, at) VALUES (?,?,?,?,?,?,?)', uid, id, f.mime, String(f.name ?? '').slice(0, 200), bytes, w.user.id, this.now());
  }
  getFile(w: Who, uid: string, id: string) {
    this.world(w, uid, 'view');
    const f = this.one('SELECT * FROM attachments WHERE universe = ? AND id = ?', uid, String(id));
    if (!f) throw new ApiError('not-found', 'Немає такого вкладення.');
    return { mime: f.mime as string, name: f.name as string, data: Buffer.from(f.data).toString('base64') };
  }

  /* ---------- Власник сервера ---------- */
  private admin(w: Who) { if (!w.user.owner) throw new ApiError('forbidden', 'Це може лише власник сервера.'); }
  users(w: Who) { this.admin(w); return this.all('SELECT u.*, (SELECT MAX(seen) FROM devices d WHERE d.user = u.id) seen FROM users u ORDER BY created').map((u) => ({ ...this.publicUser(u), lastSeenAt: isoOr(u.seen) })); }
  setUser(w: Who, id: string, p: Row) {
    this.admin(w);
    const u = this.one('SELECT * FROM users WHERE id = ?', id);
    if (!u) throw new ApiError('not-found', 'Немає такого користувача.');
    if (u.owner) throw new ApiError('forbidden', 'Власника сервера змінити не можна.');
    if (typeof p?.canInvite === 'boolean') this.run('UPDATE users SET can_invite = ? WHERE id = ?', p.canInvite ? 1 : 0, id);
    if (p?.status === 'active' || p?.status === 'suspended') { this.run('UPDATE users SET status = ? WHERE id = ?', p.status, id); if (p.status === 'suspended') this.run('DELETE FROM sessions WHERE user = ?', id); }
    return this.publicUser(this.one('SELECT * FROM users WHERE id = ?', id)!);
  }
  resetUser(w: Who, id: string) { this.admin(w); return this.issueReset(id); }
  /** Одноразовий код на добу: людина сама задає новий пароль, власник його не знає. */
  issueReset(id: string) {
    const u = this.one('SELECT * FROM users WHERE id = ?', id);
    if (!u) throw new ApiError('not-found', 'Немає такого користувача.');
    const c = code(5), until = this.now() + RESET_MS;
    this.run('UPDATE users SET reset = ?, reset_until = ? WHERE id = ?', sha(u.salt + plainCode(c)), until, id);
    return { login: u.login as string, code: c, expiresAt: iso(until) };
  }
  ownerId() { return this.one('SELECT id FROM users WHERE owner = 1')?.id as string | undefined; }
  status(w: Who): ServerStatus {
    this.admin(w);
    const n = (t: string) => Number(this.one(`SELECT COUNT(*) n FROM ${t}`)!.n), disk = fs.statfsSync(this.dir);
    return { version: VERSION, startedAt: iso(this.started), size: fs.statSync(this.file).size, free: disk.bavail * disk.bsize, users: n('users'), universes: n('universes'), records: n('entities'), attachments: n('attachments'), lastBackup: isoOr(listBackups(this.dir)[0]?.at ?? null), recovered: JSON.parse(meta(this.c, 'recovered') || 'null') };
  }
  backups(w: Who) { this.admin(w); return listBackups(this.dir).map((b) => ({ ...b, at: iso(b.at) })); }
  backup(reason: string) { return makeBackup(this.c, this.dir, reason, this.now()); }
  backupNow(w: Who) { this.admin(w); const b = this.backup('manual'); return { ...b, at: iso(b.at) }; }
  backupFile(w: Who, name: string) {
    this.admin(w);
    const f = path.join(backupDir(this.dir), String(name));
    if (!validBackupName(name) || !fs.existsSync(f)) throw new ApiError('not-found', 'Немає такої копії.');
    const bytes = fs.readFileSync(f);
    return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  restoreBackup(w: Who, name: string) { this.admin(w); this.backupFile(w, name); this.replaceWith(path.join(backupDir(this.dir), name)); }
  /** Поставити базу з файлу. Нинішня спершу йде в копії; нова епоха змусить програми звірити все спочатку. */
  replaceWith(file: string) {
    try { verify(file); } catch (e) { throw new ApiError('invalid', `Копія непридатна: ${(e as Error).message}`); }
    const next = `${this.file}.next`;
    fs.copyFileSync(file, next);
    this.backup('before-restore');
    this.c.close();
    for (const s of ['-wal', '-shm']) fs.rmSync(this.file + s, { force: true });
    fs.renameSync(next, this.file);
    this.c = openDb(this.file);
    migrate(this.c); newEpoch(this.c);
  }
  /** Щоденна копія: раз на добу, якщо є що копіювати. */
  daily() {
    const last = listBackups(this.dir).find((b) => b.reason === 'daily');
    if (!this.hasOwner() || (last && this.now() - last.at < 20 * 3_600_000)) return null;
    return this.backup('daily');
  }
}

const join = (a: Record<string, number>, b: Record<string, number>) => { const o = { ...a }; for (const [k, n] of Object.entries(b)) o[k] = Math.max(o[k] || 0, n); return o; };
function checkPassword(p: unknown) { if (typeof p !== 'string' || p.length < 10 || p.length > 200) bad('Пароль для сервера має містити щонайменше 10 знаків.'); }
function checkEntity(e: any): Entity {
  if (!e || typeof e !== 'object' || Array.isArray(e) || !okId(e.id) || typeof e.kind !== 'string' || !/^[a-z]{1,24}$/.test(e.kind)) bad('Некоректний запис.');
  if (!Number.isFinite(e.u) || !Number.isFinite(e.c) || !e.vv || typeof e.vv !== 'object' || !Object.keys(e.vv).length || Object.keys(e.vv).length > 200
    || !Object.entries(e.vv).every(([k, n]) => okId(k) && Number.isSafeInteger(n) && (n as number) > 0 && (n as number) < 1e9)) bad('Некоректна версія запису.');
  if (JSON.stringify(e).length > MAX_ENTITY) bad('Запис завеликий.');
  return e as Entity;
}
/** Швидка перевірка робочої бази під час запуску. */
function verifyLive(file: string) {
  const c = openDb(file);
  try {
    const r = (c.prepare('PRAGMA quick_check').get() as { quick_check: string }).quick_check;
    if (r !== 'ok') throw new Error(`файл пошкоджено: ${r.split('\n').slice(0, 2).join(' ')}`);
  } finally { c.close(); }
}
