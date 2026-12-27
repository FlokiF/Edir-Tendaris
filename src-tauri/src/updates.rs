// Оновлення програми через офіційний Tauri Updater. Пакет приймається лише з підписом,
// який відповідає відкритому ключу з tauri.conf.json, тож адресу сервера можна змінювати безпечно.
use crate::{Store, with};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};
use url::Url;

/// Задається під час збірки релізу (див. .github/workflows/release.yml).
const BUILT_IN_ENDPOINT: Option<&str> = option_env!("EDIR_UPDATE_URL");

#[derive(Serialize)]
pub struct Info {
    version: String,
    endpoint: String,
    built_in: String,
    updated_at: String,
    auto: bool,
    checked_at: String,
}

#[derive(Serialize)]
pub struct Check {
    current: String,
    available: bool,
    version: Option<String>,
    date: Option<String>,
    notes: Option<String>,
}

#[derive(Serialize, Clone)]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

fn endpoint(store: &State<Store>) -> Result<String, String> {
    let custom = with(store, |c| c.app_get("updateEndpoint"))?.unwrap_or_default();
    Ok(if custom.trim().is_empty() { BUILT_IN_ENDPOINT.unwrap_or("").to_string() } else { normalize(&custom) })
}

/// Люди вставляють адресу сторінки репозиторію чи релізів GitHub, а потрібен файл latest.json останнього релізу.
fn normalize(address: &str) -> String {
    let a = address.trim();
    let rest = ["https://github.com/", "http://github.com/", "https://www.github.com/", "github.com/"].iter().find_map(|p| a.strip_prefix(p));
    if let Some(rest) = rest {
        let path: Vec<&str> = rest.split(['?', '#']).next().unwrap_or("").trim_end_matches('/').split('/').collect();
        if let [owner, repo, tail @ ..] = path.as_slice() {
            let page = matches!(tail, [] | ["releases"] | ["releases", "latest"] | ["releases", "tag", _]);
            if page && !owner.is_empty() && !repo.is_empty() {
                return format!("https://github.com/{owner}/{}/releases/latest/download/latest.json", repo.trim_end_matches(".git"));
            }
        }
    }
    a.to_string()
}

/// Зрозуміле пояснення замість тексту бібліотеки.
fn explain(error: &Error) -> String {
    match error {
        Error::Serialization(_) => "За цією адресою немає опису оновлення (файлу latest.json). Перевірте адресу або натисніть «Типова».".into(),
        Error::ReleaseNotFound => "Сервер не віддав опис оновлення: адреса помилкова або реліз ще не опублікований.".into(),
        Error::Reqwest(_) | Error::Network(_) => "Немає зв’язку із сервером оновлень. Перевірте інтернет і спробуйте ще раз.".into(),
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => "В останньому релізі немає пакета для цієї системи.".into(),
        other => other.to_string(),
    }
}

fn parts(v: &str) -> Vec<u64> {
    v.trim_start_matches('v').split(['.', '-']).take(3).map(|x| x.parse().unwrap_or(0)).collect()
}

async fn find(app: &AppHandle, store: &State<'_, Store>) -> Result<Option<Update>, String> {
    let address = endpoint(store)?;
    if address.is_empty() {
        return Err("Адресу сервера оновлень не налаштовано.".into());
    }
    let url = Url::parse(&address).map_err(|_| "Некоректна адреса сервера оновлень.".to_string())?;
    let updater = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| format!("Адреса оновлень не підходить: {e}"))?
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| format!("Не вдалося перевірити оновлення. {}", explain(&e)))
}

#[tauri::command]
pub fn update_info(app: AppHandle, store: State<Store>) -> Result<Info, String> {
    let (updated_at, auto, checked_at) = with(&store, |c| {
        Ok((
            c.app_get("updatedAt")?.unwrap_or_default(),
            c.app_get("autoUpdate")?.as_deref() != Some("false"),
            c.app_get("updateChecked")?.unwrap_or_default(),
        ))
    })?;
    Ok(Info {
        version: app.package_info().version.to_string(),
        endpoint: endpoint(&store)?,
        built_in: BUILT_IN_ENDPOINT.unwrap_or("").to_string(),
        updated_at,
        auto,
        checked_at,
    })
}

#[tauri::command]
pub async fn update_check(app: AppHandle, store: State<'_, Store>) -> Result<Check, String> {
    let current = app.package_info().version.to_string();
    Ok(match find(&app, &store).await? {
        Some(u) => Check {
            current,
            available: true,
            date: u.raw_json.get("pub_date").and_then(|d| d.as_str()).map(String::from),
            notes: u.body.clone(),
            version: Some(u.version.clone()),
        },
        None => Check { current, available: false, version: None, date: None, notes: None },
    })
}

/// Копії та перевірка баз → завантаження → перевірка підпису → встановлення → перезапуск.
#[tauri::command]
pub async fn update_install(app: AppHandle, store: State<'_, Store>) -> Result<(), String> {
    let update = find(&app, &store).await?.ok_or("Нової версії немає.")?;
    // Сумісність: реліз може вимагати спершу перейти на проміжну версію.
    if let Some(min) = update.raw_json.get("minVersion").and_then(|v| v.as_str()) {
        if parts(&update.current_version) < parts(min) {
            return Err(format!("Це оновлення вимагає щонайменше версію {min}. Встановіть її інсталятором."));
        }
    }
    let _ = app.emit("update-stage", "backup");
    with(&store, |c| c.prepare_update()).map_err(|e| format!("Оновлення скасовано, дані не змінювалися. {e}"))?;

    let _ = app.emit("update-stage", "download");
    let mut downloaded = 0u64;
    let handle = app.clone();
    let bytes = update
        .download(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = handle.emit("update-progress", Progress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| format!("Пакет не прийнято (завантаження або підпис): {}", explain(&e)))?;

    let _ = app.emit("update-stage", "install");
    // У Windows встановлювач сам закриває програму, оновлює файли й запускає її знову.
    update.install(bytes).map_err(|e| format!("Не вдалося встановити оновлення, стара версія лишається: {e}"))?;
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::normalize;

    #[test]
    fn github_pages_become_manifest_address() {
        let want = "https://github.com/FlokiF/Edir-Tendaris/releases/latest/download/latest.json";
        for a in [
            "https://github.com/FlokiF/Edir-Tendaris",
            "https://github.com/FlokiF/Edir-Tendaris.git",
            " https://github.com/FlokiF/Edir-Tendaris/releases ",
            "https://github.com/FlokiF/Edir-Tendaris/releases/",
            "https://github.com/FlokiF/Edir-Tendaris/releases/latest",
            "https://github.com/FlokiF/Edir-Tendaris/releases/tag/v1.1.0",
            "github.com/FlokiF/Edir-Tendaris/releases?page=1",
            want,
        ] {
            assert_eq!(normalize(a), want, "{a}");
        }
        for a in ["https://example.org/latest.json", "http://127.0.0.1:8/latest.json", "https://github.com/a/b/releases/download/v1/latest.json", "https://github.com/a"] {
            assert_eq!(normalize(a), a);
        }
    }
}
