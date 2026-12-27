mod db;
mod files;

use db::{Attachment, Db, HistoryRow, Item, Snapshot};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{Manager, State};

type Result<T> = std::result::Result<T, String>;
struct Store(Mutex<Db>);

fn with<T>(store: &State<Store>, f: impl FnOnce(&mut Db) -> Result<T>) -> Result<T> {
    let mut db = store.0.lock().map_err(|_| "База зайнята".to_string())?;
    f(&mut db)
}

#[derive(Serialize)]
struct Loaded {
    entities: Vec<String>,
    meta: Vec<(String, String)>,
    data_dir: String,
}

#[tauri::command]
fn db_load(store: State<Store>) -> Result<Loaded> {
    with(&store, |db| {
        let (entities, meta) = db.load()?;
        Ok(Loaded { entities, meta, data_dir: db.dir.to_string_lossy().into_owned() })
    })
}
#[tauri::command]
fn db_save(store: State<Store>, items: Vec<Item>) -> Result<()> {
    with(&store, |db| db.save(&items))
}
#[tauri::command]
fn meta_set(store: State<Store>, key: String, value: String) -> Result<()> {
    with(&store, |db| db.meta_set(&key, &value))
}
#[tauri::command]
fn history_list(store: State<Store>, entity_id: Option<String>, limit: i64) -> Result<Vec<HistoryRow>> {
    with(&store, |db| db.history(entity_id.as_deref(), limit))
}
#[tauri::command]
fn attach_put(store: State<Store>, id: String, mime: String, name: String, data: String) -> Result<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    with(&store, |db| db.attach_put(&id, &mime, &name, &bytes))
}
#[tauri::command]
fn attach_get(store: State<Store>, id: Option<String>) -> Result<Vec<Attachment>> {
    with(&store, |db| db.attachments(id.as_deref()))
}
#[tauri::command]
fn attach_ids(store: State<Store>) -> Result<Vec<String>> {
    with(&store, |db| db.attach_ids())
}
#[tauri::command]
fn snapshot_create(store: State<Store>, label: String) -> Result<String> {
    with(&store, |db| db.snapshot(&label))
}
#[tauri::command]
fn snapshot_list(store: State<Store>) -> Result<Vec<Snapshot>> {
    with(&store, |db| db.snapshots())
}
#[derive(Serialize)]
struct SnapshotData {
    entities: Vec<String>,
    attachments: Vec<Attachment>,
}
#[tauri::command]
fn snapshot_read(store: State<Store>, name: String) -> Result<SnapshotData> {
    with(&store, |db| {
        let (entities, attachments) = db.snapshot_read(&name)?;
        Ok(SnapshotData { entities, attachments })
    })
}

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
        .setup(|app| {
            let dir = match std::env::var_os("EDIR_DATA_DIR") {
                Some(d) => std::path::PathBuf::from(d),
                None => app.path().app_data_dir()?,
            };
            let db = Db::open(&dir)?;
            // Одна автоматична копія на добу, перед будь-якими змінами цього запуску.
            let today = db::now_ms() / 86_400_000;
            let has_today = db.snapshots()?.iter().any(|s| s.at / 86_400_000 == today);
            let has_data: i64 = db.conn.query_row("SELECT COUNT(*) FROM entities", [], |r| r.get(0))?;
            if !has_today && has_data > 0 {
                if let Err(e) = db.snapshot("daily") {
                    eprintln!("Не вдалося створити щоденну копію: {e}");
                }
            }
            app.manage(Store(Mutex::new(db)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_load, db_save, meta_set, history_list, attach_put, attach_get, attach_ids,
            snapshot_create, snapshot_list, snapshot_read, fs_list, fs_read, fs_write, save_as
        ])
        .run(tauri::generate_context!())
        .expect("не вдалося запустити Едір - Тендаріс");
}
