// Спільне для наскрізних перевірок: справжня програма, керована через WebDriver.
// Linux: tauri-driver, Xvfb і WebKitWebDriver. Windows: програма запускається з портом налагодження WebView2,
// а msedgedriver (змінна EDGE_DRIVER — шлях до нього) під’єднується до вже відкритого вікна.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edir-e2e-'));
export const dir = (name) => { const p = path.join(root, name); fs.mkdirSync(p, { recursive: true }); return p; };
const shots = process.env.EDIR_SHOTS || dir('shots');
const totals = { ok: 0, failed: 0 };
export const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : ` — ${extra}`}`); cond ? totals.ok++ : totals.failed++; };
export const windows = process.platform === 'win32';
export const running = () => {
  try {
    if (!windows) return execFileSync('pgrep', ['-f', '^[^ ]*edir-tendaris[^ /]*$']).toString().trim();
    const list = execFileSync('tasklist', ['/FI', 'IMAGENAME eq edir-tendaris.exe', '/NH']).toString();
    return list.includes('edir-tendaris.exe') ? list.trim() : '';
  } catch { return ''; }
};
export const killApp = () => { try { execFileSync(windows ? 'taskkill' : 'pkill', windows ? ['/F', '/T', '/IM', 'edir-tendaris.exe'] : ['-f', 'edir-tendaris$'], { stdio: 'ignore' }); } catch { /* вже не запущена */ } };

const xvfb = windows ? null : spawn('Xvfb', [':99', '-screen', '0', '1440x900x24'], { stdio: 'ignore' });
await sleep(800);
/** Керівник вікон потрібен лише для повного екрана; без нього решта перевірок працює так само. */
const manager = windows || !process.env.EDIR_WM ? null : spawn(process.env.EDIR_WM, [], { stdio: 'ignore', env: { ...process.env, DISPLAY: ':99' } });
if (manager) await sleep(700);

let port = 9300, wd = 4444;
/** Запускає програму й повертає драйвер, команди та спосіб усе закрити. */
async function launch(data, app, env) {
  const full = { ...process.env, DISPLAY: ':99', EDIR_DATA_DIR: data, XDG_DATA_HOME: dir('xdg'), NO_AT_BRIDGE: '1', ...env };
  if (!windows) {
    const at = wd; wd += 2;
    const driver = spawn(path.join(os.homedir(), '.cargo', 'bin', 'tauri-driver'), ['--port', String(at), '--native-port', String(at + 1)], { env: full, stdio: 'ignore', detached: true });
    await sleep(800);
    return { capabilities: { 'tauri:options': { application: app } }, wd: at, stop: () => process.kill(-driver.pid) };
  }
  killApp();
  await sleep(500);
  const debug = ++port;
  spawn(app, [], { env: { ...full, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${debug}` }, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    const pages = await fetch(`http://127.0.0.1:${debug}/json/list`).then((r) => r.json(), () => []);
    if (pages.some((x) => x.type === 'page' && /tauri\.localhost/.test(x.url))) break;
    if (i > 240) throw new Error('програма не відкрила вікно з портом налагодження');
    await sleep(250);
  }
  const driver = spawn(process.env.EDGE_DRIVER || 'msedgedriver.exe', ['--port=4444'], { stdio: 'ignore' });
  await sleep(1500);
  return {
    capabilities: { browserName: 'webview2', 'ms:edgeOptions': { debuggerAddress: `127.0.0.1:${debug}` } },
    stop: () => { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(driver.pid)], { stdio: 'ignore' }); } catch {} killApp(); },
  };
}

export async function session(data, app, env = {}) {
  const host = await launch(data, app, env);
  const call = async (method, url, body) => {
    const r = await fetch(`http://127.0.0.1:${host.wd || 4444}${url}`, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } });
    const j = await r.json();
    if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
    return j.value;
  };
  const { sessionId } = await call('POST', '/session', { capabilities: { alwaysMatch: host.capabilities } });
  const s = `/session/${sessionId}`;
  const js = (script, ...args) => call('POST', `${s}/execute/sync`, { script, args });
  const find = async (xpath, timeout = 10000) => {
    const end = Date.now() + timeout;
    for (;;) {
      try { return Object.values(await call('POST', `${s}/element`, { using: 'xpath', value: xpath }))[0]; }
      catch (e) { if (Date.now() > end) throw new Error(`не знайдено ${xpath}`); await sleep(150); }
    }
  };
  // Заставка запуску сама зникає за кілька секунд; keepIntro — щоб перевірити її окремо.
  if (!env.keepIntro) for (let i = 0; i < 60; i++) { await sleep(150); if (await js('return !!document.getElementById("root").firstChild && !document.querySelector(".intro")')) break; }
  const api = {
    js, find,
    invoke: (cmd, args) => js('return window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1])', cmd, args || {}),
    has: async (xpath, timeout = 1500) => find(xpath, timeout).then(() => true, () => false),
    // Елемент може бути під сповіщенням унизу вікна: людина прокрутила б сторінку, робимо так само.
    click: async (xpath) => {
      const press = async () => call('POST', `${s}/element/${await find(xpath)}/click`, {});
      await press().catch(async (e) => { if (!/intercepted/.test(e.message)) throw e; await js('document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.scrollIntoView({ block: "center" })', xpath); await sleep(400); await press(); });
      await sleep(250);
    },
    button: (text) => api.click(`//button[normalize-space(.)="${text}"]`),
    type: async (xpath, text) => { const el = await find(xpath); await call('POST', `${s}/element/${el}/value`, { text }); await sleep(100); },
    field: (label, text) => api.type(`//div[contains(@class,"field")][label[normalize-space(.)="${label}"]]//*[self::input or self::textarea or contains(@class,"rt-body")]`, text),
    value: (xpath) => find(xpath).then((el) => call('GET', `${s}/element/${el}/property/value`)),
    go: async (route) => { await js('location.hash = arguments[0]; window.dispatchEvent(new Event("kc-route"));', route); await sleep(400); },
    /** Справжня миша: натиснути на елементі, провести й відпустити в точці вікна (або на іншому елементі). hold — перевірити щось посеред руху. */
    drag: async (from, to, hold) => {
      const at = async (x) => (typeof x === 'string' ? js('const r = document.evaluate(arguments[0], document, null, 9, null).singleNodeValue.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2].map(Math.round)', x) : x);
      const [x, y] = await at(from), [u, v] = await at(to), move = (a, b, duration = 60) => ({ type: 'pointerMove', duration, x: Math.round(a), y: Math.round(b) });
      const act = (actions) => call('POST', `${s}/actions`, { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions }] });
      await act([move(x, y), { type: 'pointerDown', button: 0 }, move(x + 12, y + 9), move((x + u) / 2, (y + v) / 2), move(u, v), move(u + 1, v)]);
      if (hold) await hold();
      await act([{ type: 'pointerUp', button: 0 }]);
      await sleep(350);
    },
    key: async (value) => { await call('POST', `${s}/actions`, { actions: [{ type: 'key', id: 'keys', actions: [{ type: 'keyDown', value }, { type: 'keyUp', value }] }] }); await sleep(500); },
    text: () => js('return document.body.innerText'),
    watchErrors: () => js('window.__errors = []; addEventListener("error", (e) => window.__errors.push(String(e.message))); addEventListener("unhandledrejection", (e) => window.__errors.push(String(e.reason)));'),
    errors: () => js('return window.__errors || []'),
    shot: async (name) => fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(await call('GET', `${s}/screenshot`), 'base64')),
    end: async () => {
      await call('DELETE', s).catch(() => {});
      try { host.stop(); } catch {}
      await sleep(900);
    },
  };
  return api;
}

/** Реєстрація нового акаунта на першому екрані чи з вікна входу. */
export async function register(a, nickname, password) {
  await a.find('//div[contains(@class,"gate")]');
  if (await a.has('//div[contains(@class,"seg")]/button[normalize-space(.)="Створити акаунт" and @aria-pressed="false"]', 300)) await a.button('Створити акаунт');
  await a.type('//input[@id="auth-nick"]', nickname);
  await a.type('//input[@id="auth-password"]', password);
  await a.type('//input[@id="auth-repeat"]', password);
  await a.click('//button[@type="submit"]');
  await a.find('//p[@data-testid="recovery"]');
  const code = await a.js('return document.querySelector("[data-testid=recovery]").textContent');
  await a.button('Я зберіг код, продовжити');
  return code;
}

/** З головного меню — у всесвіт (потрібний або перший). Якщо вікно відкрило його саме, лише дочекатися. */
export async function enter(a, name) {
  await a.find('//div[contains(@class,"menu-body")] | //main[contains(@class,"menu-body")] | //button[contains(@class,"world")]', 15000);
  if (await a.has('//main[contains(@class,"menu-body")]', 200)) {
    // За масштабу, відмінного від 100%, WebDriver цілить повз кнопку, тому натискаємо її зі сторінки.
    await a.js('const card = [...document.querySelectorAll("[data-universe]")].find((x) => !arguments[0] || x.dataset.universe === arguments[0]); [...card.querySelectorAll("button")].find((b) => b.textContent === "Відкрити").click();', name || '');
  }
  await a.find('//button[contains(@class,"world")]', 15000);
}

export async function createUniverse(a, name) {
  await a.type('//input[@aria-label="Назва нового всесвіту"]', name);
  await a.button('Створити всесвіт');
  await a.find(`//h1[normalize-space(.)="${name}"]`, 15000);
}

export const sqlite = (db, query) => JSON.parse(execFileSync(windows ? 'python' : 'python3', ['-I', '-X', 'utf8', '-c',
  'import sqlite3,sys,json; c=sqlite3.connect("file:"+sys.argv[1]+"?mode=ro", uri=True); print(json.dumps(c.execute(sys.argv[2]).fetchall()))', db, query]).toString());

export async function run(main) {
  let current = null;
  const track = async (...args) => (current = await session(...args));
  try {
    await main(track);
  } catch (e) {
    console.log('FAIL', e.message);
    totals.failed++;
    try { await current.shot('failure'); console.log(await current.text()); } catch {}
    try { await current.end(); } catch {}
  } finally {
    manager?.kill(); xvfb?.kill();
    console.log(`${totals.ok} PASS, ${totals.failed} FAIL  (${root})`);
    process.exit(totals.failed ? 1 : 0);
  }
}
