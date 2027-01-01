// server/src/main.ts
import path4 from "node:path";
import os from "node:os";

// server/src/service.ts
import { createHash, randomBytes as randomBytes2, scryptSync, timingSafeEqual } from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";

// src/lib/online/contracts.ts
var ONLINE_API = 1;
var ApiError = class extends Error {
  constructor(code2, message, retryAfter) {
    super(message);
    this.code = code2;
    this.retryAfter = retryAfter;
    this.name = "ApiError";
  }
};

// src/lib/roles.ts
var MAY = {
  owner: ["view", "edit", "invite", "manage-members", "manage-modules", "delete-universe"],
  admin: ["view", "edit", "invite", "manage-members", "manage-modules"],
  editor: ["view", "edit"],
  viewer: ["view"]
};
var RANK = { owner: 3, admin: 2, editor: 1, viewer: 0 };
var isRole = (r) => typeof r === "string" && r in RANK;
var can = (role, action) => MAY[role].includes(action);
var canAssign = (actor, target, next) => can(actor, "manage-members") && (actor === "owner" || (target === null || RANK[target] < RANK[actor]) && (next === null || RANK[next] < RANK[actor]));

// src/lib/online/invites.ts
var MAX_HOURS = 24 * 30;
var MAX_USES = 50;
function checkNewInvite(actor, i) {
  if (!can(actor, "invite")) throw new ApiError("forbidden", "Запрошувати можуть лише власник та адміністратор.");
  if (i.role === "owner" || !canAssign(actor, null, i.role)) throw new ApiError("forbidden", "Таку роль не можна надати запрошенням.");
  if (!(i.hours > 0 && i.hours <= MAX_HOURS) || !Number.isInteger(i.maxUses) || i.maxUses < 1 || i.maxUses > MAX_USES) throw new ApiError("invalid", "Некоректний термін або кількість використань.");
}
function checkAccept(i, login, current, now) {
  if (i.revokedAt) throw new ApiError("expired", "Запрошення скасовано.");
  if (Date.parse(i.expiresAt) <= now) throw new ApiError("expired", "Термін запрошення минув.");
  if (i.forLogin && i.forLogin.toLocaleLowerCase("uk") !== login.toLocaleLowerCase("uk")) throw new ApiError("forbidden", "Це запрошення для іншої людини.");
  if (current) return "already";
  if (i.uses >= i.maxUses) throw new ApiError("expired", "Запрошення вже використано.");
  return "join";
}

// src/lib/merge.ts
function compareVV(a, b) {
  let more = false, less = false;
  for (const k of /* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)])) {
    if ((a[k] || 0) > (b[k] || 0)) more = true;
    if ((a[k] || 0) < (b[k] || 0)) less = true;
  }
  return more && less ? "concurrent" : more ? "newer" : less ? "older" : "equal";
}
var stable = (v) => Array.isArray(v) ? `[${v.map(stable).join()}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${k}:${stable(v[k])}`).join()}}` : JSON.stringify(v);
function sameContent(a, b) {
  const strip = ({ u: _u, c: _c, vv: _v, ...rest }) => ({ ...rest, del: rest.del ? 1 : 0 });
  return stable(strip(a)) === stable(strip(b));
}

// server/src/db.ts
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
var { DatabaseSync } = process.getBuiltinModule("node:sqlite");
var SCHEMA = 1;
var STEPS = [
  `CREATE TABLE server (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE users (id TEXT PRIMARY KEY, login TEXT NOT NULL, folded TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, recovery TEXT NOT NULL,
     reset TEXT, reset_until INTEGER, owner INTEGER NOT NULL DEFAULT 0, can_invite INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL);
   CREATE TABLE devices (id TEXT NOT NULL, user TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, platform TEXT NOT NULL, app TEXT NOT NULL,
     created INTEGER NOT NULL, seen INTEGER NOT NULL, revoked INTEGER, PRIMARY KEY (user, id));
   CREATE TABLE sessions (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), device TEXT NOT NULL, access TEXT NOT NULL, access_until INTEGER NOT NULL,
     refresh TEXT NOT NULL, previous TEXT, confirmed INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL, created INTEGER NOT NULL);
   CREATE INDEX sessions_access ON sessions(access); CREATE INDEX sessions_refresh ON sessions(refresh); CREATE INDEX sessions_previous ON sessions(previous);
   CREATE TABLE profiles (user TEXT PRIMARY KEY REFERENCES users(id), name TEXT NOT NULL, settings TEXT NOT NULL, rev INTEGER NOT NULL);
   CREATE TABLE universes (uid TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users(id), created INTEGER NOT NULL, head INTEGER NOT NULL DEFAULT 0, deleted INTEGER);
   CREATE TABLE members (universe TEXT NOT NULL REFERENCES universes(uid), user TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL, joined INTEGER NOT NULL, invited_by TEXT, PRIMARY KEY (universe, user));
   CREATE TABLE invites (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, universe TEXT REFERENCES universes(uid), role TEXT NOT NULL, created_by TEXT NOT NULL, created INTEGER NOT NULL,
     expires INTEGER NOT NULL, max_uses INTEGER NOT NULL, uses INTEGER NOT NULL DEFAULT 0, revoked INTEGER, for_login TEXT);
   CREATE TABLE entities (universe TEXT NOT NULL REFERENCES universes(uid), id TEXT NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, by_user TEXT NOT NULL, device TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (universe, id));
   CREATE INDEX entities_seq ON entities(universe, seq);
   CREATE TABLE log (universe TEXT NOT NULL, seq INTEGER NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, action TEXT NOT NULL, data TEXT, by_user TEXT NOT NULL, device TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (universe, seq));
   CREATE INDEX log_entity ON log(universe, id, seq);
   CREATE TABLE attachments (universe TEXT NOT NULL REFERENCES universes(uid), id TEXT NOT NULL, mime TEXT NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL, by_user TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (universe, id));`
];
var damaged = (e) => [11, 26].includes(Number(e?.errcode) & 255) || /malformed|not a database|цілост|пошкодж/i.test(e?.message || "");
function openDb(file) {
  const c = new DatabaseSync(file);
  c.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return c;
}
var versionOf = (c) => Number(c.prepare("PRAGMA user_version").get().user_version);
function tx(c, f) {
  c.exec("BEGIN IMMEDIATE");
  try {
    const r = f();
    c.exec("COMMIT");
    return r;
  } catch (e) {
    c.exec("ROLLBACK");
    throw e;
  }
}
function migrate(c, before = () => {
}) {
  const from = versionOf(c);
  if (from > SCHEMA) throw new Error(`База створена новішим сервером (схема ${from}). Оновіть сервер.`);
  if (from > 0 && from < SCHEMA) before(from);
  for (let v = from; v < SCHEMA; v++) tx(c, () => {
    c.exec(STEPS[v]);
    c.exec(`PRAGMA user_version = ${v + 1}`);
  });
  const set = c.prepare("INSERT OR IGNORE INTO server (key, value) VALUES (?, ?)");
  set.run("id", randomBytes(12).toString("hex"));
  set.run("epoch", randomBytes(8).toString("hex"));
}
var meta = (c, key) => c.prepare("SELECT value FROM server WHERE key = ?").get(key)?.value;
var setMeta = (c, key, value) => {
  if (value === null) c.prepare("DELETE FROM server WHERE key = ?").run(key);
  else c.prepare("INSERT INTO server (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
};
var newEpoch = (c) => setMeta(c, "epoch", randomBytes(8).toString("hex"));
function verify(file) {
  const c = new DatabaseSync(file, { readOnly: true });
  try {
    const ok = c.prepare("PRAGMA integrity_check").get().integrity_check;
    if (ok !== "ok") throw new Error(`файл пошкоджено: ${ok}`);
    const v = versionOf(c);
    if (v < 1 || v > SCHEMA) throw new Error("це не база сервера Едір - Тендаріс або вона новіша");
    const n = (t) => Number(c.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n);
    return { users: n("users"), universes: n("universes"), records: n("entities") };
  } finally {
    c.close();
  }
}
var KEEP = 14;
var NAME = /^edir-server-(\d{13})-([a-z-]{1,24})\.db$/;
var backupDir = (dir2) => path.join(dir2, "backups");
var validBackupName = (n) => NAME.test(n);
function listBackups(dir2) {
  if (!fs.existsSync(backupDir(dir2))) return [];
  return fs.readdirSync(backupDir(dir2)).flatMap((name) => {
    const m = NAME.exec(name);
    return m ? [{ name, at: Number(m[1]), reason: m[2], size: fs.statSync(path.join(backupDir(dir2), name)).size }] : [];
  }).sort((a, b) => b.at - a.at);
}
function makeBackup(c, dir2, reason, now = Date.now()) {
  fs.mkdirSync(backupDir(dir2), { recursive: true, mode: 448 });
  while (fs.existsSync(path.join(backupDir(dir2), `edir-server-${now}-${reason}.db`))) now++;
  const name = `edir-server-${now}-${reason}.db`, file = path.join(backupDir(dir2), name), part = `${file}.part`;
  fs.rmSync(part, { force: true });
  c.prepare("VACUUM INTO ?").run(part);
  try {
    verify(part);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw new Error(`Копія не пройшла перевірки: ${e.message}`);
  }
  fs.chmodSync(part, 384);
  const fd = fs.openSync(part, "r+");
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  fs.renameSync(part, file);
  for (const daily of [true, false]) listBackups(dir2).filter((b) => b.reason === "daily" === daily).slice(KEEP).forEach((b) => fs.rmSync(path.join(backupDir(dir2), b.name), { force: true }));
  return listBackups(dir2).find((b) => b.name === name);
}

// server/src/service.ts
var VERSION = true ? "1.8.0" : "dev";
var ACCESS_MS = 15 * 6e4;
var REFRESH_MS = 90 * 864e5;
var RESET_MS = 24 * 36e5;
var MAX_ENTITY = 4 * 1024 * 1024;
var MAX_FILE = 16 * 1024 * 1024;
var KEEP_VERSIONS = 200;
var token = (n = 32) => randomBytes2(n).toString("base64url");
var sha = (s2) => createHash("sha256").update(s2).digest("hex");
var code = (groups) => Array.from({ length: groups }, () => Array.from(randomBytes2(4), (b) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("")).join("-");
var plainCode = (s2) => String(s2).toUpperCase().replace(/[^A-Z0-9]/g, "");
var fold = (s2) => s2.normalize("NFC").trim().toLocaleLowerCase("uk");
var iso = (ms) => new Date(ms).toISOString();
var isoOr = (ms) => ms ? iso(ms) : null;
var bad = (m) => {
  throw new ApiError("invalid", m);
};
var okId = (v) => typeof v === "string" && /^[A-Za-z0-9_]{1,80}$/.test(v);
var derive = (password, salt) => scryptSync(password.normalize("NFC"), Buffer.from(salt, "hex"), 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString("hex");
var equal = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
var AUTHORED = "SELECT e.*, u.login, d.name device_name FROM entities e JOIN users u ON u.id = e.by_user LEFT JOIN devices d ON d.user = e.by_user AND d.id = e.device";
var Service = class {
  constructor(dir2) {
    this.dir = dir2;
    fs2.mkdirSync(dir2, { recursive: true, mode: 448 });
    this.file = path2.join(dir2, "edir-server.db");
    this.c = this.openSafe();
  }
  c;
  now = () => Date.now();
  log = () => {
  };
  fails = /* @__PURE__ */ new Map();
  started = Date.now();
  file;
  /** Пошкоджену базу не стираємо: відкладаємо поруч і піднімаємо останню справну копію. */
  openSafe() {
    try {
      if (fs2.existsSync(this.file)) verifyLive(this.file);
      const c = openDb(this.file);
      try {
        migrate(c, (from) => makeBackup(c, this.dir, `before-schema-${"abcdefghij"[from]}`));
      } catch (e) {
        c.close();
        throw e;
      }
      return c;
    } catch (e) {
      const text = e.message;
      if (!damaged(e) || !fs2.existsSync(this.file)) throw e;
      const good = listBackups(this.dir).find((b) => {
        try {
          verify(path2.join(backupDir(this.dir), b.name));
          return true;
        } catch {
          return false;
        }
      });
      if (!good) throw new Error(`База пошкоджена (${text}), а справної копії немає. Файл не змінено: ${this.file}`);
      const aside = `${this.file}.broken-${Date.now()}`;
      for (const s2 of ["", "-wal", "-shm"]) if (fs2.existsSync(this.file + s2)) fs2.renameSync(this.file + s2, aside + s2);
      fs2.copyFileSync(path2.join(backupDir(this.dir), good.name), this.file);
      const c = openDb(this.file);
      migrate(c);
      newEpoch(c);
      setMeta(c, "recovered", JSON.stringify({ at: Date.now(), from: good.name, why: text }));
      console.error(`Базу пошкоджено (${text}). Відновлено з копії ${good.name}; пошкоджену збережено як ${path2.basename(aside)}.`);
      return c;
    }
  }
  close() {
    this.c.close();
  }
  one(sql, ...a) {
    return this.c.prepare(sql).get(...a);
  }
  all(sql, ...a) {
    return this.c.prepare(sql).all(...a);
  }
  run(sql, ...a) {
    return this.c.prepare(sql).run(...a);
  }
  epoch() {
    return meta(this.c, "epoch");
  }
  hasOwner() {
    return !!this.one("SELECT 1 FROM users WHERE owner = 1");
  }
  info() {
    return { app: "edir-server", api: ONLINE_API, minApi: 1, version: VERSION, id: meta(this.c, "id"), epoch: this.epoch(), setup: !this.hasOwner(), time: iso(this.now()), publicAddress: meta(this.c, "public") || null };
  }
  /** Лише https: цією адресою підуть паролі через відкритий інтернет. */
  setPublic(w, given) {
    this.admin(w);
    let address = "";
    if (given) {
      try {
        const u = new URL(String(given));
        if (u.protocol === "https:" && u.pathname === "/" && !u.username && !u.search && !u.hash) address = u.origin;
      } catch {
      }
      if (!address) bad("Публічна адреса має починатися з https://.");
    }
    setMeta(this.c, "public", address || null);
    return this.info();
  }
  /* ---------- Перше налаштування ---------- */
  /** Код бачить лише той, хто має доступ до HomeDroid. Діє, доки немає власника. */
  setupCode() {
    if (this.hasOwner()) return null;
    const c = code(4);
    setMeta(this.c, "setup", sha(plainCode(c)));
    return c;
  }
  checkSetup(given) {
    if (this.hasOwner()) throw new ApiError("forbidden", "Власник сервера вже є.");
    this.guard("setup");
    if (!equal(meta(this.c, "setup") || "", sha(plainCode(given)))) {
      this.failed("setup");
      throw new ApiError("unauthorized", "Код налаштування неправильний. Візьміть останній код із журналу сервера в HomeDroid.");
    }
  }
  setup(given, login, password, device) {
    this.checkSetup(given);
    return tx(this.c, () => {
      const r = this.addUser(login, password, true);
      setMeta(this.c, "setup", null);
      return { ...r, tokens: this.openSession(r.user.id, device) };
    });
  }
  /* ---------- Вхід ---------- */
  /** Звідки запит: його ставить http.ts перед кожним викликом. */
  from = "";
  /** Перевірка пароля навмисно дорога, тож без обмеження нею можна було б зайняти весь телефон. */
  costly = /* @__PURE__ */ new Map();
  spend() {
    const now = this.now();
    for (const [key, max] of [[this.from, 20], ["*", 90]]) {
      const c = this.costly.get(key), next = c && c.until > now ? c : { n: 0, until: now + 6e4 };
      if (++next.n > max) throw new ApiError("rate-limited", "Забагато спроб. Зачекайте хвилину.", Math.ceil((next.until - now) / 1e3));
      this.costly.set(key, next);
    }
    if (this.costly.size > 5e3) this.costly.clear();
  }
  /** Окремо за адресою: чужі невдалі спроби не мають замикати вхід справжньому власникові логіна. */
  guard(key) {
    this.hold(`${key}|${this.from}`, 5);
    this.hold(key, 60);
  }
  failed(key) {
    this.fault(`${key}|${this.from}`, 4);
    this.fault(key, 59);
  }
  forgive(key) {
    this.fails.delete(`${key}|${this.from}`);
    this.fails.delete(key);
  }
  hold(key, max) {
    const f = this.fails.get(key);
    if (f && f.n >= max && f.until > this.now()) throw new ApiError("rate-limited", "Забагато спроб. Зачекайте кілька хвилин.", Math.ceil((f.until - this.now()) / 1e3));
  }
  fault(key, free) {
    const f = this.fails.get(key), n = f && f.until > this.now() ? f.n + 1 : 1;
    this.fails.set(key, { n, until: this.now() + 6e4 * Math.min(15, 2 ** Math.max(0, n - free)) });
    if (this.fails.size > 5e3) this.fails.clear();
  }
  addUser(login, password, owner = false) {
    const name = String(login ?? "").normalize("NFC").trim();
    if (name.length < 2 || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) bad("Логін має містити від 2 до 40 знаків.");
    checkPassword(password);
    if (this.one("SELECT 1 FROM users WHERE folded = ?", fold(name))) throw new ApiError("conflict", "Такий логін на сервері вже є.");
    const salt = randomBytes2(16).toString("hex"), recovery = code(5), id = `s${randomBytes2(9).toString("hex")}`;
    this.run("INSERT INTO users (id, login, folded, salt, hash, recovery, owner, can_invite, created) VALUES (?,?,?,?,?,?,?,?,?)", id, name, fold(name), salt, derive(password, salt), sha(salt + plainCode(recovery)), owner ? 1 : 0, owner ? 1 : 0, this.now());
    this.run("INSERT INTO profiles (user, name, settings, rev) VALUES (?,?,?,0)", id, name, JSON.stringify({ schema: 1, settings: {}, lastUniverse: null }));
    return { user: this.publicUser(this.one("SELECT * FROM users WHERE id = ?", id)), recovery };
  }
  publicUser(u) {
    return { id: u.id, login: u.login, createdAt: iso(u.created), status: u.status, owner: !!u.owner, canInvite: !!u.can_invite };
  }
  openSession(user, d) {
    if (!okId(d?.id)) bad("Немає ідентифікатора пристрою.");
    const now = this.now(), text = (v, max) => String(v ?? "").slice(0, max);
    this.run(`INSERT INTO devices (id, user, name, platform, app, created, seen) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(user, id) DO UPDATE SET name = excluded.name, platform = excluded.platform, app = excluded.app, seen = excluded.seen, revoked = NULL`, d.id, user, text(d.name, 80) || "Комп’ютер", text(d.platform, 20), text(d.appVersion, 20), now, now);
    this.run("DELETE FROM sessions WHERE (user = ? AND device = ?) OR expires < ?", user, d.id, now);
    const access = token(), refresh = token();
    this.run("INSERT INTO sessions (id, user, device, access, access_until, refresh, expires, created) VALUES (?,?,?,?,?,?,?,?)", token(9), user, d.id, sha(access), now + ACCESS_MS, sha(refresh), now + REFRESH_MS, now);
    return { access, refresh, accessExpiresAt: iso(now + ACCESS_MS) };
  }
  register(invite, login, password, device) {
    this.guard("invite");
    this.spend();
    return tx(this.c, () => {
      const i = this.inviteBy(invite);
      checkAccept(this.publicInvite(i), String(login ?? "").trim(), null, this.now());
      const r = this.addUser(login, password);
      this.useInvite(i, r.user.id);
      return { ...r, tokens: this.openSession(r.user.id, device) };
    });
  }
  login(login, password, device) {
    const key = `login:${fold(String(login ?? ""))}`;
    this.guard(key);
    this.spend();
    const u = this.one("SELECT * FROM users WHERE folded = ?", fold(String(login ?? "")));
    const hash = derive(String(password ?? ""), u?.salt || "00".repeat(16));
    if (!u || !equal(hash, u.hash)) {
      this.failed(key);
      throw new ApiError("unauthorized", "Неправильний логін або пароль.");
    }
    if (u.status !== "active") throw new ApiError("forbidden", "Доступ до сервера призупинено власником.");
    this.forgive(key);
    return { user: this.publicUser(u), tokens: tx(this.c, () => this.openSession(u.id, device)) };
  }
  refresh(given, app) {
    const h = sha(String(given ?? "")), now = this.now();
    let s2 = this.one("SELECT * FROM sessions WHERE refresh = ?", h);
    if (!s2) {
      const old = this.one("SELECT * FROM sessions WHERE previous = ?", h);
      if (old && !old.confirmed) s2 = old;
      else {
        if (old) this.run("DELETE FROM sessions WHERE id = ?", old.id);
        throw new ApiError("unauthorized", old ? "Сеанс закрито: старий жетон використано вдруге. Увійдіть знову." : "Увійдіть знову.");
      }
    }
    this.alive(s2, now);
    if (typeof app === "string" && app) this.run("UPDATE devices SET app = ? WHERE user = ? AND id = ?", app.slice(0, 20), s2.user, s2.device);
    const access = token(), refresh = token();
    this.run("UPDATE sessions SET access = ?, access_until = ?, refresh = ?, previous = ?, confirmed = 0, expires = ? WHERE id = ?", sha(access), now + ACCESS_MS, sha(refresh), h, now + REFRESH_MS, s2.id);
    return { access, refresh, accessExpiresAt: iso(now + ACCESS_MS) };
  }
  alive(s2, now) {
    const u = this.one("SELECT * FROM users WHERE id = ?", s2.user), d = this.one("SELECT * FROM devices WHERE user = ? AND id = ?", s2.user, s2.device);
    if (!u || !d || d.revoked || s2.expires < now) throw new ApiError("unauthorized", d?.revoked ? "Цей пристрій від’єднано. Увійдіть знову." : "Увійдіть знову.");
    if (u.status !== "active") throw new ApiError("forbidden", "Доступ до сервера призупинено власником.");
    return u;
  }
  auth(access) {
    const s2 = access ? this.one("SELECT * FROM sessions WHERE access = ?", sha(access)) : void 0, now = this.now();
    if (!s2 || s2.access_until < now) throw new ApiError("unauthorized", "Увійдіть знову.");
    const user = this.alive(s2, now);
    if (!s2.confirmed) this.run("UPDATE sessions SET confirmed = 1 WHERE id = ?", s2.id);
    const d = this.one("SELECT seen FROM devices WHERE user = ? AND id = ?", s2.user, s2.device);
    if (now - d.seen > 6e4) this.run("UPDATE devices SET seen = ? WHERE user = ? AND id = ?", now, s2.user, s2.device);
    return { user, session: s2 };
  }
  me(w) {
    return this.publicUser(w.user);
  }
  logout(w) {
    this.run("DELETE FROM sessions WHERE id = ?", w.session.id);
  }
  setPassword(id, next, keep = "") {
    checkPassword(next);
    const salt = randomBytes2(16).toString("hex"), recovery = code(5);
    this.run("UPDATE users SET salt = ?, hash = ?, recovery = ?, reset = NULL, reset_until = NULL WHERE id = ?", salt, derive(next, salt), sha(salt + plainCode(recovery)), id);
    this.run("DELETE FROM sessions WHERE user = ? AND id <> ?", id, keep);
    return recovery;
  }
  changePassword(w, old, next) {
    this.spend();
    if (!equal(derive(String(old ?? ""), w.user.salt), w.user.hash)) throw new ApiError("invalid", "Поточний пароль неправильний.");
    return { recovery: tx(this.c, () => this.setPassword(w.user.id, next, w.session.id)) };
  }
  /** Код відновлення самої людини або одноразовий код, який їй видав власник сервера. */
  recover(login, given, next) {
    const key = `recover:${fold(String(login ?? ""))}`;
    this.guard(key);
    const u = this.one("SELECT * FROM users WHERE folded = ?", fold(String(login ?? ""))), h = sha((u?.salt || "") + plainCode(given));
    if (!u || !(equal(h, u.recovery) || u.reset && u.reset_until > this.now() && equal(h, u.reset))) {
      this.failed(key);
      throw new ApiError("unauthorized", "Неправильний логін або код.");
    }
    this.forgive(key);
    this.forgive(`login:${u.folded}`);
    return { recovery: tx(this.c, () => this.setPassword(u.id, next)) };
  }
  devices(w) {
    return this.all("SELECT * FROM devices WHERE user = ? ORDER BY seen DESC", w.user.id).map((d) => ({ id: d.id, userId: d.user, name: d.name, platform: d.platform, appVersion: d.app, createdAt: iso(d.created), lastSeenAt: iso(d.seen), revokedAt: isoOr(d.revoked), current: d.id === w.session.device }));
  }
  revokeDevice(w, id) {
    if (!this.run("UPDATE devices SET revoked = ? WHERE user = ? AND id = ?", this.now(), w.user.id, id).changes) throw new ApiError("not-found", "Немає такого пристрою.");
    this.run("DELETE FROM sessions WHERE user = ? AND device = ?", w.user.id, id);
  }
  /* ---------- Профіль ---------- */
  profile(w) {
    const p = this.one("SELECT * FROM profiles WHERE user = ?", w.user.id);
    return { userId: w.user.id, displayName: p.name, avatarId: null, language: "uk", settings: JSON.parse(p.settings), rev: p.rev };
  }
  putProfile(w, p) {
    const settings = JSON.stringify(p?.settings ?? null);
    if (!p?.settings || typeof p.settings !== "object" || settings.length > 256 * 1024) bad("Некоректні налаштування.");
    if (!this.run("UPDATE profiles SET name = ?, settings = ?, rev = rev + 1 WHERE user = ? AND rev = ?", String(p.displayName ?? "").slice(0, 80), settings, w.user.id, Number(p.rev)).changes) throw new ApiError("conflict", "Профіль змінено на іншому пристрої.");
    return this.profile(w);
  }
  /* ---------- Всесвіти та учасники ---------- */
  role(uid, user) {
    const m = this.one("SELECT role FROM members WHERE universe = ? AND user = ?", uid, user);
    return m && isRole(m.role) ? m.role : null;
  }
  /** Чужий усесвіт і неіснуючий відповідають однаково: назви не витікають. */
  world(w, uid, action, deletedToo = false) {
    const u = this.one("SELECT * FROM universes WHERE uid = ?", String(uid)), role = u && this.role(u.uid, w.user.id);
    if (!u || !role || u.deleted && !deletedToo) throw new ApiError("not-found", "Такого всесвіту на сервері немає або доступ до нього закрито.");
    if (!can(role, action)) throw new ApiError("forbidden", "Недостатньо прав для цієї дії.");
    return { u, role };
  }
  cloud(u) {
    return { uid: u.uid, name: u.name, ownerId: u.owner, createdAt: iso(u.created), head: u.head, deletedAt: isoOr(u.deleted) };
  }
  member(m) {
    return { universe: m.universe, userId: m.user, login: m.login, role: m.role, joinedAt: iso(m.joined), invitedBy: m.invited_by };
  }
  universes(w) {
    return this.all("SELECT u.*, m.role, m.joined, m.invited_by FROM universes u JOIN members m ON m.universe = u.uid WHERE m.user = ? AND (u.deleted IS NULL OR m.role = 'owner') ORDER BY u.name", w.user.id).map((r) => ({ universe: this.cloud(r), membership: this.member({ ...r, universe: r.uid, user: w.user.id, login: w.user.login }), members: Number(this.one("SELECT COUNT(*) n FROM members WHERE universe = ?", r.uid).n) }));
  }
  createUniverse(w, uid, name) {
    if (typeof uid !== "string" || !/^[A-Za-z0-9]{4,64}$/.test(uid) || uid === "legacy") bad("Некоректний ідентифікатор усесвіту.");
    const title = String(name ?? "").trim().slice(0, 120) || "Всесвіт без назви";
    return tx(this.c, () => {
      const old = this.one("SELECT * FROM universes WHERE uid = ?", uid);
      if (old) {
        if (old.owner !== w.user.id || old.deleted) throw new ApiError("conflict", old.deleted ? "Цей усесвіт лежить у кошику сервера. Спершу поверніть його." : "Цей усесвіт уже має іншого власника.");
        return this.cloud(old);
      }
      this.run("INSERT INTO universes (uid, name, owner, created) VALUES (?,?,?,?)", uid, title, w.user.id, this.now());
      this.run("INSERT INTO members (universe, user, role, joined) VALUES (?,?,'owner',?)", uid, w.user.id, this.now());
      return this.cloud(this.one("SELECT * FROM universes WHERE uid = ?", uid));
    });
  }
  removeUniverse(w, uid) {
    this.world(w, uid, "delete-universe");
    this.run("UPDATE universes SET deleted = ? WHERE uid = ?", this.now(), uid);
  }
  restoreUniverse(w, uid) {
    this.world(w, uid, "delete-universe", true);
    this.run("UPDATE universes SET deleted = NULL WHERE uid = ?", uid);
    return this.cloud(this.one("SELECT * FROM universes WHERE uid = ?", uid));
  }
  members(w, uid) {
    this.world(w, uid, "view");
    return this.all("SELECT m.*, u.login FROM members m JOIN users u ON u.id = m.user WHERE m.universe = ? ORDER BY m.joined", uid).map((m) => this.member(m));
  }
  lastOwner(uid) {
    return Number(this.one("SELECT COUNT(*) n FROM members WHERE universe = ? AND role = 'owner'", uid).n) < 2;
  }
  setMember(w, uid, user, next) {
    const { role: actor } = this.world(w, uid, "manage-members"), current = this.role(uid, user);
    if (!isRole(next)) return bad("Невідома роль.");
    if (!current) throw new ApiError("not-found", "Немає такого учасника.");
    if (!canAssign(actor, current, next)) throw new ApiError("forbidden", "Недостатньо прав, щоб змінити цю роль.");
    if (current === "owner" && next !== "owner" && this.lastOwner(uid)) throw new ApiError("conflict", "У всесвіту має лишатися власник.");
    tx(this.c, () => {
      this.run("UPDATE members SET role = ? WHERE universe = ? AND user = ?", next, uid, user);
      this.fixOwner(uid);
    });
    return this.members(w, uid).find((m) => m.userId === user) ?? null;
  }
  removeMember(w, uid, user) {
    const self = user === w.user.id, { role: actor } = this.world(w, uid, self ? "view" : "manage-members"), current = this.role(uid, user);
    if (!current) throw new ApiError("not-found", "Немає такого учасника.");
    if (!self && !canAssign(actor, current, null)) throw new ApiError("forbidden", "Недостатньо прав, щоб прибрати цього учасника.");
    if (current === "owner" && this.lastOwner(uid)) throw new ApiError("conflict", "У всесвіту має лишатися власник.");
    tx(this.c, () => {
      this.run("DELETE FROM members WHERE universe = ? AND user = ?", uid, user);
      this.fixOwner(uid);
    });
  }
  fixOwner(uid) {
    this.run(`UPDATE universes SET owner = (SELECT user FROM members WHERE universe = uid AND role = 'owner' ORDER BY joined LIMIT 1) WHERE uid = ? AND owner NOT IN (SELECT user FROM members WHERE universe = ? AND role = 'owner')`, uid, uid);
  }
  /* ---------- Запрошення ---------- */
  publicInvite(i) {
    return { id: i.id, universe: i.universe, role: i.role, createdBy: i.created_by, createdAt: iso(i.created), expiresAt: iso(i.expires), maxUses: i.max_uses, uses: i.uses, revokedAt: isoOr(i.revoked), forLogin: i.for_login };
  }
  inviteBy(given) {
    const i = this.one("SELECT * FROM invites WHERE code = ?", sha(plainCode(given)));
    if (!i) {
      this.failed("invite");
      throw new ApiError("not-found", "Такого запрошення немає. Перевірте код.");
    }
    return i;
  }
  useInvite(i, user) {
    this.run("UPDATE invites SET uses = uses + 1 WHERE id = ?", i.id);
    if (i.universe) this.run("INSERT INTO members (universe, user, role, joined, invited_by) VALUES (?,?,?,?,?)", i.universe, user, i.role, this.now(), i.created_by);
  }
  createInvite(w, i) {
    if (!w.user.can_invite) throw new ApiError("forbidden", "Запрошувати може власник сервера та ті, кому він це дозволив.");
    const uid = i?.universe ? String(i.universe) : null;
    const actor = uid ? this.world(w, uid, "invite").role : "owner";
    if (!isRole(i?.role)) bad("Невідома роль.");
    checkNewInvite(actor, { role: i.role, hours: Number(i.hours), maxUses: Number(i.maxUses) });
    const c = code(4), id = `i${randomBytes2(8).toString("hex")}`, now = this.now();
    this.run("INSERT INTO invites (id, code, universe, role, created_by, created, expires, max_uses, for_login) VALUES (?,?,?,?,?,?,?,?,?)", id, sha(plainCode(c)), uid, uid ? i.role : "viewer", w.user.id, now, now + Number(i.hours) * 36e5, Number(i.maxUses), i.forLogin ? String(i.forLogin).trim().slice(0, 40) : null);
    return { invite: this.publicInvite(this.one("SELECT * FROM invites WHERE id = ?", id)), code: c };
  }
  invites(w, uid) {
    if (uid) {
      this.world(w, uid, "invite");
      return this.all("SELECT * FROM invites WHERE universe = ? ORDER BY created DESC LIMIT 100", uid).map((i) => this.publicInvite(i));
    }
    return this.all("SELECT * FROM invites WHERE universe IS NULL AND (created_by = ? OR ?) ORDER BY created DESC LIMIT 100", w.user.id, w.user.owner).map((i) => this.publicInvite(i));
  }
  preview(given) {
    this.guard("invite");
    const i = this.inviteBy(given);
    checkAccept(this.publicInvite(i), i.for_login || "", null, this.now());
    return { universe: i.universe, name: i.universe ? this.one("SELECT name FROM universes WHERE uid = ?", i.universe).name : null, role: i.role, from: this.one("SELECT login FROM users WHERE id = ?", i.created_by).login };
  }
  accept(w, given) {
    this.guard("invite");
    return tx(this.c, () => {
      const i = this.inviteBy(given);
      if (!i.universe) throw new ApiError("invalid", "Це запрошення лише для створення акаунта, а він у вас уже є.");
      if (this.one("SELECT deleted FROM universes WHERE uid = ?", i.universe).deleted) throw new ApiError("expired", "Всесвіт із цього запрошення видалено.");
      if (checkAccept(this.publicInvite(i), w.user.login, this.role(i.universe, w.user.id), this.now()) === "join") this.useInvite(i, w.user.id);
      return this.members(w, i.universe).find((m) => m.userId === w.user.id);
    });
  }
  revokeInvite(w, id) {
    const i = this.one("SELECT * FROM invites WHERE id = ?", id);
    if (!i || !w.user.owner && i.created_by !== w.user.id && !(i.universe && can(this.role(i.universe, w.user.id) || "viewer", "invite"))) throw new ApiError("not-found", "Немає такого запрошення.");
    this.run("UPDATE invites SET revoked = coalesce(revoked, ?) WHERE id = ?", this.now(), id);
  }
  /* ---------- Обмін ---------- */
  pull(w, uid, since, limit) {
    const { u, role } = this.world(w, uid, "view"), n = Math.min(500, Math.max(1, limit || 200));
    const rows = this.all(`${AUTHORED} WHERE e.universe = ? AND e.seq > ? ORDER BY e.seq LIMIT ?`, uid, Math.max(0, since || 0), n + 1);
    let size = 0;
    const page = [];
    for (const r of rows.slice(0, n)) {
      size += r.data.length;
      if (page.length && size > 3e6) break;
      page.push(r);
    }
    return { changes: page.map((r) => ({ seq: r.seq, entity: JSON.parse(r.data), by: r.login, device: r.device_name || r.device, at: iso(r.at) })), head: u.head, more: rows.length > page.length, epoch: this.epoch(), role };
  }
  head(w, uid) {
    const { u, role } = this.world(w, uid, "view");
    return { head: u.head, epoch: this.epoch(), role };
  }
  push(w, uid, items) {
    this.world(w, uid, "edit");
    if (!Array.isArray(items) || items.length > 500) bad("Некоректний перелік змін.");
    const incoming = items.map((i) => checkEntity(i?.entity));
    return tx(this.c, () => {
      let head = Number(this.one("SELECT head FROM universes WHERE uid = ?", uid).head);
      const accepted = [], conflicts = [], now = this.now();
      for (const e of incoming) {
        const row = this.one(`${AUTHORED} WHERE e.universe = ? AND e.id = ?`, uid, e.id), cur = row && JSON.parse(row.data);
        const order = cur ? compareVV(e.vv, cur.vv) : "newer";
        if ((order === "concurrent" || order === "equal") && !sameContent(cur, e)) {
          conflicts.push({ id: e.id, server: cur, seq: row.seq, by: row.login, device: row.device_name || row.device });
          continue;
        }
        if (order === "equal" || order === "older") {
          accepted.push({ id: e.id, seq: row.seq });
          continue;
        }
        const next = order === "concurrent" ? { ...e, vv: join(e.vv, cur.vv) } : e, data = JSON.stringify(next);
        head++;
        const action = e.purged ? "purge" : !cur ? "create" : e.del && !cur.del ? "delete" : !e.del && cur.del ? "restore" : "update";
        this.run(`INSERT INTO entities (universe, id, seq, kind, data, by_user, device, at) VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(universe, id) DO UPDATE SET seq = excluded.seq, kind = excluded.kind, data = excluded.data, by_user = excluded.by_user, device = excluded.device, at = excluded.at`, uid, e.id, head, e.kind, data, w.user.id, w.session.device, now);
        if (action === "purge") this.run("UPDATE log SET data = NULL WHERE universe = ? AND id = ?", uid, e.id);
        this.run("INSERT INTO log (universe, seq, id, kind, action, data, by_user, device, at) VALUES (?,?,?,?,?,?,?,?,?)", uid, head, e.id, e.kind, action, data, w.user.id, w.session.device, now);
        this.run("UPDATE log SET data = NULL WHERE universe = ? AND id = ? AND data IS NOT NULL AND seq NOT IN (SELECT seq FROM log WHERE universe = ? AND id = ? ORDER BY seq DESC LIMIT ?)", uid, e.id, uid, e.id, KEEP_VERSIONS);
        if (e.id === "project" && typeof e.name === "string" && e.name.trim()) this.run("UPDATE universes SET name = ? WHERE uid = ?", e.name.trim().slice(0, 120), uid);
        accepted.push({ id: e.id, seq: head });
      }
      this.run("UPDATE universes SET head = ? WHERE uid = ?", head, uid);
      return { accepted, conflicts, head, epoch: this.epoch() };
    });
  }
  /** Хто, коли й що змінив. */
  history(w, uid, entity, before, limit) {
    this.world(w, uid, "view");
    return this.all(`SELECT l.seq, l.id, l.kind, l.action, l.at, l.device, l.data IS NOT NULL kept, u.login, d.name device_name,
        coalesce(json_extract(l.data, '$.name'), json_extract(l.data, '$.title'), json_extract(e.data, '$.name'), json_extract(e.data, '$.title'), '') title
      FROM log l JOIN users u ON u.id = l.by_user LEFT JOIN devices d ON d.user = l.by_user AND d.id = l.device LEFT JOIN entities e ON e.universe = l.universe AND e.id = l.id
      WHERE l.universe = ? AND (? IS NULL OR l.id = ?) AND l.seq < ? ORDER BY l.seq DESC LIMIT ?`, uid, entity, entity, before || Number.MAX_SAFE_INTEGER, Math.min(200, limit || 50)).map((r) => ({ seq: r.seq, id: r.id, kind: r.kind, action: r.action, title: String(r.title).slice(0, 200), at: iso(r.at), by: r.login, device: r.device_name || r.device, kept: !!r.kept }));
  }
  version(w, uid, entity, seq) {
    this.world(w, uid, "view");
    const r = this.one("SELECT data FROM log WHERE universe = ? AND id = ? AND seq = ?", uid, entity, seq);
    return r?.data ? JSON.parse(r.data) : null;
  }
  /* ---------- Вкладення ---------- */
  missing(w, uid, ids) {
    this.world(w, uid, "view");
    if (!Array.isArray(ids) || ids.length > 5e3 || !ids.every(okId)) return bad("Некоректний перелік вкладень.");
    const has = this.c.prepare("SELECT 1 FROM attachments WHERE universe = ? AND id = ?");
    return ids.filter((i) => !has.get(uid, i));
  }
  putFile(w, uid, id, f) {
    this.world(w, uid, "edit");
    if (!okId(id) || typeof f?.mime !== "string" || !/^image\/[a-z0-9.+-]{1,40}$/.test(f.mime) || typeof f.data !== "string") bad("Некоректне вкладення.");
    const bytes = Buffer.from(f.data, "base64");
    if (!bytes.length || bytes.length > MAX_FILE) bad("Зображення порожнє або більше за 16 МБ.");
    this.run("INSERT OR IGNORE INTO attachments (universe, id, mime, name, data, by_user, at) VALUES (?,?,?,?,?,?,?)", uid, id, f.mime, String(f.name ?? "").slice(0, 200), bytes, w.user.id, this.now());
  }
  getFile(w, uid, id) {
    this.world(w, uid, "view");
    const f = this.one("SELECT * FROM attachments WHERE universe = ? AND id = ?", uid, String(id));
    if (!f) throw new ApiError("not-found", "Немає такого вкладення.");
    return { mime: f.mime, name: f.name, data: Buffer.from(f.data).toString("base64") };
  }
  /* ---------- Власник сервера ---------- */
  admin(w) {
    if (!w.user.owner) throw new ApiError("forbidden", "Це може лише власник сервера.");
  }
  users(w) {
    this.admin(w);
    return this.all("SELECT u.*, (SELECT MAX(seen) FROM devices d WHERE d.user = u.id) seen FROM users u ORDER BY created").map((u) => ({ ...this.publicUser(u), lastSeenAt: isoOr(u.seen) }));
  }
  setUser(w, id, p) {
    this.admin(w);
    const u = this.one("SELECT * FROM users WHERE id = ?", id);
    if (!u) throw new ApiError("not-found", "Немає такого користувача.");
    if (u.owner) throw new ApiError("forbidden", "Власника сервера змінити не можна.");
    if (typeof p?.canInvite === "boolean") this.run("UPDATE users SET can_invite = ? WHERE id = ?", p.canInvite ? 1 : 0, id);
    if (p?.status === "active" || p?.status === "suspended") {
      this.run("UPDATE users SET status = ? WHERE id = ?", p.status, id);
      if (p.status === "suspended") this.run("DELETE FROM sessions WHERE user = ?", id);
    }
    return this.publicUser(this.one("SELECT * FROM users WHERE id = ?", id));
  }
  resetUser(w, id) {
    this.admin(w);
    return this.issueReset(id);
  }
  /** Одноразовий код на добу: людина сама задає новий пароль, власник його не знає. */
  issueReset(id) {
    const u = this.one("SELECT * FROM users WHERE id = ?", id);
    if (!u) throw new ApiError("not-found", "Немає такого користувача.");
    const c = code(5), until = this.now() + RESET_MS;
    this.run("UPDATE users SET reset = ?, reset_until = ? WHERE id = ?", sha(u.salt + plainCode(c)), until, id);
    return { login: u.login, code: c, expiresAt: iso(until) };
  }
  ownerId() {
    return this.one("SELECT id FROM users WHERE owner = 1")?.id;
  }
  status(w) {
    this.admin(w);
    const n = (t) => Number(this.one(`SELECT COUNT(*) n FROM ${t}`).n), disk = fs2.statfsSync(this.dir);
    return { version: VERSION, startedAt: iso(this.started), size: fs2.statSync(this.file).size, free: disk.bavail * disk.bsize, users: n("users"), universes: n("universes"), records: n("entities"), attachments: n("attachments"), lastBackup: isoOr(listBackups(this.dir)[0]?.at ?? null), recovered: JSON.parse(meta(this.c, "recovered") || "null") };
  }
  backups(w) {
    this.admin(w);
    return listBackups(this.dir).map((b) => ({ ...b, at: iso(b.at) }));
  }
  backup(reason) {
    return makeBackup(this.c, this.dir, reason, this.now());
  }
  backupNow(w) {
    this.admin(w);
    const b = this.backup("manual");
    return { ...b, at: iso(b.at) };
  }
  backupFile(w, name) {
    this.admin(w);
    const f = path2.join(backupDir(this.dir), String(name));
    if (!validBackupName(name) || !fs2.existsSync(f)) throw new ApiError("not-found", "Немає такої копії.");
    const bytes = fs2.readFileSync(f);
    return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
  }
  restoreBackup(w, name) {
    this.admin(w);
    this.backupFile(w, name);
    this.replaceWith(path2.join(backupDir(this.dir), name));
  }
  /** Поставити базу з файлу. Нинішня спершу йде в копії; нова епоха змусить програми звірити все спочатку. */
  replaceWith(file) {
    try {
      verify(file);
    } catch (e) {
      throw new ApiError("invalid", `Копія непридатна: ${e.message}`);
    }
    const next = `${this.file}.next`;
    fs2.copyFileSync(file, next);
    this.backup("before-restore");
    this.c.close();
    for (const s2 of ["-wal", "-shm"]) fs2.rmSync(this.file + s2, { force: true });
    fs2.renameSync(next, this.file);
    this.c = openDb(this.file);
    migrate(this.c);
    newEpoch(this.c);
  }
  /** Щоденна копія: раз на добу, якщо є що копіювати. */
  daily() {
    const last = listBackups(this.dir).find((b) => b.reason === "daily");
    if (!this.hasOwner() || last && this.now() - last.at < 20 * 36e5) return null;
    return this.backup("daily");
  }
};
var join = (a, b) => {
  const o = { ...a };
  for (const [k, n] of Object.entries(b)) o[k] = Math.max(o[k] || 0, n);
  return o;
};
function checkPassword(p) {
  if (typeof p !== "string" || p.length < 10 || p.length > 200) bad("Пароль для сервера має містити щонайменше 10 знаків.");
}
function checkEntity(e) {
  if (!e || typeof e !== "object" || Array.isArray(e) || !okId(e.id) || typeof e.kind !== "string" || !/^[a-z]{1,24}$/.test(e.kind)) bad("Некоректний запис.");
  if (!Number.isFinite(e.u) || !Number.isFinite(e.c) || !e.vv || typeof e.vv !== "object" || !Object.keys(e.vv).length || Object.keys(e.vv).length > 200 || !Object.entries(e.vv).every(([k, n]) => okId(k) && Number.isSafeInteger(n) && n > 0 && n < 1e9)) bad("Некоректна версія запису.");
  if (JSON.stringify(e).length > MAX_ENTITY) bad("Запис завеликий.");
  return e;
}
function verifyLive(file) {
  const c = openDb(file);
  try {
    const r = c.prepare("PRAGMA quick_check").get().quick_check;
    if (r !== "ok") throw new Error(`файл пошкоджено: ${r.split("\n").slice(0, 2).join(" ")}`);
  } finally {
    c.close();
  }
}

// server/src/http.ts
import http from "node:http";
import fs3 from "node:fs";
import path3 from "node:path";
var STATUS = { unauthorized: 401, forbidden: 403, "not-found": 404, conflict: 409, invalid: 400, expired: 410, "rate-limited": 429, "upgrade-required": 426, unavailable: 503 };
var MAX_JSON = 24 * 1024 * 1024;
var MAX_STRANGER = 64 * 1024;
var MAX_RESTORE = 2 * 1024 * 1024 * 1024;
var ROUTES = [
  ["GET", "/v1/version", (x) => x.s.info()],
  ["POST", "/v1/setup", (x) => x.s.setup(x.body.code, x.body.login, x.body.password, x.body.device)],
  ["POST", "/v1/setup/restore", async (x) => {
    x.s.checkSetup(String(x.req.headers["x-setup-code"] || ""));
    const file = path3.join(x.s.dir, `upload-${process.pid}.db`);
    try {
      await save(x.req, file, MAX_RESTORE);
      x.s.replaceWith(file);
    } finally {
      fs3.rmSync(file, { force: true });
    }
    return x.s.info();
  }, "raw"],
  ["POST", "/v1/auth/register", (x) => x.s.register(x.body.invite, x.body.login, x.body.password, x.body.device)],
  ["POST", "/v1/auth/login", (x) => x.s.login(x.body.login, x.body.password, x.body.device)],
  ["POST", "/v1/auth/refresh", (x) => x.s.refresh(x.body.refresh, x.body.appVersion)],
  ["POST", "/v1/auth/recover", (x) => x.s.recover(x.body.login, x.body.code, x.body.password)],
  ["POST", "/v1/auth/logout", (x) => x.s.logout(x.who())],
  ["POST", "/v1/auth/password", (x) => x.s.changePassword(x.who(), x.body.old, x.body.next)],
  ["GET", "/v1/auth/me", (x) => x.s.me(x.who())],
  ["GET", "/v1/auth/devices", (x) => x.s.devices(x.who())],
  ["DELETE", "/v1/auth/devices/:", (x) => x.s.revokeDevice(x.who(), x.p[0])],
  ["GET", "/v1/profile", (x) => x.s.profile(x.who())],
  ["PUT", "/v1/profile", (x) => x.s.putProfile(x.who(), x.body)],
  ["GET", "/v1/universes", (x) => x.s.universes(x.who())],
  ["POST", "/v1/universes", (x) => x.s.createUniverse(x.who(), x.body.uid, x.body.name)],
  ["DELETE", "/v1/universes/:", (x) => x.s.removeUniverse(x.who(), x.p[0])],
  ["POST", "/v1/universes/:/restore", (x) => x.s.restoreUniverse(x.who(), x.p[0])],
  ["GET", "/v1/universes/:/members", (x) => x.s.members(x.who(), x.p[0])],
  ["PUT", "/v1/universes/:/members/:", (x) => x.s.setMember(x.who(), x.p[0], x.p[1], x.body.role)],
  ["DELETE", "/v1/universes/:/members/:", (x) => x.s.removeMember(x.who(), x.p[0], x.p[1])],
  ["GET", "/v1/universes/:/head", (x) => x.s.head(x.who(), x.p[0])],
  ["GET", "/v1/universes/:/changes", (x) => x.s.pull(x.who(), x.p[0], Number(x.q.get("since")), Number(x.q.get("limit")))],
  ["POST", "/v1/universes/:/changes", (x) => x.s.push(x.who(), x.p[0], x.body.items)],
  ["GET", "/v1/universes/:/history", (x) => x.s.history(x.who(), x.p[0], x.q.get("entity"), Number(x.q.get("before")), Number(x.q.get("limit")))],
  ["GET", "/v1/universes/:/versions/:/:", (x) => x.s.version(x.who(), x.p[0], x.p[1], Number(x.p[2]))],
  ["POST", "/v1/universes/:/attachments/missing", (x) => x.s.missing(x.who(), x.p[0], x.body.ids)],
  ["PUT", "/v1/universes/:/attachments/:", (x) => x.s.putFile(x.who(), x.p[0], x.p[1], x.body)],
  ["GET", "/v1/universes/:/attachments/:", (x) => x.s.getFile(x.who(), x.p[0], x.p[1])],
  ["GET", "/v1/invites", (x) => x.s.invites(x.who(), x.q.get("universe"))],
  ["POST", "/v1/invites", (x) => x.s.createInvite(x.who(), x.body)],
  ["POST", "/v1/invites/preview", (x) => x.s.preview(x.body.code)],
  ["POST", "/v1/invites/accept", (x) => x.s.accept(x.who(), x.body.code)],
  ["DELETE", "/v1/invites/:", (x) => x.s.revokeInvite(x.who(), x.p[0])],
  ["GET", "/v1/admin/status", (x) => x.s.status(x.who())],
  ["PUT", "/v1/admin/public", (x) => x.s.setPublic(x.who(), x.body.address)],
  ["GET", "/v1/admin/users", (x) => x.s.users(x.who())],
  ["PATCH", "/v1/admin/users/:", (x) => x.s.setUser(x.who(), x.p[0], x.body)],
  ["POST", "/v1/admin/users/:/reset", (x) => x.s.resetUser(x.who(), x.p[0])],
  ["GET", "/v1/admin/backups", (x) => x.s.backups(x.who())],
  ["POST", "/v1/admin/backups", (x) => x.s.backupNow(x.who())],
  ["POST", "/v1/admin/backups/:/restore", (x) => {
    x.s.restoreBackup(x.who(), x.p[0]);
    return x.s.info();
  }],
  ["GET", "/v1/admin/backups/:", (x) => {
    const f = x.s.backupFile(x.who(), x.p[0]);
    x.res.writeHead(200, { "content-type": "application/octet-stream", "content-length": f.bytes.length, "x-sha256": f.sha256, "cache-control": "no-store" });
    x.res.end(f.bytes);
    return SENT;
  }]
];
var SENT = Symbol("sent");
function match(method, pathname) {
  const parts = pathname.split("/");
  for (const [m, pattern, run, raw] of ROUTES) {
    const want = pattern.split("/");
    if (m !== method || want.length !== parts.length) continue;
    const p = [];
    if (want.every((w, i) => w === ":" ? (p.push(decodeURIComponent(parts[i])), parts[i] !== "") : w === parts[i])) return { run, p, raw };
  }
  return null;
}
async function read(req, max) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > max) throw new ApiError("invalid", "Запит завеликий.");
    chunks.push(c);
  }
  if (!n) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (v && typeof v === "object") return v;
  } catch {
  }
  throw new ApiError("invalid", "Некоректний запит.");
}
async function save(req, file, max) {
  const out = fs3.createWriteStream(file, { mode: 384 });
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > max) {
      out.destroy();
      throw new ApiError("invalid", "Файл завеликий.");
    }
    if (!out.write(c)) await new Promise((r) => out.once("drain", () => r()));
  }
  await new Promise((ok, no) => {
    out.on("error", no);
    out.end(() => ok());
  });
}
function listen(s2, port2, host2) {
  const server = http.createServer(async (req, res) => {
    const send = (status, body, extra = {}) => {
      if (res.headersSent) return;
      const text = JSON.stringify(body ?? null);
      res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-length": Buffer.byteLength(text), ...extra });
      res.end(text);
    };
    try {
      const url = new URL(req.url || "/", "http://x"), m = match(req.method || "", url.pathname);
      if (req.headers.origin) throw new ApiError("forbidden", "Лише для програми.");
      if (!m) throw new ApiError("not-found", "Невідома адреса.");
      const who = () => s2.auth(/^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1]);
      let max = MAX_STRANGER;
      if (req.headers.authorization) try {
        who();
        max = MAX_JSON;
      } catch {
      }
      const body = m.raw || req.method === "GET" ? {} : await read(req, max);
      s2.from = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",").at(-1).trim().slice(0, 60);
      const r = await m.run({ s: s2, q: url.searchParams, p: m.p, body, req, res, who });
      if (r !== SENT) send(200, r);
    } catch (e) {
      if (e instanceof ApiError) return send(STATUS[e.code], { error: e.code, message: e.message, retryAfter: e.retryAfter }, e.retryAfter ? { "retry-after": String(e.retryAfter) } : {});
      if (e.message === "URI malformed" || e.code === "ECONNRESET") return send(400, { error: "invalid", message: "Некоректний запит." });
      s2.log(`Помилка ${req.method} ${String(req.url).split("?")[0]}: ${e.stack}`);
      send(500, { error: "unavailable", message: "Внутрішня помилка сервера. Подробиці в журналі HomeDroid." });
    }
  });
  server.requestTimeout = 10 * 6e4;
  server.headersTimeout = 2e4;
  server.keepAliveTimeout = 65e3;
  server.maxConnections = 200;
  return new Promise((ok, no) => {
    server.once("error", no);
    server.listen(port2, host2, () => ok(server));
  });
}

// server/src/main.ts
var dir = process.env.EDIR_DATA || (process.getuid?.() === 0 ? "/var/lib/edir-server" : path4.join(os.homedir(), ".edir-server"));
var port = Number(process.env.PORT) || 8790;
var host = process.env.EDIR_HOST || "127.0.0.1";
var say = (t) => console.log(`${(/* @__PURE__ */ new Date()).toISOString()} ${t}`);
var [cmd, arg] = process.argv.slice(2);
var s = new Service(dir);
s.log = say;
if (cmd === "reset-owner") {
  const id = s.ownerId();
  if (!id) say("Власника ще немає: запустіть сервер і візьміть код налаштування з журналу.");
  else {
    const r = s.issueReset(id);
    say(`Код для «${r.login}», діє добу: ${r.code}`);
    say("У програмі: Налаштування → Сервер → «Забули пароль?».");
  }
  s.close();
} else if (cmd === "backup") {
  say(`Копія: ${s.backup("manual").name}`);
  s.close();
} else if (cmd === "restore") {
  s.replaceWith(path4.resolve(arg || ""));
  say("Базу повернуто з копії. Попередню збережено в backups.");
  s.close();
} else if (cmd) {
  say(`Невідома команда «${cmd}».`);
  process.exitCode = 1;
  s.close();
} else {
  const server = await listen(s, port, host);
  say(`Сервер Едір - Тендаріс ${VERSION} працює: ${host}:${port}, дані в ${dir}`);
  const setup = s.setupCode();
  if (setup) say(`КОД НАЛАШТУВАННЯ: ${setup} — введіть його в програмі: Налаштування → Сервер. Після перезапуску код буде інший.`);
  const daily = () => {
    try {
      const b = s.daily();
      if (b) say(`Щоденна копія: ${b.name}, ${Math.ceil(b.size / 1024)} КБ, перевірена`);
    } catch (e) {
      say(`Щоденна копія не вдалася: ${e.message}`);
    }
  };
  daily();
  const timer = setInterval(daily, 30 * 6e4);
  const stop = () => {
    clearInterval(timer);
    server.close(() => {
      s.close();
      process.exit(0);
    });
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3e3).unref();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
