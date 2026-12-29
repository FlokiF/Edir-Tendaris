// Наскрізна перевірка справжньої програми (Linux-збірка) через tauri-driver.
// Запуск: EDIR_APP=…/edir-tendaris node tests/desktop.e2e.mjs  (потрібні Xvfb, WebKitWebDriver, tauri-driver)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { run, check, dir, root, sleep, register, createUniverse, enter, running, sqlite } from './driver.mjs';

const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const dirs = { data: dir('data'), data2: dir('data2'), vault: dir('vault'), sync: dir('sync') };
const PASSWORD = 'pass-12345';

const nameInput = '//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Назва") or normalize-space(.)="Ім’я"]]//input';

await run(async (start) => {
  const session = (data) => start(data, app);
  let a = await session(dirs.data);
  await a.find('//div[contains(@class,"gate")]');
  check('перший запуск пропонує створити акаунт', (await a.text()).includes('Створити акаунт'));
  await a.shot('auth');
  const recovery = await register(a, 'Власник', PASSWORD);
  check('видано код відновлення', /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(recovery), recovery);
  await a.find('//input[@aria-label="Назва нового всесвіту"]');
  await a.shot('universes-empty');
  await createUniverse(a, 'Перший світ');
  check('програма запускається з порожнім всесвітом', (await a.text()).includes('Архів порожній'));
  await a.watchErrors();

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
  await a.find('//button[normalize-space(.)="Зберегти кадр"]');
  await a.shot('portrait-editor');
  await a.button('Зберегти кадр');
  await a.find('//aside//div[contains(@class,"portrait-row")]//img', 8000);
  check('портрет редагується й потрапляє в картку', true);
  await a.shot('tree-native');

  await a.go('obsidian');
  await a.type('//input[@id="Папка Obsidian Vault"]', dirs.vault);
  await a.button('Записати весь проєкт у Vault');
  await sleep(800);
  const note = path.join(dirs.vault, 'Едір - Тендаріс', 'Держави', 'Перша держава.md');
  check('нотатки записані в папку Vault', fs.existsSync(note) && fs.readFileSync(note, 'utf8').includes('Перша подія'));

  await a.go('sync');
  await a.click('//summary[contains(.,"спільна папка")]').catch(() => {});
  await a.type('//input[@id="Папка синхронізації"]', dirs.sync);
  await a.button('Синхронізувати зараз');
  await sleep(1200);
  const [uid] = fs.readdirSync(path.join(dirs.sync, 'EdirTendaris', 'universes'));
  const shared = path.join(dirs.sync, 'EdirTendaris', 'universes', uid);
  const devices = path.join(shared, 'devices');
  check('синхронізація записала файл пристрою', fs.existsSync(devices) && fs.readdirSync(devices).length === 1);
  check('портрет передано в папку обміну', fs.readdirSync(path.join(shared, 'attachments')).length >= 1);

  const out = path.join(root, 'copy.json');
  await a.js('return window.__TAURI_INTERNALS__.invoke("save_as", { path: arguments[0], data: "{}", base64: false })', out);
  check('запис файлу копії працює', fs.existsSync(out));
  const escape = await a.js('return window.__TAURI_INTERNALS__.invoke("fs_write", { root: arguments[0], rel: "../x.md", data: "x" }).then(() => "written", () => "refused")', dirs.vault);
  check('запис за межі обраної папки заборонено', escape === 'refused' && !fs.existsSync(path.join(root, 'x.md')));
  // Атлас часу в обох напрямках.
  await a.go('history');
  await a.find('//*[contains(@class,"atlas-view") and contains(@class,"full")]');
  check('атлас відкривається на весь екран і малює подію', await a.has('//*[local-name()="g" and contains(@class,"node")]'));
  await a.shot('atlas-h');
  await a.button('Вертикально');
  check('вертикальний режим атласу', await a.has('//*[local-name()="svg" and @data-dir="v"]'));
  await a.shot('atlas-v');
  await a.button('Закрити');
  check('атлас закривається', !(await a.has('//*[contains(@class,"atlas-view")]', 300)));

  await a.go('updates');
  check('сторінка оновлень показує версію', (await a.text()).includes('1.4.0'));
  await a.shot('updates');
  check('без налаштованої адреси сторінка чесно повідомляє про це', (await a.text()).includes('сервер оновлень не налаштовано') && await a.has('//button[normalize-space(.)="Перевірити оновлення" and @disabled]'));

  // Другий всесвіт не бачить даних першого.
  await a.go('universes');
  await createUniverse(a, 'Другий світ');
  await a.go('states');
  check('новий всесвіт порожній', !(await a.text()).includes('Перша держава'));
  await a.go('universes');
  await a.click('//div[@data-universe="Перший світ"]//button[normalize-space(.)="Відкрити"]');
  await sleep(1200);
  await a.go('states');
  check('повернення в перший всесвіт показує його дані', (await a.text()).includes('Перша держава'));

  // Другий акаунт не бачить чужих всесвітів; неправильний пароль не пускає.
  await a.go('account');
  await a.button('Вийти / змінити акаунт');
  await register(a, 'Гість', 'guest-pass-1');
  await a.find('//input[@aria-label="Назва нового всесвіту"]');
  check('інший акаунт не бачить чужих всесвітів', !(await a.text()).includes('Перший світ'));
  await a.go('account');
  await a.button('Вийти / змінити акаунт');
  await a.find('//input[@id="auth-nick"]');
  await a.click('//button[contains(@class,"pick")][normalize-space(.)="Власник"]');
  await a.type('//input[@id="auth-password"]', 'не той пароль');
  await a.click('//button[@type="submit"]');
  await sleep(1500);
  check('неправильний пароль не пускає', await a.has('//p[@role="alert"]'));
  await a.js('const i = document.getElementById("auth-password"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, ""); i.dispatchEvent(new Event("input", { bubbles: true }));');
  await a.type('//input[@id="auth-password"]', PASSWORD);
  await a.click('//button[@type="submit"]');
  await enter(a);
  check('власник повертається у свій всесвіт', true);
  await a.go('states');
  check('його дані на місці', (await a.text()).includes('Перша держава'));
  await a.watchErrors();
  await a.go('tree');
  await a.go('history');
  await a.go('account');
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  await a.end(); // процес завершується без жодної кнопки «Зберегти»

  a = await session(dirs.data);
  await enter(a);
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
  check('знімок бази створюється', universeDirs(dirs.data).some((u) => fs.existsSync(path.join(u, 'backups')) && fs.readdirSync(path.join(u, 'backups')).some((f) => f.endsWith('manual.db'))));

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

  // «Другий комп’ютер»: порожня тека даних та та сама папка обміну.
  a = await session(dirs.data2);
  await register(a, 'Друг', 'friend-pass-1');
  await a.click('//summary[contains(.,"зі спільної папки")]');
  await a.type('//input[@aria-label="Спільна папка"]', dirs.sync);
  await a.button('Шукати');
  await a.button('Підключити');
  await enter(a);
  await a.go('sync');
  await a.button('Синхронізувати зараз');
  await sleep(2000);
  await a.go('chars');
  await a.button('Предок');
  await a.find('//div[contains(@class,"portrait-row")]//img');
  check('другий пристрій отримав записи й портрет', true);

  // Закриття вікна одразу після набору тексту: правка має дописатися, а вікно закритися.
  await a.go('options');
  await a.click('//*[@data-fold="settings.world"]/summary');
  await sleep(400);
  await a.field('Назва вашого всесвіту', 'Закрито одразу');
  await a.js('window.__TAURI_INTERNALS__.invoke("plugin:window|close", { label: "main" })').catch(() => {});
  await sleep(1500);
  check('вікно закривається кнопкою закриття', running() === '');
  await a.end();
  a = await session(dirs.data2);
  await enter(a);
  check('останні символи перед закриттям збережені', (await a.text()).includes('Закрито одразу'));
  await a.end();

  const dbs = universeDirs(dirs.data).map((u) => path.join(u, fs.readdirSync(u).find((f) => f.endsWith('.db'))));
  check(`бази SQLite цілі (${dbs.length})`, dbs.length === 2 && [path.join(dirs.data, 'app.db'), ...dbs].every((db) => sqlite(db, 'pragma integrity_check')[0][0] === 'ok'));
});

function universeDirs(data) {
  const base = path.join(data, 'universes');
  return fs.readdirSync(base).map((id) => path.join(base, id));
}
