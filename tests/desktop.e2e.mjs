// Наскрізна перевірка справжньої програми (Linux-збірка) через tauri-driver.
// Запуск: EDIR_APP=…/edir-tendaris node tests/desktop.e2e.mjs  (потрібні Xvfb, WebKitWebDriver, tauri-driver)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edir-e2e-'));
const dirs = Object.fromEntries(['data', 'data2', 'vault', 'sync', 'shots'].map((n) => [n, path.join(root, n)]));
Object.values(dirs).forEach((d) => fs.mkdirSync(d));
if (process.env.EDIR_SHOTS) dirs.shots = process.env.EDIR_SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, failed = 0;
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); cond ? ok++ : failed++; };

const xvfb = spawn('Xvfb', [':99', '-screen', '0', '1440x900x24'], { stdio: 'ignore' });
await sleep(800);

async function session(data) {
  const driver = spawn(path.join(os.homedir(), '.cargo/bin/tauri-driver'), [], {
    env: { ...process.env, DISPLAY: ':99', EDIR_DATA_DIR: data, NO_AT_BRIDGE: '1' }, stdio: 'ignore', detached: true,
  });
  await sleep(700);
  const call = async (method, url, body) => {
    const r = await fetch(`http://127.0.0.1:4444${url}`, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } });
    const j = await r.json();
    if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
    return j.value;
  };
  const { sessionId } = await call('POST', '/session', { capabilities: { alwaysMatch: { 'tauri:options': { application: app } } } });
  const s = `/session/${sessionId}`;
  const js = (script, ...args) => call('POST', `${s}/execute/sync`, { script, args });
  const find = async (xpath, timeout = 8000) => {
    const end = Date.now() + timeout;
    for (;;) {
      try { return Object.values(await call('POST', `${s}/element`, { using: 'xpath', value: xpath }))[0]; }
      catch (e) { if (Date.now() > end) throw new Error(`не знайдено ${xpath}`); await sleep(150); }
    }
  };
  const api = {
    js, find,
    click: async (xpath) => { await call('POST', `${s}/element/${await find(xpath)}/click`, {}); await sleep(250); },
    button: (text) => api.click(`//button[normalize-space(.)="${text}"]`),
    type: async (xpath, text) => { const el = await find(xpath); await call('POST', `${s}/element/${el}/value`, { text }); await sleep(100); },
    field: (label, text) => api.type(`//div[contains(@class,"field")][label[normalize-space(.)="${label}"]]//*[self::input or self::textarea]`, text),
    go: async (route) => { await js('location.hash = arguments[0]; window.dispatchEvent(new Event("kc-route"));', route); await sleep(350); },
    text: () => js('return document.body.innerText'),
    shot: async (name) => fs.writeFileSync(path.join(dirs.shots, `${name}.png`), Buffer.from(await call('GET', `${s}/screenshot`), 'base64')),
    end: async () => { await call('DELETE', s).catch(() => {}); try { process.kill(-driver.pid); } catch {} await sleep(800); },
  };
  return api;
}
const nameInput = '//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Назва") or normalize-space(.)="Ім’я"]]//input';

let a;
try {
  a = await session(dirs.data);
  await a.find('//h1[contains(.,"Огляд всесвіту")]');
  check('програма запускається з порожньою базою', (await a.text()).includes('Архів порожній'));
  await js_errors_start(a);

  await a.button('Нова держава');
  await a.button('Відомості').catch(() => {});
  await a.type('//div[contains(@class,"field")][label[normalize-space(.)="Назва" or normalize-space(.)="Назва держави"]]//input', 'Перша держава');
  await a.go(`${(await a.js('return location.hash.slice(1)')).replace(/-[a-z]+$/, '')}-road`);
  await a.button('Додати подію');
  await a.type('//aside//div[contains(@class,"field")][label[normalize-space(.)="Назва події"]]//textarea', 'Перша подія');
  await a.type('//aside//div[contains(@class,"field")][label[normalize-space(.)="Дата початку"]]//*[self::input or self::textarea]', '100');

  await a.go('tree');
  await a.button('Створити персонажа');
  await a.type('//aside' + nameInput, 'Предок');
  const png = path.join(root, 'p.png');
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28MYAAAAASUVORK5CYII=', 'base64'));
  await a.type('//aside//input[@type="file"]', png);
  await a.find('//aside//img', 8000);
  check('портрет завантажується в картку', true);
  await a.shot('tree-native');

  await a.go('obsidian');
  await a.type('//input[@id="Папка Obsidian Vault"]', dirs.vault);
  await a.button('Записати весь проєкт у Vault');
  await sleep(800);
  const note = path.join(dirs.vault, 'Едір - Тендаріс', 'Держави', 'Перша держава.md');
  check('нотатки записані в папку Vault', fs.existsSync(note) && fs.readFileSync(note, 'utf8').includes('Перша подія'));

  await a.go('sync');
  await a.type('//input[@id="Папка синхронізації"]', dirs.sync);
  await a.button('Синхронізувати зараз');
  await sleep(1200);
  const devices = path.join(dirs.sync, 'EdirTendaris', 'devices');
  check('синхронізація записала файл пристрою', fs.existsSync(devices) && fs.readdirSync(devices).length === 1);
  check('портрет передано в папку обміну', fs.readdirSync(path.join(dirs.sync, 'EdirTendaris', 'attachments')).length === 1);

  const out = path.join(root, 'copy.json');
  await a.js('return window.__TAURI_INTERNALS__.invoke("save_as", { path: arguments[0], data: "{}", base64: false })', out);
  check('запис файлу копії працює', fs.existsSync(out));
  const escape = await a.js('return window.__TAURI_INTERNALS__.invoke("fs_write", { root: arguments[0], rel: "../x.md", data: "x" }).then(() => "written", () => "refused")', dirs.vault);
  check('запис за межі обраної папки заборонено', escape === 'refused' && !fs.existsSync(path.join(root, 'x.md')));
  check('помилок інтерфейсу немає', (await a.js('return window.__errors')).length === 0);
  await a.end(); // процес завершується без жодної кнопки «Зберегти»

  a = await session(dirs.data);
  await a.find('//h1');
  await a.go('states');
  check('держава пережила перезапуск', (await a.text()).includes('Перша держава'));
  await a.go('events');
  check('подія пережила перезапуск', (await a.text()).includes('Перша подія'));
  await a.go('chars');
  await a.button('Предок');
  await a.find('//div[contains(@class,"portrait-row")]//img');
  check('персонаж і портрет пережили перезапуск', true);
  await a.go('backups');
  await a.button('Створити знімок зараз');
  await sleep(600);
  check('знімок бази створюється', fs.readdirSync(path.join(dirs.data, 'backups')).some((f) => f.endsWith('manual.db')));

  await a.go('chars');
  await a.button('Предок');
  await a.button('Видалити');
  await a.click('//div[@role="alertdialog"]//button[contains(@class,"danger")]');
  await a.go('backups');
  await a.click('//div[contains(@class,"table")]/div[span[contains(.,"створений вами")]]//button');
  await a.click('//div[@role="alertdialog"]//button[contains(@class,"danger")]');
  await sleep(1000);
  await a.go('chars');
  check('відновлення зі знімка повертає видаленого персонажа', (await a.text()).includes('Предок'));
  await a.end();

  // «Другий комп’ютер»: порожня база та та сама папка обміну.
  a = await session(dirs.data2);
  await a.find('//h1');
  await a.go('sync');
  await a.type('//input[@id="Папка синхронізації"]', dirs.sync);
  await a.button('Синхронізувати зараз');
  await sleep(1500);
  await a.go('chars');
  await a.button('Предок');
  await a.find('//div[contains(@class,"portrait-row")]//img');
  check('другий пристрій отримав записи й портрет', true);

  // Закриття вікна одразу після набору тексту: правка має дописатися, а вікно закритися.
  await a.go('options');
  await a.field('Назва вашого всесвіту', 'Закрито одразу');
  await a.js('window.__TAURI_INTERNALS__.invoke("plugin:window|close", { label: "main" })').catch(() => {});
  await sleep(1500);
  const running = () => { try { return execFileSync('pgrep', ['-x', 'edir-tendaris']).toString().trim(); } catch { return ''; } };
  check('вікно закривається кнопкою закриття', running() === '');
  await a.end();
  a = await session(dirs.data2);
  await a.find('//h1');
  check('останні символи перед закриттям збережені', (await a.text()).includes('Закрито одразу'));
  await a.end();

  const db = execFileSync('python3', ['-c', 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute("pragma integrity_check").fetchone()[0], c.execute("select count(*) from entities").fetchone()[0])', path.join(dirs.data, fs.readdirSync(dirs.data).find((f) => f.endsWith('.db')))]).toString().trim();
  check(`база SQLite ціла (${db})`, db.startsWith('ok'));
} catch (e) {
  console.log('FAIL', e.message);
  failed++;
  try { await a.shot('failure'); console.log(await a.text()); } catch {}
  try { await a.end(); } catch {}
} finally {
  xvfb.kill();
  console.log(`${ok} PASS, ${failed} FAIL  (${root})`);
  process.exit(failed ? 1 : 0);
}

async function js_errors_start(s) {
  await s.js('window.__errors = []; addEventListener("error", (e) => window.__errors.push(String(e.message))); addEventListener("unhandledrejection", (e) => window.__errors.push(String(e.reason)));');
}
