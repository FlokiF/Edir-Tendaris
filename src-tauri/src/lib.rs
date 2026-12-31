mod core;
mod db;
mod files;
mod presence;
mod server;
mod updates;
mod vault;

use crate::core::{Account, Core, Deleted, Member, Role, Universe};
use db::{Attachment, HistoryRow, Item, Snapshot};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{Manager, State};

type Result<T> = std::result::Result<T, String>;
pub(crate) struct Store(Mutex<Core>);

pub(crate) fn with<T>(store: &State<Store>, f: impl FnOnce(&mut Core) -> Result<T>) -> Result<T> {
    let mut core = store.0.lock().map_err(|_| "База зайнята".to_string())?;
    f(&mut core)
}

/* ---------- Акаунти ---------- */
#[derive(Serialize)]
struct AuthState {
    accounts: Vec<Account>,
    current: Option<Account>,
    opened: Option<String>,
    data_dir: String,
}
#[derive(Serialize)]
struct Registered {
    account: Account,
    recovery: String,
}

#[tauri::command]
fn auth_state(store: State<Store>) -> Result<AuthState> {
    with(&store, |c| {
        Ok(AuthState {
            accounts: c.accounts()?,
            current: c.current(),
            opened: c.opened().map(String::from),
            data_dir: c.root.to_string_lossy().into_owned(),
        })
    })
}
// Argon2 навмисно повільний, тому ці команди виконуються поза потоком вікна (async).
#[tauri::command]
async fn auth_register(store: State<'_, Store>, nickname: String, password: String, remember: bool) -> Result<Registered> {
    with(&store, |c| c.register(&nickname, &password, remember).map(|(account, recovery)| Registered { account, recovery }))
}
#[tauri::command]
async fn auth_login(store: State<'_, Store>, nickname: String, password: String, remember: bool) -> Result<Account> {
    with(&store, |c| c.login(&nickname, &password, remember))
}
#[tauri::command]
fn auth_logout(store: State<Store>) -> Result<()> {
    with(&store, |c| c.logout())
}
#[tauri::command]
async fn auth_change_password(store: State<'_, Store>, old: String, new: String) -> Result<()> {
    with(&store, |c| c.change_password(&old, &new))
}
#[tauri::command]
async fn auth_reset_password(store: State<'_, Store>, nickname: String, code: String, password: String) -> Result<String> {
    with(&store, |c| c.reset_password(&nickname, &code, &password))
}
#[tauri::command]
fn auth_rename(store: State<Store>, nickname: String) -> Result<Account> {
    with(&store, |c| c.rename_account(&nickname))
}

/* ---------- Налаштування ---------- */
#[tauri::command]
fn settings_all(store: State<Store>) -> Result<Vec<(String, String)>> {
    with(&store, |c| c.settings())
}
#[tauri::command]
fn settings_set(store: State<Store>, key: String, value: String) -> Result<()> {
    with(&store, |c| c.setting_set(&key, &value))
}
#[tauri::command]
fn app_setting(store: State<Store>, key: String) -> Result<Option<String>> {
    with(&store, |c| c.app_get(&key))
}
#[tauri::command]
fn app_setting_set(store: State<Store>, key: String, value: String) -> Result<()> {
    // Вікно може змінювати лише ці загальні параметри.
    if !["autoUpdate", "updateEndpoint", "updateChecked", "placeTypes", "creatureTypes", "artifactTypes", "termTypes", "stateTypes", "orgTypes", "conflictTypes", "eventTypes", "modules", "window"].contains(&key.as_str()) {
        return Err("Невідомий параметр".into());
    }
    with(&store, |c| c.app_set(&key, &value))
}

/* ---------- Всесвіти ---------- */
#[tauri::command]
fn universe_list(store: State<Store>) -> Result<Vec<Universe>> {
    with(&store, |c| c.universes())
}
#[tauri::command]
fn universe_create(store: State<Store>, name: String, uid: Option<String>, layout: Option<String>) -> Result<Universe> {
    with(&store, |c| c.create_universe(&name, uid.map(|u| (u, layout.unwrap_or_default()))))
}
#[tauri::command]
fn universe_open(store: State<Store>, id: String) -> Result<Universe> {
    with(&store, |c| c.open_universe(&id))
}
#[tauri::command]
fn universe_close(store: State<Store>) -> Result<()> {
    with(&store, |c| {
        c.close_universe();
        Ok(())
    })
}
#[tauri::command]
fn universe_rename(store: State<Store>, id: String, name: String) -> Result<()> {
    with(&store, |c| c.rename_universe(&id, &name))
}
#[tauri::command]
fn universe_set_title(store: State<Store>, id: String, name: String) -> Result<()> {
    with(&store, |c| c.set_title(&id, &name))
}
#[tauri::command]
fn universe_archive(store: State<Store>, id: String, archived: bool) -> Result<()> {
    with(&store, |c| c.archive_universe(&id, archived))
}
#[tauri::command]
fn universe_delete(store: State<Store>, id: String, confirm: String) -> Result<String> {
    with(&store, |c| c.delete_universe(&id, &confirm))
}
#[tauri::command]
fn universe_deleted(store: State<Store>) -> Result<Vec<Deleted>> {
    with(&store, |c| c.deleted())
}
#[tauri::command]
fn universe_restore(store: State<Store>, folder: String) -> Result<Universe> {
    with(&store, |c| c.restore_universe(&folder))
}
#[tauri::command]
fn universe_purge(store: State<Store>, folder: String) -> Result<()> {
    with(&store, |c| c.purge_deleted(&folder))
}
#[derive(Serialize)]
struct Dump {
    entities: Vec<String>,
    attachments: Vec<Attachment>,
}
#[tauri::command]
fn universe_export(store: State<Store>, id: String) -> Result<Dump> {
    with(&store, |c| c.export_universe(&id).map(|(entities, attachments)| Dump { entities, attachments }))
}
#[tauri::command]
fn member_list(store: State<Store>, id: String) -> Result<Vec<Member>> {
    with(&store, |c| c.members(&id))
}
#[tauri::command]
fn member_set(store: State<Store>, id: String, account: String, role: Role) -> Result<()> {
    with(&store, |c| c.set_member(&id, &account, role))
}
#[tauri::command]
fn member_remove(store: State<Store>, id: String, account: String) -> Result<()> {
    with(&store, |c| c.remove_member(&id, &account))
}

/* ---------- Дані відкритого всесвіту ---------- */
#[derive(Serialize)]
struct Loaded {
    entities: Vec<String>,
    meta: Vec<(String, String)>,
    data_dir: String,
}

#[tauri::command]
fn db_load(store: State<Store>, universe: String) -> Result<Loaded> {
    with(&store, |c| {
        let db = c.db(&universe, false)?;
        let (entities, meta) = db.load()?;
        Ok(Loaded { entities, meta, data_dir: db.dir.to_string_lossy().into_owned() })
    })
}
#[tauri::command]
fn db_save(store: State<Store>, universe: String, items: Vec<Item>) -> Result<()> {
    with(&store, |c| c.db(&universe, true)?.save(&items))
}
#[tauri::command]
fn meta_set(store: State<Store>, universe: String, key: String, value: String) -> Result<()> {
    with(&store, |c| c.db(&universe, true)?.meta_set(&key, &value))
}
#[tauri::command]
fn history_list(store: State<Store>, universe: String, entity_id: Option<String>, limit: i64) -> Result<Vec<HistoryRow>> {
    with(&store, |c| c.db(&universe, false)?.history(entity_id.as_deref(), limit))
}
#[tauri::command]
fn attach_put(store: State<Store>, universe: String, id: String, mime: String, name: String, data: String) -> Result<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    with(&store, |c| c.db(&universe, true)?.attach_put(&id, &mime, &name, &bytes))
}
#[tauri::command]
fn attach_get(store: State<Store>, universe: String, id: Option<String>) -> Result<Vec<Attachment>> {
    with(&store, |c| c.db(&universe, false)?.attachments(id.as_deref()))
}
#[tauri::command]
fn attach_ids(store: State<Store>, universe: String) -> Result<Vec<String>> {
    with(&store, |c| c.db(&universe, false)?.attach_ids())
}
#[tauri::command]
fn snapshot_create(store: State<Store>, universe: String, label: String) -> Result<String> {
    with(&store, |c| c.db(&universe, false)?.snapshot(&label))
}
#[tauri::command]
fn snapshot_list(store: State<Store>, universe: String) -> Result<Vec<Snapshot>> {
    with(&store, |c| c.db(&universe, false)?.snapshots())
}
#[tauri::command]
fn snapshot_read(store: State<Store>, universe: String, name: String) -> Result<Dump> {
    with(&store, |c| {
        let (entities, attachments) = c.db(&universe, false)?.snapshot_read(&name)?;
        Ok(Dump { entities, attachments })
    })
}

/* ---------- Файли в обраних користувачем папках ---------- */
#[tauri::command]
fn fs_list(root: String, ext: String) -> Result<Vec<String>> {
    let path = files::join_safe(&root, "")?;
    files::list(&path, &ext)
}
#[tauri::command]
fn fs_read(root: String, rel: String) -> Result<Option<String>> {
    files::read_opt(&files::join_safe(&root, &rel)?)
}
#[tauri::command]
fn fs_write(root: String, rel: String, data: String) -> Result<()> {
    files::write_atomic(&files::join_safe(&root, &rel)?, data.as_bytes())
}
/// Двійковий файл поруч із нотатками (зображення). Наявний файл не чіпаємо.
#[tauri::command]
fn fs_put_file(root: String, rel: String, data: String) -> Result<()> {
    files::put_base64(&files::join_safe(&root, &rel)?, &data)
}
/// Зберегти у файл, обраний у системному вікні «Зберегти як».
#[tauri::command]
fn save_as(path: String, data: String, base64: bool) -> Result<()> {
    use base64::Engine;
    let bytes = if base64 {
        base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?
    } else {
        data.into_bytes()
    };
    files::write_atomic(std::path::Path::new(&path), &bytes)
}

pub fn run() {
    tauri::Builder::default()
        // Друге вікно тієї ж бази могло б перезаписати зміни першого.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dir = match std::env::var_os("EDIR_DATA_DIR") {
                Some(d) => std::path::PathBuf::from(d),
                None => app.path().app_data_dir()?,
            };
            let core = Core::open_at(&dir)?;
            // Коли встановлено цю версію (для сторінки «Оновлення програми»).
            let version = app.package_info().version.to_string();
            if core.app_get("version")?.as_deref() != Some(version.as_str()) {
                core.app_set("version", &version)?;
                core.app_set("updatedAt", &db::now_ms().to_string())?;
            }
            // Типово програма відкривається на весь екран; хто вибрав вікно, той бачить вікно одразу.
            if core.app_get("window")?.as_deref() == Some("window") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_fullscreen(false);
                }
            }
            app.manage(Store(Mutex::new(core)));
            app.manage(server::Online::default());
            app.manage(presence::Presence::start());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            auth_state, auth_register, auth_login, auth_logout, auth_change_password, auth_reset_password, auth_rename,
            settings_all, settings_set, app_setting, app_setting_set,
            universe_list, universe_create, universe_open, universe_close, universe_rename, universe_set_title,
            universe_archive, universe_delete, universe_deleted, universe_restore, universe_purge, universe_export,
            member_list, member_set, member_remove,
            db_load, db_save, meta_set, history_list, attach_put, attach_get, attach_ids,
            snapshot_create, snapshot_list, snapshot_read, fs_list, fs_read, fs_write, fs_put_file, save_as,
            server::server_probe, server::server_enter, server::server_recover, server::server_preview, server::server_call, server::server_leave, server::server_saved,
            server::server_copies, server::server_copy_pull, server::server_copy_restore, presence::presence_set, presence::presence_status,
            updates::update_info, updates::update_check, updates::update_install
        ])
        .run(tauri::generate_context!())
        .expect("не вдалося запустити Едір - Тендаріс");
}
