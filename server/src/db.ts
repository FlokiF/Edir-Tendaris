// База сервера: один файл SQLite (вбудований у Node, без сторонніх пакетів). Кожен запис — документ програми
// з її ж версійним вектором; сервер додає порядковий номер, автора, пристрій і час.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

// Не import: збирачі тестів ще не знають цього вбудованого модуля.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
export type Conn = InstanceType<typeof DatabaseSync>;

export const SCHEMA = 1;
/** Кожен крок — одна версія. Старі кроки не змінюються, нові лише додаються. */
const STEPS: string[] = [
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
   CREATE TABLE attachments (universe TEXT NOT NULL REFERENCES universes(uid), id TEXT NOT NULL, mime TEXT NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL, by_user TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (universe, id));`,
];

/** SQLITE_CORRUPT, SQLITE_NOTADB або невдала перевірка цілості. */
export const damaged = (e: unknown) => [11, 26].includes(Number((e as { errcode?: number })?.errcode) & 0xff) || /malformed|not a database|цілост|пошкодж/i.test((e as Error)?.message || '');
export function openDb(file: string): Conn {
  const c = new DatabaseSync(file);
  c.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  return c;
}
export const versionOf = (c: Conn) => Number((c.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
export function tx<T>(c: Conn, f: () => T): T {
  c.exec('BEGIN IMMEDIATE');
  try { const r = f(); c.exec('COMMIT'); return r; } catch (e) { c.exec('ROLLBACK'); throw e; }
}
/** before — копія перед зміною будови наявної бази. */
export function migrate(c: Conn, before: (from: number) => void = () => {}) {
  const from = versionOf(c);
  if (from > SCHEMA) throw new Error(`База створена новішим сервером (схема ${from}). Оновіть сервер.`);
  if (from > 0 && from < SCHEMA) before(from);
  for (let v = from; v < SCHEMA; v++) tx(c, () => { c.exec(STEPS[v]); c.exec(`PRAGMA user_version = ${v + 1}`); });
  const set = c.prepare('INSERT OR IGNORE INTO server (key, value) VALUES (?, ?)');
  set.run('id', randomBytes(12).toString('hex'));
  set.run('epoch', randomBytes(8).toString('hex'));
}
export const meta = (c: Conn, key: string) => (c.prepare('SELECT value FROM server WHERE key = ?').get(key) as { value: string } | undefined)?.value;
export const setMeta = (c: Conn, key: string, value: string | null) => {
  if (value === null) c.prepare('DELETE FROM server WHERE key = ?').run(key);
  else c.prepare('INSERT INTO server (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
};
/** Нова епоха каже програмам: базу повернуто з копії, звірте все спочатку. */
export const newEpoch = (c: Conn) => setMeta(c, 'epoch', randomBytes(8).toString('hex'));

/** Справна база сервера? Кидає помилку з поясненням. */
export function verify(file: string): { users: number; universes: number; records: number } {
  const c = new DatabaseSync(file, { readOnly: true });
  try {
    const ok = (c.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
    if (ok !== 'ok') throw new Error(`файл пошкоджено: ${ok}`);
    const v = versionOf(c);
    if (v < 1 || v > SCHEMA) throw new Error('це не база сервера Едір - Тендаріс або вона новіша');
    const n = (t: string) => Number((c.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n);
    return { users: n('users'), universes: n('universes'), records: n('entities') };
  } finally { c.close(); }
}

/* ---------- Копії ---------- */
const KEEP = 14;
const NAME = /^edir-server-(\d{13})-([a-z-]{1,24})\.db$/;
export interface Backup { name: string; at: number; reason: string; size: number }
export const backupDir = (dir: string) => path.join(dir, 'backups');
export const validBackupName = (n: string) => NAME.test(n);
export function listBackups(dir: string): Backup[] {
  if (!fs.existsSync(backupDir(dir))) return [];
  return fs.readdirSync(backupDir(dir)).flatMap((name) => { const m = NAME.exec(name); return m ? [{ name, at: Number(m[1]), reason: m[2], size: fs.statSync(path.join(backupDir(dir), name)).size }] : []; }).sort((a, b) => b.at - a.at);
}
/** Копія → перевірка → лише тоді прибираються найстаріші. */
export function makeBackup(c: Conn, dir: string, reason: string, now = Date.now()): Backup {
  fs.mkdirSync(backupDir(dir), { recursive: true, mode: 0o700 });
  while (fs.existsSync(path.join(backupDir(dir), `edir-server-${now}-${reason}.db`))) now++;
  const name = `edir-server-${now}-${reason}.db`, file = path.join(backupDir(dir), name), part = `${file}.part`;
  fs.rmSync(part, { force: true });
  c.prepare('VACUUM INTO ?').run(part);
  try { verify(part); } catch (e) { fs.rmSync(part, { force: true }); throw new Error(`Копія не пройшла перевірки: ${(e as Error).message}`); }
  fs.chmodSync(part, 0o600);
  const fd = fs.openSync(part, 'r+'); fs.fsyncSync(fd); fs.closeSync(fd);
  fs.renameSync(part, file);
  // Копії перед відновленням чи оновленням рахуються окремо, щоб щоденні їх не витіснили.
  for (const daily of [true, false]) listBackups(dir).filter((b) => (b.reason === 'daily') === daily).slice(KEEP).forEach((b) => fs.rmSync(path.join(backupDir(dir), b.name), { force: true }));
  return listBackups(dir).find((b) => b.name === name)!;
}
