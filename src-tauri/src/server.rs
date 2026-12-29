// Зв'язок із сервером групи. Уся мережа тут, а не у вікні: вікно не бачить жетонів і не може звернутися деінде.
// Незахищений http дозволено лише туди, де канал уже зашифровано (Tailscale) або він не виходить із комп'ютера.
use crate::{db, vault, with, Store};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, State};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;
use url::{Host, Url};

const DEFAULT_PORT: u16 = 8790;
const KEEP_BACKUPS: usize = 10;

/// Помилка для вікна: код із контракту та пояснення.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Fail {
    code: String,
    message: String,
}
type Result<T> = std::result::Result<T, Fail>;
fn fail(code: &str, message: impl Into<String>) -> Fail {
    Fail { code: code.into(), message: message.into() }
}
impl From<String> for Fail {
    fn from(message: String) -> Fail {
        fail("invalid", message)
    }
}

#[derive(Serialize, Deserialize, Clone)]
struct Saved {
    address: String,
    refresh: String,
}
struct Session {
    account: String,
    saved: Saved,
    access: String,
}
struct Pinned {
    host: String,
    addrs: Vec<SocketAddr>,
    http: reqwest::Client,
}
#[derive(Default)]
pub struct Online {
    session: Mutex<Option<Session>>,
    pinned: Mutex<Option<Pinned>>,
}

/// Діапазони, які Tailscale видає пристроям: 100.64.0.0/10 та fd7a:115c:a1e0::/48.
fn private_channel(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => v.is_loopback() || (v.octets()[0] == 100 && (64..128).contains(&v.octets()[1])),
        IpAddr::V6(v) => match v.to_ipv4_mapped() {
            Some(m) => private_channel(IpAddr::V4(m)),
            None => v.is_loopback() || v.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0],
        },
    }
}

/// «homedroid», «100.101.102.103:8790» чи «https://…» → адреса без шляху.
fn normalize(address: &str) -> Result<Url> {
    let a = address.trim().trim_end_matches('/');
    if a.is_empty() || a.ends_with(':') {
        return Err(fail("invalid", "Вкажіть адресу сервера."));
    }
    let full = if a.contains("://") { a.to_string() } else { format!("http://{a}") };
    let mut u = Url::parse(&full).map_err(|_| fail("invalid", "Адреса сервера має вигляд homedroid або 100.x.y.z:8790."))?;
    if !matches!(u.scheme(), "http" | "https") || u.host().is_none() || !u.username().is_empty() || u.password().is_some() || !matches!(u.path(), "" | "/") || u.query().is_some() || u.fragment().is_some() {
        return Err(fail("invalid", "Адреса сервера має вигляд homedroid або 100.x.y.z:8790."));
    }
    if u.scheme() == "http" && u.port().is_none() && !a.ends_with(":80") {
        let _ = u.set_port(Some(DEFAULT_PORT));
    }
    Ok(u)
}

fn builder() -> reqwest::ClientBuilder {
    reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).connect_timeout(Duration::from_secs(8)).pool_idle_timeout(Duration::from_secs(50))
}

impl Online {
    /// Клієнт, прив'язаний до перевірених адрес: ім'я не може «переїхати» назовні між перевіркою та запитом.
    async fn http(&self, base: &Url) -> Result<reqwest::Client> {
        let host = base.host_str().unwrap_or_default().to_string();
        let mut slot = self.pinned.lock().await;
        let mut addrs: Vec<SocketAddr> = Vec::new();
        if base.scheme() == "http" {
            let port = base.port_or_known_default().unwrap_or(DEFAULT_PORT);
            addrs = match base.host() {
                Some(Host::Ipv4(ip)) => vec![SocketAddr::new(ip.into(), port)],
                Some(Host::Ipv6(ip)) => vec![SocketAddr::new(ip.into(), port)],
                _ => tokio::time::timeout(Duration::from_secs(8), tokio::net::lookup_host((host.as_str(), port))).await.ok().and_then(|r| r.ok())
                    .ok_or_else(|| fail("unavailable", format!("Не вдалося знайти «{host}» у мережі. Перевірте, чи ввімкнено Tailscale на цьому комп’ютері.")))?.collect(),
            };
            let all = addrs.len();
            addrs.retain(|a| private_channel(a.ip()));
            if addrs.is_empty() {
                return Err(if all == 0 { fail("unavailable", format!("Не вдалося знайти «{host}» у мережі.")) } else {
                    fail("invalid", "Ця адреса веде повз Tailscale, і пароль пішов би незашифрованим. Вкажіть ім’я або адресу 100.x.y.z телефона з Tailscale.")
                });
            }
            addrs.sort();
        }
        if let Some(p) = slot.as_ref().filter(|p| p.host == host && p.addrs == addrs) {
            return Ok(p.http.clone());
        }
        let b = if addrs.is_empty() { builder() } else { builder().no_proxy().resolve_to_addrs(&host, &addrs) };
        let http = b.build().map_err(|e| fail("unavailable", e.to_string()))?;
        *slot = Some(Pinned { host, addrs, http: http.clone() });
        Ok(http)
    }

    async fn send(&self, address: &str, method: &str, path: &str, body: Option<&Value>, access: &str) -> Result<Value> {
        let base = normalize(address)?;
        let http = self.http(&base).await?;
        let url = base.join(path).map_err(|_| fail("invalid", "Некоректний запит."))?;
        if url.origin() != base.origin() || !url.path().starts_with("/v1/") {
            return Err(fail("invalid", "Некоректний запит."));
        }
        let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|_| fail("invalid", "Некоректний запит."))?;
        let mut r = http.request(method, url).timeout(Duration::from_secs(90));
        if !access.is_empty() {
            r = r.bearer_auth(access);
        }
        if let Some(b) = body {
            r = r.header("content-type", "application/json").body(b.to_string());
        }
        let res = r.send().await.map_err(offline)?;
        let (status, text) = (res.status(), res.text().await.map_err(offline)?);
        let value: Value = serde_json::from_str(&text).map_err(|_| fail("unavailable", "За цією адресою відповідає не сервер Едір - Тендаріс."))?;
        if status.is_success() {
            return Ok(value);
        }
        let get = |k: &str| value.get(k).and_then(|v| v.as_str()).map(String::from);
        Err(match (get("error"), get("message")) {
            (Some(code), Some(message)) => Fail { code, message },
            _ => fail("unavailable", format!("Сервер відповів помилкою {}.", status.as_u16())),
        })
    }

    /// Адреса, до якої належить поточний акаунт, і чинний короткий жетон. stale — цей жетон сервер уже не приймає.
    async fn ticket(&self, store: &State<'_, Store>, stale: Option<&str>) -> Result<(String, String)> {
        let (root, account) = who(store)?;
        let mut slot = self.session.lock().await;
        if slot.as_ref().map(|s| s.account != account).unwrap_or(true) {
            let saved = vault::load(&root, &account)?.and_then(|s| serde_json::from_str::<Saved>(&s).ok()).ok_or_else(|| fail("unauthorized", "Увійдіть на сервер."))?;
            *slot = Some(Session { account: account.clone(), saved, access: String::new() });
        }
        let s = slot.as_mut().unwrap();
        // Поки чекали на замок, інший запит міг уже оновити жетон.
        if s.access.is_empty() || stale == Some(s.access.as_str()) {
            let r = self.send(&s.saved.address, "POST", "/v1/auth/refresh", Some(&json!({ "refresh": s.saved.refresh, "appVersion": env!("CARGO_PKG_VERSION") })), "").await?;
            let field = |k: &str| r.get(k).and_then(|v| v.as_str()).map(String::from).ok_or_else(|| fail("unavailable", "Сервер відповів незрозуміло."));
            let (access, refresh) = (field("access")?, field("refresh")?);
            // Спершу зберегти, потім користуватися: інакше обрив програми коштував би повторного входу.
            s.saved.refresh = refresh;
            vault::save(&root, &account, &serde_json::to_string(&s.saved).unwrap())?;
            s.access = access;
        }
        Ok((s.saved.address.clone(), s.access.clone()))
    }
}

fn offline(e: reqwest::Error) -> Fail {
    fail("unavailable", if e.is_timeout() { "Сервер не відповідає вчасно." } else if e.is_connect() { "Немає зв’язку із сервером. Перевірте Tailscale на цьому комп’ютері та чи працює HomeDroid на телефоні." } else { "Зв’язок із сервером обірвався." })
}
fn who(store: &State<Store>) -> std::result::Result<(PathBuf, String), String> {
    with(store, |c| Ok((c.root.clone(), c.current().ok_or("Спершу увійдіть в акаунт.")?.id)))
}

#[tauri::command]
pub async fn server_probe(online: State<'_, Online>, address: String) -> Result<Value> {
    let v = online.send(&address, "GET", "/v1/version", None, "").await?;
    if v.get("app").and_then(|a| a.as_str()) != Some("edir-server") {
        return Err(fail("unavailable", "За цією адресою відповідає не сервер Едір - Тендаріс."));
    }
    Ok(json!({ "address": normalize(&address)?.as_str().trim_end_matches('/'), "info": v }))
}

/// kind: setup — перший власник, register — за запрошенням, login — вхід. Жетони лишаються тут.
#[tauri::command]
pub async fn server_enter(app: AppHandle, store: State<'_, Store>, online: State<'_, Online>, address: String, kind: String, body: Value, device_name: String) -> Result<Value> {
    let path = match kind.as_str() {
        "setup" => "/v1/setup",
        "register" => "/v1/auth/register",
        "login" => "/v1/auth/login",
        _ => return Err(fail("invalid", "Невідомий спосіб входу.")),
    };
    let (root, account) = who(&store)?;
    let device = with(&store, |c| c.app_get("device"))?.unwrap_or_default();
    let mut body = body;
    // Різні акаунти на одному комп'ютері — різні пристрої: вихід одного не зачіпає іншого.
    let device_name = Some(device_name).filter(|n| !n.trim().is_empty() && n != "Мій комп’ютер").or_else(|| std::env::var("COMPUTERNAME").ok()).unwrap_or_else(|| "Комп’ютер".into());
    body["device"] = json!({ "id": format!("{device}_{account}").chars().take(80).collect::<String>(), "name": device_name, "platform": std::env::consts::OS, "appVersion": app.package_info().version.to_string() });
    let address = normalize(&address)?.as_str().trim_end_matches('/').to_string();
    let r = online.send(&address, "POST", path, Some(&body), "").await?;
    let token = |k: &str| r["tokens"][k].as_str().map(String::from).ok_or_else(|| fail("unavailable", "Сервер відповів незрозуміло."));
    let saved = Saved { address: address.clone(), refresh: token("refresh")? };
    vault::save(&root, &account, &serde_json::to_string(&saved).unwrap())?;
    *online.session.lock().await = Some(Session { account, access: token("access")?, saved });
    Ok(json!({ "address": address, "user": r["user"], "recovery": r["recovery"] }))
}

#[tauri::command]
pub async fn server_recover(online: State<'_, Online>, address: String, login: String, code: String, password: String) -> Result<Value> {
    online.send(&address, "POST", "/v1/auth/recover", Some(&json!({ "login": login, "code": code, "password": password })), "").await
}

/// Хто й куди запрошує — ще до створення акаунта.
#[tauri::command]
pub async fn server_preview(online: State<'_, Online>, address: String, code: String) -> Result<Value> {
    online.send(&address, "POST", "/v1/invites/preview", Some(&json!({ "code": code })), "").await
}

#[tauri::command]
pub async fn server_call(store: State<'_, Store>, online: State<'_, Online>, method: String, path: String, body: Option<Value>) -> Result<Value> {
    // Відповіді з жетонами видає лише цей модуль.
    if ["/v1/auth/login", "/v1/auth/register", "/v1/auth/refresh", "/v1/setup"].iter().any(|p| path.starts_with(p)) {
        return Err(fail("invalid", "Некоректний запит."));
    }
    let (address, access) = online.ticket(&store, None).await?;
    match online.send(&address, &method, &path, body.as_ref(), &access).await {
        Err(e) if e.code == "unauthorized" => {
            let (address, access) = online.ticket(&store, Some(&access)).await?;
            online.send(&address, &method, &path, body.as_ref(), &access).await
        }
        r => r,
    }
}

/// Вийти: сервер забуває сеанс, а якщо він недоступний — жетон однаково стирається тут.
#[tauri::command]
pub async fn server_leave(store: State<'_, Store>, online: State<'_, Online>) -> Result<()> {
    let (root, account) = who(&store)?;
    if let Ok((address, access)) = online.ticket(&store, None).await {
        let _ = online.send(&address, "POST", "/v1/auth/logout", Some(&json!({})), &access).await;
    }
    vault::clear(&root, &account);
    *online.session.lock().await = None;
    Ok(())
}
#[tauri::command]
pub fn server_saved(store: State<Store>) -> Result<bool> {
    let (root, account) = who(&store)?;
    Ok(vault::load(&root, &account)?.is_some())
}

/* ---------- Копії сервера на комп'ютері власника ---------- */
#[derive(Serialize)]
pub struct Copy {
    name: String,
    size: u64,
    path: String,
}
fn copies(dir: &std::path::Path) -> Vec<Copy> {
    let mut out: Vec<Copy> = std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| {
        let name = e.file_name().to_string_lossy().to_string();
        (name.starts_with("edir-server-") && name.ends_with(".db")).then(|| Copy { size: e.metadata().map(|m| m.len()).unwrap_or(0), path: e.path().to_string_lossy().into_owned(), name })
    }).collect();
    out.sort_by(|a, b| b.name.cmp(&a.name));
    out
}
#[tauri::command]
pub fn server_copies(store: State<Store>) -> Result<Vec<Copy>> {
    Ok(copies(&who(&store)?.0.join("server-backups")))
}
/// Завантажити → звірити контрольну суму → перевірити базу → лише тоді прибрати найстаріші.
#[tauri::command]
pub async fn server_copy_pull(store: State<'_, Store>, online: State<'_, Online>, name: String) -> Result<Vec<Copy>> {
    use sha2::{Digest, Sha256};
    if !name.starts_with("edir-server-") || !name.ends_with(".db") || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.') || name.contains("..") {
        return Err(fail("invalid", "Некоректна назва копії."));
    }
    let dir = who(&store)?.0.join("server-backups");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let (file, part) = (dir.join(&name), dir.join(format!("{name}.part")));
    if !file.exists() {
        // Дрібний запит спершу: він оновить жетон, якщо той застарів.
        server_call(store.clone(), online.clone(), "GET".into(), "/v1/admin/backups".into(), None).await?;
        let (address, access) = online.ticket(&store, None).await?;
        let base = normalize(&address)?;
        let url = base.join(&format!("/v1/admin/backups/{name}")).map_err(|_| fail("invalid", "Некоректний запит."))?;
        let mut res = online.http(&base).await?.get(url).bearer_auth(access).timeout(Duration::from_secs(1800)).send().await.map_err(offline)?;
        if !res.status().is_success() {
            return Err(fail("not-found", "Сервер не віддав цю копію."));
        }
        let expected = res.headers().get("x-sha256").and_then(|h| h.to_str().ok()).unwrap_or_default().to_string();
        let mut out = tokio::fs::File::create(&part).await.map_err(|e| e.to_string())?;
        let mut hash = Sha256::new();
        while let Some(chunk) = res.chunk().await.map_err(offline)? {
            hash.update(&chunk);
            out.write_all(&chunk).await.map_err(|e| e.to_string())?;
        }
        out.sync_all().await.map_err(|e| e.to_string())?;
        drop(out);
        let got: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if got != expected || db::check_file(&part).is_err() {
            let _ = std::fs::remove_file(&part);
            return Err(fail("unavailable", "Копія дійшла пошкодженою, її відкинуто. Попередні копії на місці."));
        }
        std::fs::rename(&part, &file).map_err(|e| e.to_string())?;
    }
    for old in copies(&dir).into_iter().skip(KEEP_BACKUPS) {
        let _ = std::fs::remove_file(old.path);
    }
    Ok(copies(&dir))
}
/// Новий або очищений телефон: віддати порожньому серверу копію з комп'ютера за кодом налаштування.
#[tauri::command]
pub async fn server_copy_restore(store: State<'_, Store>, online: State<'_, Online>, address: String, code: String, name: String) -> Result<Value> {
    let dir = who(&store)?.0.join("server-backups");
    let copy = copies(&dir).into_iter().find(|c| c.name == name).ok_or_else(|| fail("not-found", "Немає такої копії."))?;
    db::check_file(std::path::Path::new(&copy.path))?;
    let bytes = tokio::fs::read(&copy.path).await.map_err(|e| e.to_string())?;
    let base = normalize(&address)?;
    let url = base.join("/v1/setup/restore").map_err(|_| fail("invalid", "Некоректний запит."))?;
    let res = online.http(&base).await?.post(url).header("x-setup-code", code.trim()).header("content-type", "application/octet-stream").timeout(Duration::from_secs(1800)).body(bytes).send().await.map_err(offline)?;
    let ok = res.status().is_success();
    let v: Value = serde_json::from_str(&res.text().await.map_err(offline)?).unwrap_or(Value::Null);
    if ok { Ok(v) } else { Err(fail(v["error"].as_str().unwrap_or("unavailable"), v["message"].as_str().unwrap_or("Сервер не прийняв копію."))) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses() {
        for (a, want) in [("homedroid", "http://homedroid:8790/"), (" 100.101.1.2 ", "http://100.101.1.2:8790/"), ("100.101.1.2:9000", "http://100.101.1.2:9000/"), ("http://homedroid:80", "http://homedroid/"), ("https://x.tail1.ts.net/", "https://x.tail1.ts.net/")] {
            assert_eq!(normalize(a).unwrap().as_str(), want, "{a}");
        }
        for a in ["", "ftp://x", "http://u:p@x", "http://x/path", "http://x?a=1", "http://"] {
            assert!(normalize(a).is_err(), "{a}");
        }
    }
    #[test]
    fn only_encrypted_channels() {
        for ip in ["127.0.0.1", "::1", "100.64.0.1", "100.127.255.254", "fd7a:115c:a1e0::1", "::ffff:100.100.1.1"] {
            assert!(private_channel(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["192.168.0.31", "10.0.0.1", "100.63.0.1", "100.128.0.1", "8.8.8.8", "fd00::1", "fe80::1", "::ffff:192.168.0.31"] {
            assert!(!private_channel(ip.parse().unwrap()), "{ip}");
        }
    }
    /// Потрібен інтернет, тому лише за проханням: cargo test -- --ignored
    #[tokio::test]
    #[ignore]
    async fn https_reaches_the_open_internet() {
        let e = Online::default().send("https://raw.githubusercontent.com", "GET", "/v1/version", None, "").await.unwrap_err();
        assert!(e.message.contains("не сервер Едір"), "{}", e.message);
    }
    #[tokio::test]
    async fn plain_http_to_home_network_is_refused_before_sending() {
        let o = Online::default();
        for a in ["192.168.0.31:8800", "http://10.0.0.5", "http://8.8.8.8:80"] {
            let e = o.send(a, "POST", "/v1/auth/login", Some(&json!({})), "").await.unwrap_err();
            assert_eq!(e.code, "invalid", "{a}");
            assert!(e.message.contains("Tailscale"));
        }
        let e = o.send("127.0.0.1:1", "GET", "/v1/version", None, "").await.unwrap_err();
        assert_eq!(e.code, "unavailable");
        for p in ["/evil", "//evil.example/v1/x", "https://evil.example/v1/"] {
            assert_eq!(o.send("127.0.0.1:1", "GET", p, None, "").await.unwrap_err().code, "invalid", "{p}");
        }
    }
}
