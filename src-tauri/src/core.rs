// Акаунти, всесвіти, ролі та поточний сеанс. Не залежить від вікна, щоб усе перевірялося тестами.
//
// На диску:
//   app.db                  — акаунти, перелік всесвітів, учасники, налаштування
//   edir.db, backups/       — всесвіт із версії 1.0.0 лишається на своєму місці
//   universes/<id>/         — кожен новий всесвіт має власну базу та власні копії
//   deleted/<час>-<id>/     — видалені всесвіти (цілими теками, поки їх не прибрати)
//
// Ролі захищають від випадкових змін усередині програми. Файли на диску не зашифровані:
// хто має доступ до папки Windows, той може прочитати бази й без пароля.
use crate::db::{self, Db};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use rand_core::{OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub type Result<T> = std::result::Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

const APP_SCHEMA: i64 = 1;
const LEGACY_ID: &str = "main";
/// Ключі з бази 1.0.0, які тепер належать акаунту, а не всесвіту.
const ACCOUNT_KEYS: [&str; 5] = ["syncFolder", "syncAuto", "syncSkip", "vault", "deviceName"];

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Owner,
    /// Керує учасниками, але не може видалити всесвіт чи змінити власника.
    Admin,
    Editor,
    Viewer,
}
impl Role {
    fn as_str(self) -> &'static str {
        match self {
            Role::Owner => "owner",
            Role::Admin => "admin",
            Role::Editor => "editor",
            Role::Viewer => "viewer",
        }
    }
    fn parse(s: &str) -> Role {
        match s {
            "owner" => Role::Owner,
            "admin" => Role::Admin,
            "editor" => Role::Editor,
            _ => Role::Viewer,
        }
    }
    pub fn can_write(self) -> bool {
        self != Role::Viewer
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct Account {
    pub id: String,
    pub nickname: String,
    /// «local» — акаунт цього комп'ютера. Місце для зовнішнього провайдера в майбутньому.
    pub provider: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct Universe {
    pub id: String,
    /// Спільний ідентифікатор між комп'ютерами (для обміну через папку).
    pub uid: String,
    pub name: String,
    /// «legacy» — стара будова папки обміну версії 1.0.0; «v2» — окрема папка всесвіту.
    pub layout: String,
    pub role: Role,
    pub archived: bool,
    pub pending_name: bool,
    pub created: i64,
}

#[derive(Serialize)]
pub struct Member {
    pub id: String,
    pub nickname: String,
    pub role: Role,
}

#[derive(Serialize, Deserialize)]
struct DeletedInfo {
    name: String,
    uid: String,
    layout: String,
    at: i64,
    members: Vec<(String, String)>,
}

#[derive(Serialize)]
pub struct Deleted {
    pub folder: String,
    pub name: String,
    pub at: i64,
}

pub struct Open {
    pub id: String,
    pub db: Db,
    pub role: Role,
}

pub struct Core {
    pub root: PathBuf,
    app: Connection,
    account: Option<Account>,
    open: Option<Open>,
}

fn random_hex(bytes: usize) -> String {
    let mut b = vec![0u8; bytes];
    OsRng.fill_bytes(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn hash_secret(secret: &str) -> Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Ok(Argon2::default().hash_password(secret.as_bytes(), &salt).map_err(err)?.to_string())
}
fn verify_secret(secret: &str, stored: &str) -> bool {
    PasswordHash::new(stored)
        .map(|h| Argon2::default().verify_password(secret.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

/// Код відновлення: без літер і цифр, які легко сплутати.
fn recovery_code() -> String {
    const ABC: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut b = [0u8; 16];
    OsRng.fill_bytes(&mut b);
    let s: Vec<char> = b.iter().map(|x| ABC[(*x as usize) % ABC.len()] as char).collect();
    s.chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}
fn normalize_code(code: &str) -> String {
    let s: Vec<char> = code.chars().filter(|c| c.is_ascii_alphanumeric()).map(|c| c.to_ascii_uppercase()).collect();
    s.chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}

fn clean_nickname(nickname: &str) -> Result<(String, String)> {
    let n = nickname.trim().to_string();
    let len = n.chars().count();
    if !(2..=32).contains(&len) || n.chars().any(|c| c.is_control()) {
        return Err("Нікнейм має містити від 2 до 32 символів.".into());
    }
    let key = n.to_lowercase();
    Ok((n, key))
}
fn check_password(p: &str) -> Result<()> {
    if p.chars().count() < 4 {
        return Err("Пароль має містити щонайменше 4 символи.".into());
    }
    Ok(())
}
fn clean_name(name: &str) -> Result<String> {
    let n = name.trim().to_string();
    if n.is_empty() || n.chars().count() > 120 {
        return Err("Вкажіть назву всесвіту (до 120 символів).".into());
    }
    Ok(n)
}

impl Core {
    pub fn open_at(root: &Path) -> Result<Core> {
        std::fs::create_dir_all(root).map_err(err)?;
        let app = Connection::open(root.join("app.db")).map_err(err)?;
        app.pragma_update(None, "journal_mode", "WAL").map_err(err)?;
        app.pragma_update(None, "synchronous", "FULL").map_err(err)?;
        let version: i64 = app.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(err)?;
        if version > APP_SCHEMA {
            return Err("Дані створено новішою версією програми. Оновіть Едір - Тендаріс.".into());
        }
        if version < 1 {
            app.execute_batch(
                "BEGIN;
                 CREATE TABLE accounts (id TEXT PRIMARY KEY, nickname TEXT NOT NULL, nick_key TEXT NOT NULL UNIQUE, provider TEXT NOT NULL, password TEXT NOT NULL, recovery TEXT, created INTEGER NOT NULL);
                 CREATE TABLE universes (id TEXT PRIMARY KEY, uid TEXT NOT NULL, name TEXT NOT NULL, dir TEXT NOT NULL UNIQUE, layout TEXT NOT NULL, pending_name INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, archived INTEGER);
                 CREATE TABLE members (universe_id TEXT NOT NULL, account_id TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (universe_id, account_id));
                 CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key));
                 PRAGMA user_version = 1;
                 COMMIT;",
            )
            .map_err(err)?;
        }
        let mut core = Core { root: root.to_path_buf(), app, account: None, open: None };
        core.register_legacy()?;
        // Сталий ідентифікатор комп'ютера: відрізняє «мої» налаштування пристрою від принесених. Не є відбитком обладнання.
        if core.app_get("device")?.is_none() {
            core.app_set("device", &format!("d{}", random_hex(8)))?;
        }
        if let Some(id) = core.app_get("remember")? {
            core.account = core.find_account_by_id(&id)?;
        }
        Ok(core)
    }

    /// База версії 1.0.0 стає першим всесвітом. Її не переміщуємо й не переписуємо.
    fn register_legacy(&mut self) -> Result<()> {
        if self.app_get("legacy_handled")?.is_some() || !self.root.join("edir.db").is_file() {
            return Ok(());
        }
        let db = Db::open(&self.root)?;
        // Копія стану 1.0.0 до будь-яких змін нової версії. Такі копії не прибираються самі.
        if db.count()? > 0 {
            db.snapshot("before-migration-1-1-0")?;
        }
        let name = db.project_name()?.unwrap_or_else(|| "Мій всесвіт".into());
        self.app
            .execute(
                "INSERT OR IGNORE INTO universes (id, uid, name, dir, layout, created) VALUES (?1, 'legacy', ?2, '', 'legacy', ?3)",
                params![LEGACY_ID, name, db::now_ms()],
            )
            .map_err(err)?;
        self.app_set("legacy_handled", "1")
    }

    /* ---------- Налаштування ---------- */
    pub fn app_get(&self, key: &str) -> Result<Option<String>> {
        self.app
            .query_row("SELECT value FROM settings WHERE scope = '' AND key = ?1", [key], |r| r.get(0))
            .optional()
            .map_err(err)
    }
    pub fn app_set(&self, key: &str, value: &str) -> Result<()> {
        self.set_scoped("", key, value)
    }
    fn set_scoped(&self, scope: &str, key: &str, value: &str) -> Result<()> {
        self.app
            .execute(
                "INSERT INTO settings (scope, key, value) VALUES (?1, ?2, ?3) ON CONFLICT(scope, key) DO UPDATE SET value = excluded.value",
                [scope, key, value],
            )
            .map_err(err)?;
        Ok(())
    }
    pub fn settings(&self) -> Result<Vec<(String, String)>> {
        let me = self.me()?;
        let mut st = self.app.prepare("SELECT key, value FROM settings WHERE scope = ?1").map_err(err)?;
        let rows = st
            .query_map([&me.id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }
    pub fn setting_set(&self, key: &str, value: &str) -> Result<()> {
        let me = self.me()?;
        self.set_scoped(&me.id, key, value)
    }

    /* ---------- Акаунти ---------- */
    pub fn current(&self) -> Option<Account> {
        self.account.clone()
    }
    fn me(&self) -> Result<Account> {
        self.account.clone().ok_or_else(|| "Спершу увійдіть в акаунт.".into())
    }
    fn account_row(r: &rusqlite::Row) -> rusqlite::Result<Account> {
        Ok(Account { id: r.get(0)?, nickname: r.get(1)?, provider: r.get(2)? })
    }
    fn find_account_by_id(&self, id: &str) -> Result<Option<Account>> {
        self.app
            .query_row("SELECT id, nickname, provider FROM accounts WHERE id = ?1", [id], Self::account_row)
            .optional()
            .map_err(err)
    }
    pub fn accounts(&self) -> Result<Vec<Account>> {
        let mut st = self.app.prepare("SELECT id, nickname, provider FROM accounts ORDER BY created").map_err(err)?;
        let rows = st
            .query_map([], Self::account_row)
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }

    /// Повертає акаунт і код відновлення, який показується лише один раз.
    pub fn register(&mut self, nickname: &str, password: &str, remember: bool) -> Result<(Account, String)> {
        let (nickname, key) = clean_nickname(nickname)?;
        check_password(password)?;
        let taken: i64 = self.app.query_row("SELECT COUNT(*) FROM accounts WHERE nick_key = ?1", [&key], |r| r.get(0)).map_err(err)?;
        if taken > 0 {
            return Err("Акаунт із таким нікнеймом уже є.".into());
        }
        let id = format!("u{}", random_hex(8));
        let code = recovery_code();
        self.app
            .execute(
                "INSERT INTO accounts (id, nickname, nick_key, provider, password, recovery, created) VALUES (?1, ?2, ?3, 'local', ?4, ?5, ?6)",
                params![id, nickname, key, hash_secret(password)?, hash_secret(&code)?, db::now_ms()],
            )
            .map_err(err)?;
        let account = Account { id, nickname, provider: "local".into() };
        self.claim_legacy(&account)?;
        self.sign_in(account.clone(), remember)?;
        Ok((account, code))
    }

    /// Перший акаунт на комп'ютері стає власником даних із версії 1.0.0 разом із їхніми налаштуваннями.
    fn claim_legacy(&self, account: &Account) -> Result<()> {
        let free: i64 = self
            .app
            .query_row(
                "SELECT COUNT(*) FROM universes u WHERE u.id = ?1 AND NOT EXISTS (SELECT 1 FROM members m WHERE m.universe_id = u.id)",
                [LEGACY_ID],
                |r| r.get(0),
            )
            .map_err(err)?;
        if free == 0 {
            return Ok(());
        }
        let db = Db::open(&self.root)?;
        for (key, value) in db.load()?.1 {
            if ACCOUNT_KEYS.contains(&key.as_str()) {
                self.set_scoped(&account.id, &format!("u:legacy:{key}"), &value)?;
            }
        }
        self.app
            .execute("INSERT INTO members (universe_id, account_id, role) VALUES (?1, ?2, 'owner')", [LEGACY_ID, &account.id])
            .map_err(err)?;
        self.set_scoped(&account.id, "legacyOwner", "true")?;
        self.set_scoped(&account.id, "lastUniverse", LEGACY_ID)
    }

    fn sign_in(&mut self, account: Account, remember: bool) -> Result<()> {
        self.open = None;
        self.app_set("remember", if remember { &account.id } else { "" })?;
        self.account = Some(account);
        Ok(())
    }

    pub fn login(&mut self, nickname: &str, password: &str, remember: bool) -> Result<Account> {
        let key = nickname.trim().to_lowercase();
        let row: Option<(String, String)> = self
            .app
            .query_row("SELECT id, password FROM accounts WHERE nick_key = ?1", [&key], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()
            .map_err(err)?;
        match row {
            Some((id, hash)) if verify_secret(password, &hash) => {
                let account = self.find_account_by_id(&id)?.ok_or("Акаунт не знайдено")?;
                self.sign_in(account.clone(), remember)?;
                Ok(account)
            }
            _ => Err("Неправильний нікнейм або пароль.".into()),
        }
    }

    pub fn logout(&mut self) -> Result<()> {
        self.open = None;
        self.account = None;
        self.app_set("remember", "")
    }

    pub fn change_password(&self, old: &str, new: &str) -> Result<()> {
        let me = self.me()?;
        check_password(new)?;
        let hash: String = self.app.query_row("SELECT password FROM accounts WHERE id = ?1", [&me.id], |r| r.get(0)).map_err(err)?;
        if !verify_secret(old, &hash) {
            return Err("Поточний пароль неправильний.".into());
        }
        self.app.execute("UPDATE accounts SET password = ?1 WHERE id = ?2", [&hash_secret(new)?, &me.id]).map_err(err)?;
        Ok(())
    }

    /// Забутий пароль: код відновлення задає новий пароль і видає новий код.
    pub fn reset_password(&mut self, nickname: &str, code: &str, new: &str) -> Result<String> {
        check_password(new)?;
        let key = nickname.trim().to_lowercase();
        let row: Option<(String, Option<String>)> = self
            .app
            .query_row("SELECT id, recovery FROM accounts WHERE nick_key = ?1", [&key], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()
            .map_err(err)?;
        let Some((id, Some(stored))) = row else { return Err("Неправильний нікнейм або код відновлення.".into()) };
        if !verify_secret(&normalize_code(code), &stored) {
            return Err("Неправильний нікнейм або код відновлення.".into());
        }
        let next = recovery_code();
        self.app
            .execute("UPDATE accounts SET password = ?1, recovery = ?2 WHERE id = ?3", params![hash_secret(new)?, hash_secret(&next)?, id])
            .map_err(err)?;
        Ok(next)
    }

    pub fn rename_account(&mut self, nickname: &str) -> Result<Account> {
        let me = self.me()?;
        let (nickname, key) = clean_nickname(nickname)?;
        let taken: i64 = self
            .app
            .query_row("SELECT COUNT(*) FROM accounts WHERE nick_key = ?1 AND id <> ?2", [&key, &me.id], |r| r.get(0))
            .map_err(err)?;
        if taken > 0 {
            return Err("Акаунт із таким нікнеймом уже є.".into());
        }
        self.app.execute("UPDATE accounts SET nickname = ?1, nick_key = ?2 WHERE id = ?3", [&nickname, &key, &me.id]).map_err(err)?;
        let next = Account { nickname, ..me };
        self.account = Some(next.clone());
        Ok(next)
    }

    /* ---------- Всесвіти ---------- */
    fn dir_of(&self, dir: &str) -> PathBuf {
        if dir.is_empty() {
            self.root.clone()
        } else {
            self.root.join(dir)
        }
    }

    pub fn universes(&self) -> Result<Vec<Universe>> {
        let me = self.me()?;
        let mut st = self
            .app
            .prepare(
                "SELECT u.id, u.uid, u.name, u.layout, m.role, u.archived IS NOT NULL, u.pending_name, u.created
                 FROM universes u JOIN members m ON m.universe_id = u.id WHERE m.account_id = ?1 ORDER BY u.created",
            )
            .map_err(err)?;
        let rows = st
            .query_map([&me.id], |r| {
                Ok(Universe {
                    id: r.get(0)?,
                    uid: r.get(1)?,
                    name: r.get(2)?,
                    layout: r.get(3)?,
                    role: Role::parse(&r.get::<_, String>(4)?),
                    archived: r.get(5)?,
                    pending_name: r.get::<_, i64>(6)? != 0,
                    created: r.get(7)?,
                })
            })
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }
    fn universe(&self, id: &str) -> Result<Universe> {
        self.universes()?.into_iter().find(|u| u.id == id).ok_or_else(|| "У вас немає доступу до цього всесвіту.".into())
    }
    fn owned(&self, id: &str) -> Result<Universe> {
        let u = self.universe(id)?;
        if u.role != Role::Owner {
            return Err("Це може зробити лише власник всесвіту.".into());
        }
        Ok(u)
    }
    /// Чи може поточний акаунт змінити роль target на next (None — додати або прибрати).
    fn may_assign(&self, id: &str, target: Option<Role>, next: Option<Role>) -> Result<()> {
        let below = |r: Option<Role>| !matches!(r, Some(Role::Owner | Role::Admin));
        match self.universe(id)?.role {
            Role::Owner => Ok(()),
            Role::Admin if below(target) && below(next) => Ok(()),
            _ => Err("Це може зробити лише власник всесвіту.".into()),
        }
    }
    fn role_of(&self, id: &str, account: &str) -> Result<Option<Role>> {
        Ok(self.members(id)?.into_iter().find(|m| m.id == account).map(|m| m.role))
    }
    fn dir(&self, id: &str) -> Result<String> {
        self.app.query_row("SELECT dir FROM universes WHERE id = ?1", [id], |r| r.get(0)).map_err(err)
    }

    /// Новий порожній всесвіт або (з `uid`) локальна копія всесвіту зі спільної папки.
    pub fn create_universe(&mut self, name: &str, join: Option<(String, String)>) -> Result<Universe> {
        let me = self.me()?;
        let name = clean_name(name)?;
        let id = format!("w{}", random_hex(8));
        let (uid, layout, pending) = match join {
            Some((uid, layout)) => {
                if !uid.chars().all(|c| c.is_ascii_alphanumeric()) || uid.is_empty() || uid.len() > 64 {
                    return Err("Некоректний ідентифікатор всесвіту.".into());
                }
                // «legacy» — спільний ідентифікатор усіх баз 1.0.0, тож таких може бути кілька.
                if uid != "legacy" && self.universes()?.iter().any(|u| u.uid == uid) {
                    return Err("Цей всесвіт уже підключено до вашого акаунта.".into());
                }
                (uid, if layout == "legacy" { "legacy" } else { "v2" }, 0)
            }
            None => (id.clone(), "v2", 1),
        };
        let dir = format!("universes/{id}");
        Db::open(&self.root.join(&dir))?;
        self.app
            .execute(
                "INSERT INTO universes (id, uid, name, dir, layout, pending_name, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![id, uid, name, dir, layout, pending, db::now_ms()],
            )
            .map_err(err)?;
        self.app.execute("INSERT INTO members (universe_id, account_id, role) VALUES (?1, ?2, 'owner')", [&id, &me.id]).map_err(err)?;
        self.universe(&id)
    }

    pub fn open_universe(&mut self, id: &str) -> Result<Universe> {
        let u = self.universe(id)?;
        if u.archived {
            return Err("Всесвіт в архіві. Спершу поверніть його з архіву.".into());
        }
        self.open = None;
        let db = Db::open(&self.dir_of(&self.dir(id)?))?;
        db.daily_snapshot();
        self.open = Some(Open { id: u.id.clone(), db, role: u.role });
        self.setting_set("lastUniverse", id)?;
        Ok(u)
    }
    pub fn close_universe(&mut self) {
        self.open = None;
    }
    pub fn opened(&self) -> Option<&str> {
        self.open.as_ref().map(|o| o.id.as_str())
    }

    /// База відкритого всесвіту. Ідентифікатор від вікна не дає записати у «чужий» всесвіт після перемикання.
    pub fn db(&mut self, universe: &str, write: bool) -> Result<&mut Db> {
        let open = self.open.as_mut().filter(|o| o.id == universe).ok_or("Цей всесвіт зараз не відкритий.")?;
        if write && !open.role.can_write() {
            return Err("У вас доступ лише для перегляду.".into());
        }
        Ok(&mut open.db)
    }

    /// Назва з самого всесвіту (вона синхронізується між комп'ютерами).
    pub fn set_title(&mut self, universe: &str, name: &str) -> Result<()> {
        if self.opened() != Some(universe) {
            return Err("Цей всесвіт зараз не відкритий.".into());
        }
        let name = clean_name(name)?;
        self.app.execute("UPDATE universes SET name = ?1, pending_name = 0 WHERE id = ?2", [&name, universe]).map_err(err)?;
        Ok(())
    }
    pub fn rename_universe(&mut self, id: &str, name: &str) -> Result<()> {
        self.owned(id)?;
        let name = clean_name(name)?;
        self.app.execute("UPDATE universes SET name = ?1, pending_name = 1 WHERE id = ?2", [&name, id]).map_err(err)?;
        Ok(())
    }
    pub fn archive_universe(&mut self, id: &str, archived: bool) -> Result<()> {
        self.owned(id)?;
        if archived && self.opened() == Some(id) {
            self.open = None;
        }
        let at = if archived { Some(db::now_ms()) } else { None };
        self.app.execute("UPDATE universes SET archived = ?1 WHERE id = ?2", params![at, id]).map_err(err)?;
        Ok(())
    }

    /// Видалення = перенесення всієї теки в deleted/ після перевіреного знімка. Нічого не стирається.
    pub fn delete_universe(&mut self, id: &str, confirm_name: &str) -> Result<String> {
        let u = self.owned(id)?;
        if confirm_name.trim() != u.name {
            return Err("Назва для підтвердження не збігається.".into());
        }
        let dir = self.dir(id)?;
        let source = self.dir_of(&dir);
        let members: Vec<(String, String)> = self.members(id)?.into_iter().map(|m| (m.id, m.role.as_str().to_string())).collect();
        if self.opened() == Some(id) {
            self.open = None;
        }
        {
            let db = Db::open(&source)?;
            let name = db.snapshot("before-delete")?;
            db::check_file(&source.join("backups").join(name))?;
            db.checkpoint()?;
        }
        let at = db::now_ms();
        let folder = format!("{at}-{id}");
        let target = self.root.join("deleted").join(&folder);
        std::fs::create_dir_all(&target).map_err(err)?;
        let info = DeletedInfo { name: u.name, uid: u.uid, layout: u.layout, at, members };
        std::fs::write(target.join("universe.json"), serde_json::to_vec_pretty(&info).map_err(err)?).map_err(err)?;
        for part in ["edir.db", "edir.db-wal", "edir.db-shm", "backups"] {
            let from = source.join(part);
            if from.exists() {
                std::fs::rename(&from, target.join(part)).map_err(|e| format!("Не вдалося перенести {part}: {e}"))?;
            }
        }
        if !dir.is_empty() {
            let _ = std::fs::remove_dir(&source);
        }
        self.app.execute("DELETE FROM members WHERE universe_id = ?1", [id]).map_err(err)?;
        self.app.execute("DELETE FROM universes WHERE id = ?1", [id]).map_err(err)?;
        Ok(target.to_string_lossy().into_owned())
    }

    fn deleted_info(&self, folder: &str) -> Result<DeletedInfo> {
        if folder.is_empty() || !folder.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err("Некоректна назва теки.".into());
        }
        let text = std::fs::read(self.root.join("deleted").join(folder).join("universe.json")).map_err(err)?;
        let info: DeletedInfo = serde_json::from_slice(&text).map_err(err)?;
        let me = self.me()?;
        if !info.members.iter().any(|(id, role)| *id == me.id && role == "owner") {
            return Err("Це може зробити лише власник всесвіту.".into());
        }
        Ok(info)
    }
    pub fn deleted(&self) -> Result<Vec<Deleted>> {
        let Ok(entries) = std::fs::read_dir(self.root.join("deleted")) else { return Ok(Vec::new()) };
        let mut out: Vec<Deleted> = entries
            .flatten()
            .filter_map(|e| {
                let folder = e.file_name().to_string_lossy().into_owned();
                self.deleted_info(&folder).ok().map(|i| Deleted { folder, name: i.name, at: i.at })
            })
            .collect();
        out.sort_by(|a, b| b.at.cmp(&a.at));
        Ok(out)
    }
    pub fn restore_universe(&mut self, folder: &str) -> Result<Universe> {
        let info = self.deleted_info(folder)?;
        let id = format!("w{}", random_hex(8));
        let dir = format!("universes/{id}");
        std::fs::create_dir_all(self.root.join("universes")).map_err(err)?;
        std::fs::rename(self.root.join("deleted").join(folder), self.root.join(&dir)).map_err(err)?;
        let _ = std::fs::remove_file(self.root.join(&dir).join("universe.json"));
        self.app
            .execute(
                "INSERT INTO universes (id, uid, name, dir, layout, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![id, info.uid, info.name, dir, info.layout, db::now_ms()],
            )
            .map_err(err)?;
        for (account, role) in info.members {
            if self.find_account_by_id(&account)?.is_some() {
                self.app.execute("INSERT INTO members (universe_id, account_id, role) VALUES (?1, ?2, ?3)", [&id, &account, &role]).map_err(err)?;
            }
        }
        self.universe(&id)
    }
    pub fn purge_deleted(&mut self, folder: &str) -> Result<()> {
        self.deleted_info(folder)?;
        std::fs::remove_dir_all(self.root.join("deleted").join(folder)).map_err(err)
    }

    /// Дані будь-якого свого всесвіту для файлу експорту (без його відкриття).
    pub fn export_universe(&self, id: &str) -> Result<(Vec<String>, Vec<db::Attachment>)> {
        self.universe(id)?;
        let db = Db::open(&self.dir_of(&self.dir(id)?))?;
        Ok((db.load()?.0, db.attachments(None)?))
    }

    /* ---------- Учасники ---------- */
    pub fn members(&self, id: &str) -> Result<Vec<Member>> {
        self.universe(id)?;
        let mut st = self
            .app
            .prepare("SELECT a.id, a.nickname, m.role FROM members m JOIN accounts a ON a.id = m.account_id WHERE m.universe_id = ?1 ORDER BY a.created")
            .map_err(err)?;
        let rows = st
            .query_map([id], |r| Ok(Member { id: r.get(0)?, nickname: r.get(1)?, role: Role::parse(&r.get::<_, String>(2)?) }))
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows)
    }
    fn keeps_owner(&self, id: &str, changed: &str) -> Result<()> {
        let others = self.members(id)?.into_iter().filter(|m| m.id != changed && m.role == Role::Owner).count();
        if others == 0 {
            return Err("У всесвіту має лишатися хоча б один власник.".into());
        }
        Ok(())
    }
    pub fn set_member(&mut self, id: &str, account: &str, role: Role) -> Result<()> {
        self.may_assign(id, self.role_of(id, account)?, Some(role))?;
        if self.find_account_by_id(account)?.is_none() {
            return Err("Такого акаунта немає.".into());
        }
        if role != Role::Owner && self.members(id)?.iter().any(|m| m.id == account && m.role == Role::Owner) {
            self.keeps_owner(id, account)?;
        }
        self.app
            .execute(
                "INSERT INTO members (universe_id, account_id, role) VALUES (?1, ?2, ?3) ON CONFLICT(universe_id, account_id) DO UPDATE SET role = excluded.role",
                [id, account, role.as_str()],
            )
            .map_err(err)?;
        self.refresh_role()
    }
    pub fn remove_member(&mut self, id: &str, account: &str) -> Result<()> {
        self.may_assign(id, self.role_of(id, account)?, None)?;
        self.keeps_owner(id, account)?;
        self.app.execute("DELETE FROM members WHERE universe_id = ?1 AND account_id = ?2", [id, account]).map_err(err)?;
        self.refresh_role()
    }
    fn refresh_role(&mut self) -> Result<()> {
        if let Some(id) = self.opened().map(String::from) {
            match self.universe(&id) {
                Ok(u) => {
                    if let Some(o) = self.open.as_mut() {
                        o.role = u.role;
                    }
                }
                Err(_) => self.open = None,
            }
        }
        Ok(())
    }

    /* ---------- Перед оновленням програми ---------- */
    fn all_dirs(&self) -> Result<Vec<PathBuf>> {
        let mut st = self.app.prepare("SELECT dir FROM universes").map_err(err)?;
        let rows = st
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(err)?
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(err)?;
        Ok(rows.iter().map(|d| self.dir_of(d)).collect())
    }
    /// Перевіряє цілісність усіх баз і робить копії. Будь-яка помилка скасовує оновлення.
    pub fn prepare_update(&self) -> Result<usize> {
        db::check_connection(&self.app)?;
        let dirs = self.all_dirs()?;
        for dir in &dirs {
            if !dir.join("edir.db").is_file() {
                continue;
            }
            let db = Db::open(dir)?;
            db::check_connection(&db.conn).map_err(|e| format!("{}: {e}", dir.display()))?;
            let name = db.snapshot("before-update")?;
            db::check_file(&dir.join("backups").join(name))?;
        }
        let backups = self.root.join("app-backups");
        std::fs::create_dir_all(&backups).map_err(err)?;
        let copy = backups.join(format!("app-{}.db", db::now_ms()));
        self.app.execute("VACUUM INTO ?1", [copy.to_string_lossy().as_ref()]).map_err(err)?;
        let mut old: Vec<PathBuf> = std::fs::read_dir(&backups).map_err(err)?.flatten().map(|e| e.path()).collect();
        old.sort();
        for p in old.iter().rev().skip(10) {
            let _ = std::fs::remove_file(p);
        }
        Ok(dirs.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Item;

    fn temp(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("edir-core-{tag}-{}", random_hex(6)))
    }
    fn item(id: &str, data: &str) -> Item {
        Item { id: id.into(), kind: "state".into(), u: 1, data: data.into() }
    }

    #[test]
    fn passwords_are_hashed_and_checked() {
        let dir = temp("auth");
        let mut c = Core::open_at(&dir).unwrap();
        let (a, code) = c.register("  Олена ", "таємниця", true).unwrap();
        assert_eq!(a.nickname, "Олена");
        let stored: String = c.app.query_row("SELECT password FROM accounts", [], |r| r.get(0)).unwrap();
        assert!(stored.starts_with("$argon2id$"), "{stored}");
        let raw = std::fs::read(dir.join("app.db")).unwrap();
        let wal = std::fs::read(dir.join("app.db-wal")).unwrap_or_default();
        for bytes in [raw, wal] {
            assert!(!bytes.windows("таємниця".len()).any(|w| w == "таємниця".as_bytes()));
            assert!(!bytes.windows(code.len()).any(|w| w == code.as_bytes()));
        }
        assert!(c.register("олена", "інший пароль", false).is_err(), "нікнейм без урахування регістру");
        c.logout().unwrap();
        assert!(c.universes().is_err());
        assert!(c.login("Олена", "не той", false).is_err());
        assert!(c.login("ОЛЕНА", "таємниця", false).is_ok());
        assert!(c.change_password("не той", "новий-пароль").is_err());
        c.change_password("таємниця", "новий-пароль").unwrap();
        c.logout().unwrap();
        assert!(c.login("Олена", "таємниця", false).is_err());
        assert!(c.reset_password("Олена", "AAAA-BBBB-CCCC-DDDD", "третій").is_err());
        let next = c.reset_password("Олена", &code.to_lowercase(), "третій").unwrap();
        assert_ne!(next, code);
        assert!(c.reset_password("Олена", &code, "четвертий").is_err(), "старий код більше не діє");
        assert!(c.login("Олена", "третій", true).is_ok());
        drop(c);
        // «Запам'ятати мене» переживає перезапуск, вихід — скасовує.
        let mut c = Core::open_at(&dir).unwrap();
        assert_eq!(c.current().unwrap().nickname, "Олена");
        c.logout().unwrap();
        drop(c);
        assert!(Core::open_at(&dir).unwrap().current().is_none());
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn universes_are_isolated_and_roles_enforced() {
        let dir = temp("uni");
        let mut c = Core::open_at(&dir).unwrap();
        let (owner, _) = c.register("Власник", "1234", false).unwrap();
        let one = c.create_universe("Перший", None).unwrap();
        let two = c.create_universe("Другий", None).unwrap();
        assert_ne!(one.uid, two.uid);
        c.open_universe(&one.id).unwrap();
        c.db(&one.id, true).unwrap().save(&[item("s1", r#"{"id":"s1","name":"Лише в першому"}"#)]).unwrap();
        assert!(c.db(&two.id, true).is_err(), "запис у невідкритий всесвіт заборонено");
        c.open_universe(&two.id).unwrap();
        assert!(c.db(&two.id, false).unwrap().load().unwrap().0.is_empty());
        assert!(c.db(&one.id, false).is_err());

        let (guest, _) = c.register("Гість", "1234", false).unwrap();
        assert!(c.universes().unwrap().is_empty(), "чужих всесвітів не видно");
        assert!(c.open_universe(&one.id).is_err());
        assert!(c.export_universe(&one.id).is_err());
        c.login("Власник", "1234", false).unwrap();
        c.set_member(&one.id, &guest.id, Role::Viewer).unwrap();
        assert!(c.set_member(&one.id, &owner.id, Role::Editor).is_err(), "останній власник");
        assert!(c.remove_member(&one.id, &owner.id).is_err());

        c.login("Гість", "1234", false).unwrap();
        c.open_universe(&one.id).unwrap();
        assert_eq!(c.db(&one.id, false).unwrap().load().unwrap().0.len(), 1);
        assert!(c.db(&one.id, true).is_err(), "перегляд не пише");
        assert!(c.rename_universe(&one.id, "Моя").is_err());
        assert!(c.delete_universe(&one.id, "Перший").is_err());
        c.setting_set("u:x:vault", "\"C:/guest\"").unwrap();
        c.login("Власник", "1234", false).unwrap();
        assert!(c.settings().unwrap().iter().all(|(k, _)| k != "u:x:vault"), "налаштування не змішуються");
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn admin_manages_only_those_below() {
        let dir = temp("admin");
        let mut c = Core::open_at(&dir).unwrap();
        let device = c.app_get("device").unwrap().unwrap();
        let (owner, _) = c.register("Власник", "1234", false).unwrap();
        let u = c.create_universe("Спільний", None).unwrap();
        let (admin, _) = c.register("Адмін", "1234", false).unwrap();
        let (guest, _) = c.register("Гість", "1234", false).unwrap();
        c.login("Власник", "1234", false).unwrap();
        c.set_member(&u.id, &admin.id, Role::Admin).unwrap();
        c.login("Адмін", "1234", false).unwrap();
        c.open_universe(&u.id).unwrap();
        c.db(&u.id, true).unwrap().save(&[item("s1", r#"{"id":"s1"}"#)]).unwrap();
        c.set_member(&u.id, &guest.id, Role::Editor).unwrap();
        c.set_member(&u.id, &guest.id, Role::Viewer).unwrap();
        assert!(c.set_member(&u.id, &guest.id, Role::Admin).is_err(), "не вище й не рівного собі");
        assert!(c.set_member(&u.id, &admin.id, Role::Owner).is_err());
        assert!(c.set_member(&u.id, &owner.id, Role::Viewer).is_err());
        assert!(c.remove_member(&u.id, &owner.id).is_err());
        assert!(c.delete_universe(&u.id, "Спільний").is_err());
        assert!(c.rename_universe(&u.id, "Інший").is_err());
        c.remove_member(&u.id, &guest.id).unwrap();
        c.login("Гість", "1234", false).unwrap();
        assert!(c.set_member(&u.id, &guest.id, Role::Owner).is_err(), "чужий не додає себе сам");
        drop(c);
        assert_eq!(Core::open_at(&dir).unwrap().app_get("device").unwrap().unwrap(), device, "ідентифікатор комп'ютера сталий");
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn delete_keeps_everything_and_restores() {
        let dir = temp("del");
        let mut c = Core::open_at(&dir).unwrap();
        c.register("Власник", "1234", false).unwrap();
        let u = c.create_universe("Тимчасовий", None).unwrap();
        c.open_universe(&u.id).unwrap();
        c.db(&u.id, true).unwrap().save(&[item("s1", r#"{"id":"s1","name":"Цінне"}"#)]).unwrap();
        assert!(c.delete_universe(&u.id, "не та назва").is_err());
        let path = c.delete_universe(&u.id, "Тимчасовий").unwrap();
        assert!(Path::new(&path).join("edir.db").is_file());
        assert!(std::fs::read_dir(Path::new(&path).join("backups")).unwrap().count() >= 1);
        assert!(c.universes().unwrap().is_empty());
        let list = c.deleted().unwrap();
        assert_eq!(list.len(), 1);
        let back = c.restore_universe(&list[0].folder).unwrap();
        assert_eq!(back.uid, u.uid);
        c.open_universe(&back.id).unwrap();
        assert!(c.db(&back.id, false).unwrap().load().unwrap().0[0].contains("Цінне"));
        c.archive_universe(&back.id, true).unwrap();
        assert!(c.open_universe(&back.id).is_err());
        c.archive_universe(&back.id, false).unwrap();
        assert!(c.open_universe(&back.id).is_ok());
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn database_of_version_1_0_0_is_kept_and_claimed() {
        let dir = temp("legacy");
        {
            let mut old = Db::open(&dir).unwrap();
            old.save(&[item("project", r#"{"id":"project","kind":"project","name":"Едір"}"#)]).unwrap();
            old.meta_set("syncFolder", "\"C:/Drive\"").unwrap();
            old.meta_set("deviceId", "\"dabc\"").unwrap();
            old.attach_put("a1", "image/png", "x.png", b"123").unwrap();
        }
        let mut c = Core::open_at(&dir).unwrap();
        c.register("Перший", "1234", false).unwrap();
        let list = c.universes().unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!((list[0].name.as_str(), list[0].layout.as_str(), list[0].role), ("Едір", "legacy", Role::Owner));
        let settings = c.settings().unwrap();
        assert!(settings.iter().any(|(k, v)| k == "u:legacy:syncFolder" && v == "\"C:/Drive\""));
        assert!(!settings.iter().any(|(k, _)| k.ends_with(":deviceId")));
        c.open_universe(&list[0].id).unwrap();
        assert_eq!(c.db("main", false).unwrap().attachments(None).unwrap().len(), 1);
        assert!(dir.join("edir.db").is_file(), "стара база лишається на місці");
        let snaps = c.db("main", false).unwrap().snapshots().unwrap();
        assert!(snaps.iter().any(|s| s.name.contains("before-migration-1-1-0")));
        c.register("Другий", "1234", false).unwrap();
        assert!(c.universes().unwrap().is_empty(), "другий акаунт не отримує чужі дані");
        assert_eq!(c.prepare_update().unwrap(), 1);
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn update_is_refused_for_a_damaged_database() {
        let dir = temp("broken");
        let mut c = Core::open_at(&dir).unwrap();
        c.register("Власник", "1234", false).unwrap();
        let u = c.create_universe("Зламаний", None).unwrap();
        let file = dir.join("universes").join(&u.id).join("edir.db");
        for extra in ["edir.db-wal", "edir.db-shm"] {
            let _ = std::fs::remove_file(file.with_file_name(extra));
        }
        std::fs::write(&file, b"not a database at all, just garbage bytes").unwrap();
        assert!(c.prepare_update().is_err());
        std::fs::remove_dir_all(dir).ok();
    }
}
