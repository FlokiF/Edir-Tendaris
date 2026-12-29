// Discord Rich Presence через офіційний локальний RPC: іменований канал discord-ipc-N, рукостискання з Application ID,
// команда SET_ACTIVITY. Секретів протокол не потребує. Що саме показувати, вирішує вікно (src/lib/presence.ts):
// сюди приходить уже відфільтроване, тож приховане не доходить навіть до цього модуля.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::State;

/// Discord приймає до п'яти змін за 20 секунд.
const PAUSE: Duration = Duration::from_secs(4);
/// Як часто шукати Discord і нагадувати про себе (так помічаємо його перезапуск).
const RETRY: Duration = Duration::from_secs(15);

#[derive(Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Activity {
    details: Option<String>,
    state: Option<String>,
    /// Початок сеансу, секунди.
    start: Option<i64>,
    large_image: Option<String>,
    large_text: Option<String>,
    small_image: Option<String>,
    small_text: Option<String>,
}
#[derive(Clone, PartialEq, Default)]
struct Wanted {
    client: String,
    activity: Option<Activity>,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Status {
    /// off — нічого не надсилаємо; waiting — Discord не знайдено; shown — показано; error — Discord відмовив.
    state: &'static str,
    message: String,
}
struct Shared {
    wanted: Mutex<(u64, Wanted)>,
    wake: Condvar,
    status: Mutex<Status>,
}
pub struct Presence(Arc<Shared>);

trait Pipe: Read + Write + Send {}
impl<T: Read + Write + Send> Pipe for T {}

#[cfg(windows)]
fn open(n: u8) -> Option<Box<dyn Pipe>> {
    std::fs::OpenOptions::new().read(true).write(true).open(format!(r"\\.\pipe\discord-ipc-{n}")).ok().map(|f| Box::new(f) as Box<dyn Pipe>)
}
#[cfg(unix)]
fn open(n: u8) -> Option<Box<dyn Pipe>> {
    let dir = ["XDG_RUNTIME_DIR", "TMPDIR"].iter().find_map(std::env::var_os).unwrap_or_else(|| "/tmp".into());
    let s = std::os::unix::net::UnixStream::connect(std::path::Path::new(&dir).join(format!("discord-ipc-{n}"))).ok()?;
    s.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    Some(Box::new(s))
}

fn write(p: &mut dyn Pipe, op: u32, body: &Value) -> std::io::Result<()> {
    let text = body.to_string();
    // Одним записом: Discord читає канал повідомленнями.
    let mut b = Vec::with_capacity(8 + text.len());
    b.extend(op.to_le_bytes());
    b.extend((text.len() as u32).to_le_bytes());
    b.extend(text.as_bytes());
    p.write_all(&b)?;
    p.flush()
}
fn read(p: &mut dyn Pipe) -> std::io::Result<Value> {
    loop {
        let mut head = [0u8; 8];
        p.read_exact(&mut head)?;
        let (op, len) = (u32::from_le_bytes(head[..4].try_into().unwrap()), u32::from_le_bytes(head[4..].try_into().unwrap()));
        if len > 1 << 20 {
            return Err(std::io::ErrorKind::InvalidData.into());
        }
        let mut body = vec![0; len as usize];
        p.read_exact(&mut body)?;
        let v: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
        match op {
            1 => return Ok(v),
            3 => write(p, 4, &v)?,
            _ => return Err(std::io::Error::other(v["message"].as_str().unwrap_or("Discord закрив з’єднання").to_string())),
        }
    }
}
fn connect(client: &str) -> Result<Box<dyn Pipe>, Option<String>> {
    let mut why = None;
    for n in 0..10 {
        let Some(mut p) = open(n) else { continue };
        match write(p.as_mut(), 0, &json!({ "v": 1, "client_id": client })).and_then(|_| read(p.as_mut())) {
            Ok(v) if v["evt"] == "READY" => return Ok(p),
            Ok(v) => why = Some(v["data"]["message"].as_str().unwrap_or("Discord не прийняв програму").to_string()),
            Err(e) => why = Some(e.to_string()),
        }
    }
    Err(why)
}
/// Поля Discord: від 2 до 128 знаків.
fn text(s: &Option<String>) -> Option<String> {
    let t: String = s.as_deref()?.trim().chars().take(128).collect();
    (t.chars().count() >= 2).then_some(t)
}
fn payload(a: &Activity) -> Value {
    let mut out = json!({ "instance": false });
    if let Some(t) = text(&a.details) { out["details"] = t.into(); }
    if let Some(t) = text(&a.state) { out["state"] = t.into(); }
    if let Some(s) = a.start { out["timestamps"] = json!({ "start": s }); }
    let mut assets = serde_json::Map::new();
    for (k, v) in [("large_image", &a.large_image), ("large_text", &a.large_text), ("small_image", &a.small_image), ("small_text", &a.small_text)] {
        if let Some(t) = text(v) { assets.insert(k.into(), t.into()); }
    }
    if !assets.is_empty() { out["assets"] = assets.into(); }
    out
}
fn set(p: &mut dyn Pipe, a: Option<&Activity>, nonce: u64) -> std::io::Result<Option<String>> {
    write(p, 1, &json!({ "cmd": "SET_ACTIVITY", "nonce": nonce.to_string(), "args": { "pid": std::process::id(), "activity": a.map(payload) } }))?;
    loop {
        let v = read(p)?;
        if v["nonce"] == nonce.to_string().as_str() {
            return Ok((v["evt"] == "ERROR").then(|| v["data"]["message"].as_str().unwrap_or("Discord відмовив").to_string()));
        }
    }
}

fn run(s: Arc<Shared>, pause: Duration, retry: Duration) {
    let say = |state: &'static str, message: String| *s.status.lock().unwrap() = Status { state, message };
    let (mut seen, mut nonce) = (0u64, 0u64);
    let mut conn: Option<(String, Box<dyn Pipe>)> = None;
    let mut last: Option<Instant> = None;
    loop {
        let (generation, want) = s.wanted.lock().unwrap().clone();
        let fresh = generation != seen;
        seen = generation;
        let active = want.activity.is_some() && !want.client.is_empty();
        if conn.as_ref().is_some_and(|(c, _)| !active || *c != want.client) {
            // Вимкнено або інша програма: прибираємо показ і закриваємо канал.
            nonce += 1;
            let _ = set(conn.as_mut().unwrap().1.as_mut(), None, nonce);
            conn = None;
        }
        let wait = if !active {
            say("off", String::new());
            None
        } else {
            if conn.is_none() {
                match connect(&want.client) {
                    Ok(p) => conn = Some((want.client.clone(), p)),
                    Err(None) => say("waiting", "Discord не запущено. Щойно він відкриється, активність з’явиться сама.".into()),
                    Err(Some(e)) => say("error", format!("Discord відповів: {e}")),
                }
            }
            if let Some((_, p)) = conn.as_mut() {
                // Не частіше, ніж дозволяє Discord; проміжні зміни просто пропускаються.
                let early = last.map(|t| pause.saturating_sub(t.elapsed())).unwrap_or_default();
                if fresh && !early.is_zero() {
                    std::thread::sleep(early);
                    if s.wanted.lock().unwrap().0 != seen { continue; }
                }
                nonce += 1;
                match set(p.as_mut(), want.activity.as_ref(), nonce) {
                    Ok(None) => say("shown", String::new()),
                    Ok(Some(e)) => say("error", format!("Discord відповів: {e}")),
                    Err(_) => { conn = None; say("waiting", "Discord закрився. Чекаю, поки він відкриється знову.".into()); }
                }
                last = Some(Instant::now());
            }
            Some(retry)
        };
        let guard = s.wanted.lock().unwrap();
        if guard.0 != seen { continue; }
        match wait {
            Some(d) => drop(s.wake.wait_timeout_while(guard, d, |w| w.0 == seen).unwrap()),
            None => drop(s.wake.wait_while(guard, |w| w.0 == seen).unwrap()),
        }
    }
}
impl Presence {
    pub fn start() -> Presence {
        Presence::with(PAUSE, RETRY)
    }
    fn with(pause: Duration, retry: Duration) -> Presence {
        let s = Arc::new(Shared { wanted: Mutex::default(), wake: Condvar::new(), status: Mutex::new(Status { state: "off", message: String::new() }) });
        let t = s.clone();
        std::thread::spawn(move || run(t, pause, retry));
        Presence(s)
    }
    fn want(&self, w: Wanted) {
        let mut g = self.0.wanted.lock().unwrap();
        if g.1 != w {
            *g = (g.0 + 1, w);
            self.0.wake.notify_all();
        }
    }
}

#[tauri::command]
pub fn presence_set(p: State<Presence>, client: String, activity: Option<Activity>) -> Result<(), String> {
    if !client.is_empty() && !(client.len() >= 15 && client.len() <= 22 && client.chars().all(|c| c.is_ascii_digit())) {
        return Err("Application ID складається лише з цифр (17–20).".into());
    }
    p.want(Wanted { client, activity });
    Ok(())
}
#[tauri::command]
pub fn presence_status(p: State<Presence>) -> Status {
    p.0.status.lock().unwrap().clone()
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::sync::mpsc::{channel, Receiver};

    /// Підставний Discord: приймає рукостискання й записує все, що йому надіслали.
    fn discord(path: &std::path::Path) -> (Receiver<Value>, Arc<Mutex<Vec<UnixStream>>>) {
        let _ = std::fs::remove_file(path);
        let l = UnixListener::bind(path).unwrap();
        let (tx, rx) = channel();
        let live: Arc<Mutex<Vec<UnixStream>>> = Arc::default();
        let keep = live.clone();
        std::thread::spawn(move || for s in l.incoming() {
            let (mut s, tx) = (s.unwrap(), tx.clone());
            keep.lock().unwrap().push(s.try_clone().unwrap());
            std::thread::spawn(move || {
                let mut first = true;
                loop {
                    let mut h = [0u8; 8];
                    if s.read_exact(&mut h).is_err() { break; }
                    let mut b = vec![0; u32::from_le_bytes(h[4..].try_into().unwrap()) as usize];
                    s.read_exact(&mut b).unwrap();
                    let v: Value = serde_json::from_slice(&b).unwrap();
                    if tx.send(v.clone()).is_err() { break; }
                    let ok = if first { write(&mut s, 3, &json!({})).unwrap(); let mut pong = [0u8; 10]; s.read_exact(&mut pong).unwrap(); json!({ "evt": "READY" }) } else { json!({ "evt": null, "nonce": v["nonce"] }) };
                    first = false;
                    if write(&mut s, 1, &ok).is_err() { break; }
                }
            });
        });
        (rx, live)
    }
    #[test]
    fn shows_updates_hides_and_reconnects() {
        let dir = std::env::temp_dir().join(format!("edir-discord-{}", crate::db::now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        std::env::set_var("XDG_RUNTIME_DIR", &dir);
        let path = dir.join("discord-ipc-1");
        let p = Presence::with(Duration::from_millis(80), Duration::from_millis(150));
        let state = || p.0.status.lock().unwrap().state;
        let act = |d: &str| Wanted { client: "123456789012345678".into(), activity: Some(Activity { details: Some(d.into()), start: Some(5), ..Default::default() }) };
        let sec = Duration::from_secs(3);
        // Discord не запущено: без помилок, просто чекаємо.
        p.want(act("Редагування лору"));
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(state(), "waiting");
        let (rx, live) = discord(&path);
        assert_eq!(rx.recv_timeout(sec).unwrap(), json!({ "v": 1, "client_id": "123456789012345678" }));
        let v = rx.recv_timeout(sec).unwrap();
        assert_eq!(v["cmd"], "SET_ACTIVITY");
        assert_eq!(v["args"]["activity"], json!({ "instance": false, "details": "Редагування лору", "timestamps": { "start": 5 } }));
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(state(), "shown");
        // Швидкі зміни складаються в останню.
        for d in ["раз", "два", "три"] { p.want(act(d)); }
        assert_eq!(rx.recv_timeout(sec).unwrap()["args"]["activity"]["details"], "три");
        // Discord закрився й відкрився знову.
        std::fs::remove_file(&path).unwrap();
        for s in live.lock().unwrap().drain(..) { let _ = s.shutdown(std::net::Shutdown::Both); }
        while rx.try_recv().is_ok() {}
        std::thread::sleep(Duration::from_millis(250));
        assert_eq!(state(), "waiting");
        let (rx, _live) = discord(&path);
        rx.recv_timeout(sec).unwrap();
        assert_eq!(rx.recv_timeout(sec).unwrap()["args"]["activity"]["details"], "три");
        // Вимкнули: активність прибрано, далі — тиша.
        p.want(Wanted::default());
        loop { if rx.recv_timeout(sec).unwrap()["args"]["activity"].is_null() { break; } }
        std::thread::sleep(Duration::from_millis(400));
        assert!(rx.try_recv().is_err());
        assert_eq!(state(), "off");
        std::fs::remove_dir_all(dir).ok();
    }
    #[test]
    fn fields_fit_discord_limits() {
        let a = Activity { details: Some("я".repeat(300)), state: Some("x".into()), large_text: Some("  ".into()), ..Default::default() };
        let v = payload(&a);
        assert_eq!(v["details"].as_str().unwrap().chars().count(), 128);
        assert!(v.get("state").is_none() && v.get("assets").is_none());
    }
}

#[cfg(all(test, windows))]
mod windows_tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::windows::named_pipe::{NamedPipeServer, ServerOptions};

    async fn frame(p: &mut NamedPipeServer) -> Value {
        let mut h = [0u8; 8];
        p.read_exact(&mut h).await.unwrap();
        let mut b = vec![0; u32::from_le_bytes(h[4..].try_into().unwrap()) as usize];
        p.read_exact(&mut b).await.unwrap();
        serde_json::from_slice(&b).unwrap()
    }
    async fn say(p: &mut NamedPipeServer, v: Value) {
        let t = v.to_string();
        let mut b = 1u32.to_le_bytes().to_vec();
        b.extend((t.len() as u32).to_le_bytes());
        b.extend(t.as_bytes());
        p.write_all(&b).await.unwrap();
    }
    /// Справжній іменований канал Windows, той самий протокол: показати, перепід’єднатися, прибрати.
    #[test]
    fn named_pipe_round_trip() {
        let name = r"\\.\pipe\discord-ipc-7";
        let p = Presence::with(Duration::from_millis(50), Duration::from_millis(150));
        let want = |d: &str| Wanted { client: "123456789012345678".into(), activity: Some(Activity { details: Some(d.into()), ..Default::default() }) };
        p.want(want("Працює з персонажами"));
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(async {
            for round in 0..2 {
                let mut s = ServerOptions::new().first_pipe_instance(round == 0).create(name).unwrap();
                tokio::time::timeout(Duration::from_secs(5), s.connect()).await.expect("програма не під’єдналася").unwrap();
                assert_eq!(frame(&mut s).await["client_id"], "123456789012345678");
                say(&mut s, json!({ "evt": "READY" })).await;
                let v = frame(&mut s).await;
                assert_eq!(v["args"]["activity"]["details"], "Працює з персонажами");
                say(&mut s, json!({ "evt": null, "nonce": v["nonce"] })).await;
                if round == 1 {
                    p.want(Wanted::default());
                    loop {
                        let v = frame(&mut s).await;
                        say(&mut s, json!({ "evt": null, "nonce": v["nonce"] })).await;
                        if v["args"]["activity"].is_null() { break; }
                    }
                }
            }
        });
    }
}
