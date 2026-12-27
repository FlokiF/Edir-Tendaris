// Оновлення однією кнопкою на справжній програмі: перевірка, завантаження, підпис, встановлення.
// Потрібна налагоджувальна збірка (лише вона дозволяє адресу http) і приватний ключ підпису:
//   EDIR_DEBUG_APP=…/target/debug/edir-tendaris TAURI_SIGNING_PRIVATE_KEY_PATH=… node tests/update.e2e.mjs
// У Linux пакетом є сама програма; у Windows той самий шлях запускає інсталятор.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { run, check, dir, root, sleep, register, createUniverse, running } from './driver.mjs';

const source = process.env.EDIR_DEBUG_APP || path.resolve('src-tauri/target/debug/edir-tendaris');
const key = process.env.TAURI_SIGNING_PRIVATE_KEY_PATH;
if (!key) throw new Error('Вкажіть TAURI_SIGNING_PRIVATE_KEY_PATH');
const data = dir('data');
const app = path.join(dir('app'), 'edir-tendaris');
execFileSync('strip', ['-o', app, source]);
fs.chmodSync(app, 0o755);
const MARK = 'EDIR-UPDATED-PAYLOAD';

function signed(name, contents, version) {
  const file = path.join(root, name);
  fs.writeFileSync(file, contents);
  execFileSync('npx', ['tauri', 'signer', 'sign', '-f', key, '-p', process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD || '', '--app-version', version, file], { stdio: 'ignore', env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY_PATH: '' } });
  return fs.readFileSync(`${file}.sig`, 'utf8').trim();
}
const payload = Buffer.concat([fs.readFileSync(app), Buffer.from(MARK)]);
const good = signed('payload', payload, '9.9.9');
const otherVersion = signed('old-payload', payload, '1.0.0');

let served = payload, signature = good;
const server = http.createServer((req, res) => {
  if (req.url === '/latest.json') {
    const { port } = server.address();
    res.end(JSON.stringify({ version: '9.9.9', notes: 'Пробне оновлення', pub_date: '2027-01-01T00:00:00Z', platforms: { 'linux-x86_64': { signature, url: `http://127.0.0.1:${port}/package` } } }));
  } else res.end(served);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

await run(async (start) => {
  const a = await start(data, app, { APPIMAGE: app, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' });
  await register(a, 'Власник', 'pass-12345');
  await createUniverse(a, 'Світ');
  await a.go('updates');
  await a.type('//input[@aria-label="Адреса latest.json"]', `http://127.0.0.1:${server.address().port}/latest.json`);
  await a.button('Зберегти адресу');
  await a.button('Перевірити оновлення');
  await a.find('//button[normalize-space(.)="Завантажити та встановити"]', 20000);
  const text = await a.text();
  check('перевірка знаходить нову версію та її опис', text.includes('9.9.9') && text.includes('Пробне оновлення'));
  await a.shot('update-found');

  const original = fs.readFileSync(app);
  const rejected = async (name) => {
    await a.button('Завантажити та встановити');
    await a.find('//p[@role="alert"]', 90000);
    check(name, fs.readFileSync(app).equals(original), await a.text());
  };
  served = Buffer.concat([payload, Buffer.from('tampered')]);
  await rejected('підмінений пакет відхиляється, програма не змінена');
  served = payload;
  signature = otherVersion;
  await a.button('Перевірити оновлення');
  await sleep(1500);
  await rejected('підпис від іншої версії відхиляється');

  signature = good;
  await a.button('Перевірити оновлення');
  await sleep(1500);
  await a.button('Завантажити та встановити').catch(() => {});
  for (let i = 0; i < 120 && !fs.readFileSync(app).equals(payload); i++) await sleep(1000);
  check('справжній пакет завантажено, перевірено й встановлено', fs.readFileSync(app).equals(payload));
  await sleep(4000);
  check('програма перезапустилася сама', running() !== '');
  const [universe] = fs.readdirSync(path.join(data, 'universes'));
  check('перед оновленням зроблено копію всесвіту', fs.readdirSync(path.join(data, 'universes', universe, 'backups')).some((f) => f.includes('before-update')));
  check('перед оновленням зроблено копію акаунтів', fs.readdirSync(path.join(data, 'app-backups')).length > 0);
  await a.end();
  try { execFileSync('pkill', ['-f', app]); } catch {}
  server.close();
});
