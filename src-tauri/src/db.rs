// Локальна база SQLite: записи, журнал змін, вкладення, знімки (резервні копії).
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const SCHEMA_VERSION: i64 = 1;
/// Правки одного запису в межах цього проміжку складаються в один крок журналу.
const COALESCE_MS: i64 = 10 * 60 * 1000;
const KEEP_HISTORY_PER_ENTITY: i64 = 60;
const KEEP_AUTO_SNAPSHOTS: usize = 30;

pub type Result<T> = std::result::Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Deserialize)]
pub struct Item {
    pub id: String,
    pub kind: String,
    pub u: i64,
    pub data: String,
}

#[derive(Serialize)]
pub struct HistoryRow {
    pub seq: i64,
    pub entity_id: String,
    pub at: i64,
    pub action: String,
    pub before: Option<String>,
}

#[derive(Serialize)]
pub struct Attachment {
    pub id: String,
    pub mime: String,
    pub name: String,
    pub data: String,
}

#[derive(Serialize)]
pub struct Snapshot {
    pub name: String,
    pub size: u64,
    pub at: i64,
}

pub struct Db {
    pub conn: Connection,
    pub dir: PathBuf,
}

impl Db {
    pub fn open(dir: &Path) -> Result<Db> {
        std::fs::create_dir_all(dir.join("backups")).map_err(err)?;
        let conn = Connection::open(dir.join("edir.db")).map_err(err)?;
        conn.pragma_update(None, "journal_mode", "WAL").map_err(err)?;
        conn.pragma_update(None, "synchronous", "FULL").map_err(err)?;
        conn.busy_timeout(std::time::Duration::from_secs(5)).map_err(err)?;
        let mut db = Db { conn, dir: dir.to_path_buf() };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&mut self) -> Result<()> {
        let version: i64 = self
            .conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(err)?;
        if version > SCHEMA_VERSION {
            return Err(format!(
                "База створена новішою версією програми (схема {version}). Оновіть Едір - Тендаріс."
            ));
        }
        // Перед будь-якою зміною наявної структури робимо копію.
        if version > 0 && version < SCHEMA_VERSION {
            self.snapshot(&format!("before-migration-v{version}"))?;
        }
        if version < 1 {
            let tx = self.conn.transaction().map_err(err)?;
            tx.execute_batch(
                "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 CREATE TABLE IF NOT EXISTS entities (id TEXT PRIMARY KEY, kind TEXT NOT NULL, u INTEGER NOT NULL, data TEXT NOT NULL);
                 CREATE INDEX IF NOT EXISTS entities_kind ON entities(kind);
                 CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY AUTOINCREMENT, entity_id TEXT NOT NULL, at INTEGER NOT NULL, action TEXT NOT NULL, before TEXT);
                 CREATE INDEX IF NOT EXISTS history_entity ON history(entity_id, seq);
                 CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, mime TEXT NOT NULL, name TEXT NOT NULL, data BLOB NOT NULL);
                 PRAGMA user_version = 1;",
            )
            .map_err(err)?;
            tx.commit().map_err(err)?;
        }
        Ok(())
    }

    pub fn count(&self) -> Result<i64> {
        self.conn.query_row("SELECT COUNT(*) FROM entities", [], |r| r.get(0)).map_err(err)
    }

    pub fn project_name(&self) -> Result<Option<String>> {
        let data: Option<String> = self
            .conn
            .query_row("SELECT data FROM entities WHERE id = 'project'", [], |r| r.get(0))
            .optional()
            .map_err(err)?;
        Ok(data
            .and_then(|d| serde_json::from_str::<serde_json::Value>(&d).ok())
            .and_then(|v| v.get("name").and_then(|n| n.as_str()).map(|n| n.trim().to_string()))
            .filter(|n| !n.is_empty()))
    }

    /// Одна автоматична копія на добу, перед будь-якими змінами цього запуску.
    pub fn daily_snapshot(&self) {
        let today = now_ms() / 86_400_000;
        let has_today = self.snapshots().map(|l| l.iter().any(|s| s.at / 86_400_000 == today)).unwrap_or(false);
        if !has_today && self.count().unwrap_or(0) > 0 {
            if let Err(e) = self.snapshot("daily") {
                eprintln!("Не вдалося створити щоденну копію: {e}");
            }
        }
    }

    /// Переносить журнал WAL у файл бази, щоб теку можна було безпечно перемістити.
    pub fn checkpoint(&self) -> Result<()> {
        self.conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(())).map_err(err)
    }

    pub fn load(&self) -> Result<(Vec<String>, Vec<(String, String)>)> {
        let mut st = self.conn.prepare("SELECT data FROM entities").map_err(err)?;
        let entities = st
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        let mut st = self.conn.prepare("SELECT key, value FROM meta").map_err(err)?;
        let meta = st
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok((entities, meta))
    }

    /// Усі записи пакета зберігаються однією транзакцією разом із журналом.
    pub fn save(&mut self, items: &[Item]) -> Result<()> {
        let now = now_ms();
        let tx = self.conn.transaction().map_err(err)?;
        for it in items {
            let new: serde_json::Value = serde_json::from_str(&it.data).map_err(err)?;
            let old: Option<String> = tx
                .query_row("SELECT data FROM entities WHERE id = ?1", [&it.id], |r| r.get(0))
                .optional()
                .map_err(err)?;
            if old.as_deref() == Some(it.data.as_str()) {
                continue;
            }
            let old_json: Option<serde_json::Value> =
                old.as_deref().and_then(|s| serde_json::from_str(s).ok());
            let flag = |v: &serde_json::Value, k: &str| {
                v.get(k).map(|x| !x.is_null() && x != &serde_json::json!(false) && x != &serde_json::json!(0)).unwrap_or(false)
            };
            let action = match &old_json {
                _ if flag(&new, "purged") => "purge",
                None => "create",
                Some(o) if !flag(o, "del") && flag(&new, "del") => "delete",
                Some(o) if flag(o, "del") && !flag(&new, "del") => "restore",
                Some(_) => "update",
            };
            if action == "purge" {
                // «Видалити назавжди» прибирає і попередні версії запису.
                tx.execute("DELETE FROM history WHERE entity_id = ?1", [&it.id]).map_err(err)?;
            } else {
                let last: Option<(i64, i64, String)> = tx
                    .query_row(
                        "SELECT seq, at, action FROM history WHERE entity_id = ?1 ORDER BY seq DESC LIMIT 1",
                        [&it.id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()
                    .map_err(err)?;
                let merge = matches!(&last, Some((_, at, a)) if now - at < COALESCE_MS && action == "update" && (a == "update" || a == "create"));
                if !merge {
                    tx.execute(
                        "INSERT INTO history (entity_id, at, action, before) VALUES (?1, ?2, ?3, ?4)",
                        params![it.id, now, action, old],
                    )
                    .map_err(err)?;
                    tx.execute(
                        "DELETE FROM history WHERE entity_id = ?1 AND seq NOT IN (SELECT seq FROM history WHERE entity_id = ?1 ORDER BY seq DESC LIMIT ?2)",
                        params![it.id, KEEP_HISTORY_PER_ENTITY],
                    )
                    .map_err(err)?;
                }
            }
            tx.execute(
                "INSERT INTO entities (id, kind, u, data) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, u = excluded.u, data = excluded.data",
                params![it.id, it.kind, it.u, it.data],
            )
            .map_err(err)?;
        }
        tx.commit().map_err(err)
    }

    pub fn meta_set(&self, key: &str, value: &str) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO meta (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [key, value],
            )
            .map_err(err)?;
        Ok(())
    }

    pub fn history(&self, entity_id: Option<&str>, limit: i64) -> Result<Vec<HistoryRow>> {
        let mut st = self
            .conn
            .prepare("SELECT seq, entity_id, at, action, before FROM history WHERE (?1 IS NULL OR entity_id = ?1) ORDER BY seq DESC LIMIT ?2")
            .map_err(err)?;
        let rows = st
            .query_map(params![entity_id, limit], |r| {
                Ok(HistoryRow { seq: r.get(0)?, entity_id: r.get(1)?, at: r.get(2)?, action: r.get(3)?, before: r.get(4)? })
            })
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }

    pub fn attach_put(&self, id: &str, mime: &str, name: &str, data: &[u8]) -> Result<()> {
        self.conn
            .execute(
                "INSERT OR IGNORE INTO attachments (id, mime, name, data) VALUES (?1, ?2, ?3, ?4)",
                params![id, mime, name, data],
            )
            .map_err(err)?;
        Ok(())
    }

    pub fn attachments(&self, id: Option<&str>) -> Result<Vec<Attachment>> {
        use base64::Engine;
        let mut st = self
            .conn
            .prepare("SELECT id, mime, name, data FROM attachments WHERE ?1 IS NULL OR id = ?1")
            .map_err(err)?;
        let rows = st
            .query_map(params![id], |r| {
                let bytes: Vec<u8> = r.get(3)?;
                Ok(Attachment {
                    id: r.get(0)?,
                    mime: r.get(1)?,
                    name: r.get(2)?,
                    data: base64::engine::general_purpose::STANDARD.encode(bytes),
                })
            })
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }

    pub fn attach_ids(&self) -> Result<Vec<String>> {
        let mut st = self.conn.prepare("SELECT id FROM attachments").map_err(err)?;
        let rows = st
            .query_map([], |r| r.get(0))
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }

    /// Цілісна копія бази через VACUUM INTO (безпечно під час роботи).
    pub fn snapshot(&self, label: &str) -> Result<String> {
        let safe: String = label.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
        let name = format!("edir-{}-{}.db", now_ms(), safe);
        let path = self.dir.join("backups").join(&name);
        self.conn
            .execute("VACUUM INTO ?1", [path.to_string_lossy().as_ref()])
            .map_err(err)?;
        self.prune_snapshots();
        Ok(name)
    }

    fn prune_snapshots(&self) {
        if let Ok(list) = self.snapshots() {
            // Щоденні копії обмежені за кількістю; копії перед міграцією не чіпаємо.
            for old in list
                .iter()
                .filter(|s| !s.name.contains("before-migration"))
                .skip(KEEP_AUTO_SNAPSHOTS)
            {
                let _ = std::fs::remove_file(self.dir.join("backups").join(&old.name));
            }
        }
    }

    pub fn snapshots(&self) -> Result<Vec<Snapshot>> {
        let mut out = Vec::new();
        for entry in std::fs::read_dir(self.dir.join("backups")).map_err(err)? {
            let entry = entry.map_err(err)?;
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.ends_with(".db") {
                continue;
            }
            let at = name.split('-').nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
            out.push(Snapshot { size: entry.metadata().map_err(err)?.len(), name, at });
        }
        out.sort_by(|a, b| b.at.cmp(&a.at));
        Ok(out)
    }

    pub fn snapshot_read(&self, name: &str) -> Result<(Vec<String>, Vec<Attachment>)> {
        if name.contains('/') || name.contains('\\') || !name.ends_with(".db") {
            return Err("Некоректна назва копії".into());
        }
        let path = self.dir.join("backups").join(name);
        if !path.exists() {
            return Err("Копію не знайдено".into());
        }
        let conn = Connection::open_with_flags(&path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
        let other = Db { conn, dir: self.dir.clone() };
        let (entities, _) = other.load()?;
        Ok((entities, other.attachments(None)?))
    }
}

pub fn check_connection(conn: &Connection) -> Result<()> {
    let answer: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|e| format!("База пошкоджена: {e}"))?;
    if answer != "ok" {
        return Err(format!("База пошкоджена: {answer}"));
    }
    Ok(())
}

pub fn check_file(path: &Path) -> Result<()> {
    let conn = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
    check_connection(&conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, u: i64, data: &str) -> Item {
        Item { id: id.into(), kind: "state".into(), u, data: data.into() }
    }

    #[test]
    fn persists_journals_and_snapshots() {
        let dir = std::env::temp_dir().join(format!("edir-test-{}", now_ms()));
        {
            let mut db = Db::open(&dir).unwrap();
            db.save(&[item("s1", 1, r#"{"id":"s1","name":"Перша"}"#)]).unwrap();
            db.save(&[item("s1", 2, r#"{"id":"s1","name":"Друга"}"#)]).unwrap();
            db.save(&[item("s1", 3, r#"{"id":"s1","name":"Друга","del":3}"#)]).unwrap();
            db.attach_put("a1", "image/png", "x.png", b"123").unwrap();
        }
        // Повторне відкриття: все на місці.
        let mut db = Db::open(&dir).unwrap();
        assert_eq!(db.load().unwrap().0.len(), 1);
        let h = db.history(Some("s1"), 10).unwrap();
        assert_eq!(h.iter().map(|r| r.action.as_str()).collect::<Vec<_>>(), ["delete", "create"]);
        assert!(h[0].before.as_ref().unwrap().contains("Друга"));
        let snap = db.snapshot("manual").unwrap();
        db.save(&[item("s1", 4, r#"{"id":"s1","purged":true}"#)]).unwrap();
        assert!(db.history(Some("s1"), 10).unwrap().is_empty());
        let (old, files) = db.snapshot_read(&snap).unwrap();
        assert!(old[0].contains("Друга"));
        assert_eq!(files.len(), 1);
        assert!(db.snapshot_read("../edir.db").is_err());
        std::fs::remove_dir_all(dir).ok();
    }
}
