// Нове у 1.1.1 на справжній програмі: заставка, особисті налаштування, редактор із фото, столиця, засновники.
//   EDIR_APP=…/edir-tendaris node tests/features111.e2e.mjs   (Ctrl+V із буфера — лише у Windows)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { run, check, dir, sleep, register, createUniverse, sqlite } from './driver.mjs';

const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const dirs = { data: dir('data'), data2: dir('data2'), vault: dir('vault'), sync: dir('sync') };
const png = path.resolve('tests/fixtures/map.png');
const CTRL = '\uE009';
const field = (label) => `//div[contains(@class,"field")][label[normalize-space(.)="${label}"]]`;

async function choose(a, label, option) {
  await a.click(`//button[@role="combobox" and @aria-label="${label}"]`);
  await a.click(`//div[contains(@class,"select-pop")]//*[contains(@class,"opt")][normalize-space(.)="${option}"]`);
}
const theme = (a) => a.js('return document.documentElement.dataset.theme');
const images = (a, label) => a.js(`return [...document.querySelectorAll('.field')].filter((f) => f.querySelector(':scope > label')?.textContent === arguments[0]).map((f) => [...f.querySelectorAll('.rt-image img')].filter((i) => i.naturalWidth > 0).length)[0] || 0`, label);
const waitImages = async (a, label, n) => { for (let i = 0; i < 40; i++) { if (await images(a, label) === n) return true; await sleep(200); } return false; };
const entities = (data) => {
  const [u] = fs.readdirSync(path.join(data, 'universes'));
  const folder = path.join(data, 'universes', u);
  const db = path.join(folder, fs.readdirSync(folder).find((f) => f.endsWith('.db')));
  return { all: sqlite(db, 'select data from entities').map(([d]) => JSON.parse(d)), db };
};

await run(async (start) => {
  let a = await start(dirs.data, app, { keepIntro: '1' });
  check('під час запуску показується заставка з назвою', await a.has('//div[contains(@class,"intro")]//*[contains(@class,"intro-title")][contains(.,"Едір")]', 3000));
  await a.click('//div[contains(@class,"intro")]');
  await sleep(500);
  check('клацання пропускає заставку', !(await a.has('//div[contains(@class,"intro")]', 200)));
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Світ');
  await a.watchErrors();

  // Особисті параметри першого акаунта.
  await a.go('options');
  await choose(a, 'Тема', 'пергаментна');
  await choose(a, 'Анімація запуску', 'вимкнена');
  check('тема змінюється одразу', (await theme(a)) === 'parchment');
  await a.shot('settings-parchment');

  // Редактор із фото.
  await a.go('chars');
  await a.button('Додати персонажа');
  await a.field('Ім’я', 'Лада');
  const bio = `${field('Біографія')}//div[contains(@class,"rt-body")]`;
  await a.type(bio, '## Юність\uE007Народилась біля моря.\uE007');
  await a.type(`${field('Біографія')}//input[@type="file"]`, png);
  check('фото з комп’ютера стає в тексті', await waitImages(a, 'Біографія', 1));
  await a.type(bio, 'Після картинки.');
  // Ctrl+V: WebKitGTK у Linux не віддає сторінці зображення з буфера, тож перевіряється лише у Windows (WebView2).
  if (process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; [System.Windows.Forms.Clipboard]::SetImage([System.Drawing.Image]::FromFile('${png}'))`]);
    await a.type(bio, `\uE007${CTRL}v\uE000`);
    check('Ctrl+V вставляє зображення з буфера', await waitImages(a, 'Біографія', 2));
  }
  await a.click(`${field('Біографія')}//div[contains(@class,"rt-frame")]`);
  await a.click(`${field('Біографія')}//div[contains(@class,"ProseMirror-selectednode")]//button[@title="Менше зображення"]`);
  await a.click(`${field('Біографія')}//div[contains(@class,"ProseMirror-selectednode")]//button[@title="Праворуч"]`);
  await a.shot('editor-parchment');
  await sleep(900);
  const lada = () => entities(dirs.data).all.find((e) => e.name === 'Лада');
  const saved = lada().bio;
  check('у записі — текст і посилання на вкладення, без base64', /## Юність\nНародилась біля моря\./.test(saved) && /!\[[^\]]+\|90\|right\]\(att:\w+\)/.test(saved) && saved.length < 1000, saved);
  const [{ 0: count }] = sqlite(entities(dirs.data).db, 'select count(*) from attachments');
  check('файли зображень у таблиці вкладень всесвіту', count >= 1, String(count));
  const imageCount = await images(a, 'Біографія');

  // Засновники та столиця.
  await a.go('chars');
  await a.button('Додати персонажа');
  await a.field('Ім’я', 'Ждан');
  await a.go('states');
  await a.button('Створити державу');
  await a.field('Назва держави', 'Примор’я').catch(async () => { await a.button('Відомості'); await a.field('Назва держави', 'Примор’я'); });
  await a.click('//button[@aria-label="Засновники серед персонажів: обрати"]');
  await a.type('//input[@aria-label="Пошук за іменем"]', 'ла');
  check('пошук за частиною імені', await a.has('//div[contains(@class,"pick-list")]//span[contains(@class,"pick-name")][.="Лада"]') && !(await a.has('//div[contains(@class,"pick-list")]//span[.="Ждан"]', 200)));
  await a.click('//div[contains(@class,"pick-list")]//label[.//span[.="Лада"]]//input');
  await a.type('//input[@aria-label="Пошук за іменем"]', `${CTRL}a\uE000\uE003`);
  await a.find('//div[contains(@class,"pick-list")]//span[.="Ждан"]');
  await a.click('//div[contains(@class,"pick-list")]//label[.//span[.="Ждан"]]//input');
  await a.shot('founders');
  await a.button('Готово');
  await a.button('Обрати місто…');
  await a.type('//input[@aria-label="Назва нового запису"]', 'Гавань');
  await a.button('Створити й додати');
  await sleep(500);
  await a.button('Готово').catch(() => {});
  await sleep(900);
  const after = entities(dirs.data).all;
  const state = after.find((e) => e.kind === 'state'), city = after.find((e) => e.name === 'Гавань');
  check('обидва засновники записані', state.fFounderIds.length === 2, JSON.stringify(state.fFounderIds));
  check('столиця — місто з географії', !!city && state.capitalId === city.id && city.kind === 'place' && city.type === 'Місто');
  await a.shot('capital');

  // Obsidian з картинками.
  await a.go('obsidian');
  await a.type('//input[@id="Папка Obsidian Vault"]', dirs.vault);
  await a.button('Записати весь проєкт у Vault');
  await sleep(1500);
  const root = path.join(dirs.vault, 'Едір - Тендаріс');
  const note = fs.readFileSync(path.join(root, 'Персонажі', 'Лада.md'), 'utf8');
  const embeds = [...note.matchAll(/!\[\[([^\]|]+)(?:\|\d+)?\]\]/g)].map((m) => m[1]);
  check('нотатка містить вставки ![[…]]', embeds.length === imageCount, note);
  check('файли зображень лежать у Vault', embeds.every((f) => fs.existsSync(path.join(root, 'Зображення', f)) && fs.readFileSync(path.join(root, 'Зображення', f)).subarray(1, 4).toString() === 'PNG'), JSON.stringify(embeds));

  // Синхронізація переносить зображення.
  await a.go('sync');
  await a.type('//input[@id="Папка синхронізації"]', dirs.sync);
  await a.button('Синхронізувати зараз');
  await sleep(1500);
  const [uid] = fs.readdirSync(path.join(dirs.sync, 'EdirTendaris', 'universes'));
  check('зображення передано в папку обміну', fs.readdirSync(path.join(dirs.sync, 'EdirTendaris', 'universes', uid, 'attachments')).length >= 1);

  // Другий акаунт: власні налаштування.
  await a.go('account');
  await a.button('Вийти / змінити акаунт');
  await register(a, 'Бор', 'pass-67890');
  await a.find('//input[@aria-label="Назва нового всесвіту"]');
  check('зміна акаунта не повторює заставку', !(await a.has('//div[contains(@class,"intro")]', 200)));
  check('новий акаунт має типову тему', (await theme(a)) === 'dark');
  await a.go('account');
  await a.button('Вийти / змінити акаунт');
  await a.click('//button[contains(@class,"pick")][normalize-space(.)="Ада"]');
  await a.type('//input[@id="auth-password"]', 'pass-12345');
  await a.click('//button[@type="submit"]');
  await a.find('//button[contains(@class,"world")]', 15000);
  check('повернення до першого акаунта повертає його тему', (await theme(a)) === 'parchment');
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  // Вікну потрібна мить, щоб записати свою пам’ять на диск (при звичайному закритті це відбувається саме).
  await sleep(2500);
  await a.end();

  // Перезапуск: налаштування та вміст на місці, вимкнена заставка не показується.
  a = await start(dirs.data, app, { keepIntro: '1' });
  await a.find('//button[contains(@class,"world")]', 15000);
  check('після перезапуску тема збережена', (await theme(a)) === 'parchment');
  check('вимкнена заставка не з’являється', !(await a.has('//div[contains(@class,"intro")]', 300)));
  await a.go('chars');
  await a.button('Лада');
  check('фото в біографії відкриваються після перезапуску', await waitImages(a, 'Біографія', imageCount));
  check('текст не переписано відкриттям', lada().bio === saved);
  // Знімок і відновлення разом із зображеннями.
  await a.go('backups');
  await a.button('Створити знімок зараз');
  await sleep(700);
  await a.go('chars');
  await a.button('Лада');
  await a.click(`${field('Біографія')}//div[contains(@class,"rt-frame")]`);
  await a.click(`${field('Біографія')}//div[contains(@class,"ProseMirror-selectednode")]//button[@title="Видалити зображення"]`);
  await sleep(900);
  check('зображення видаляється з тексту', lada().bio !== saved);
  await a.go('backups');
  await a.click('(//div[contains(@class,"table")]/div[span[contains(.,"створений вами")]]//button)[1]');
  await a.click('//div[@role="alertdialog"]//button[contains(@class,"danger")]');
  await sleep(1500);
  await a.go('chars');
  await a.button('Лада');
  check('відновлення повертає текст із зображеннями', await waitImages(a, 'Біографія', imageCount));
  await a.end();

  // Інший пристрій.
  a = await start(dirs.data2, app);
  await register(a, 'Друг', 'friend-pass-1');
  await a.click('//summary[contains(.,"зі спільної папки")]');
  await a.type('//input[@aria-label="Спільна папка"]', dirs.sync);
  await a.button('Шукати');
  await a.button('Підключити');
  await a.find('//button[contains(@class,"world")]', 15000);
  await a.go('sync');
  await a.button('Синхронізувати зараз');
  await sleep(2500);
  await a.go('chars');
  await a.button('Лада');
  check('другий пристрій бачить зображення в тексті', await waitImages(a, 'Біографія', imageCount));
  await a.end();
});
