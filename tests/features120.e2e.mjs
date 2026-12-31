// Нове у 1.2.0 на справжній програмі: головне меню, автовідкриття, налаштування й стан блоків по акаунтах, звуки.
//   EDIR_APP=…/edir-tendaris node tests/features120.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';

const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const data = dir('data');
const menu = '//main[contains(@class,"menu-body")]';
const fold = (id) => `//*[@data-fold="${id}"]`;
const isOpen = (a, id) => a.js('return document.querySelector(`[data-fold="${arguments[0]}"]`)?.open', id);
const toggle = async (a, id) => { await a.click(`${fold(id)}/summary`); await sleep(400); };
const choose = async (a, label, option) => {
  await a.click(`//button[@role="combobox" and @aria-label="${label}"]`);
  await a.click(`//div[contains(@class,"select-pop")]//*[contains(@class,"opt")][normalize-space(.)="${option}"]`);
};
const sounds = async (a) => { await sleep(400); return a.js('return (window.__s || []).splice(0)'); };
const listen = (a) => a.js('window.__s = []; document.addEventListener("edir-sound", (e) => window.__s.push(e.detail));');
const root = (a, k) => a.js('return document.documentElement.dataset[arguments[0]] || ""', k);
const switchOf = (label) => `//input[@role="switch" and @aria-label="${label}"]`;
const pref = (nick, key) => sqlite(path.join(data, 'app.db'), `select s.value from settings s join accounts a on a.id = s.scope where a.nickname = '${nick}' and s.key = '${key}'`)[0]?.[0];

await run(async (start) => {
  let a = await start(data, app);
  await register(a, 'Ада', 'pass-12345');
  check('після реєстрації відкривається головне меню', await a.has(menu, 8000));
  await a.shot('menu-empty');
  await createUniverse(a, 'Перший');
  await a.watchErrors();
  await listen(a);

  // Робочий простір → меню → інший всесвіт.
  await a.go('options-world');
  await a.field('Короткий опис (видно в головному меню)', 'Опис для меню');
  await sleep(1200);
  check('у вікні є звук: подія звуку приходить', (await a.go('states'), await a.click('//button[contains(@class,"nav")][contains(.,"Персонажі")]'), await sounds(a)).includes('tab'));
  await a.button('Головне меню');
  check('повернення до меню без виходу з акаунта', await a.has(menu, 8000) && (await a.text()).includes('Ада'));
  check('картка показує опис і час відкриття', (await a.text()).includes('Опис для меню') && (await a.text()).includes('Востаннє відкрито'));
  await a.type('//input[@aria-label="Назва нового всесвіту"]', 'Другий');
  await a.button('Створити всесвіт');
  await a.find('//button[contains(@class,"world")]', 15000);
  await a.button('Головне меню');
  await a.find(menu, 8000);
  await a.shot('menu');
  // Перейменування й архів просто з меню.
  await a.click('//div[@data-universe="Другий"]//button[normalize-space(.)="Перейменувати"]');
  await a.type('//input[@aria-label="Нова назва всесвіту"]', ' том');
  await a.button('Зберегти назву');
  check('перейменування з меню', await a.has('//div[@data-universe="Другий том"]', 4000));
  await a.click('//div[@data-universe="Другий том"]//button[normalize-space(.)="В архів"]');
  await a.find('//button[normalize-space(.)="Повернути з архіву"]');
  check('архівування з меню', !(await a.has('//div[@data-universe="Другий том"]', 300)));
  await a.button('Повернути з архіву');
  check('повернення з архіву', await a.has('//div[@data-universe="Другий том"]', 4000));
  // Налаштування з меню, без відкритого всесвіту.
  await a.button('Налаштування');
  const cats = () => a.js('return [...document.querySelectorAll(".settings-nav [data-cat]")].map((x) => x.dataset.cat)');
  check('у меню є 14 категорій без «Цей всесвіт», відкрита одна', (await cats()).length === 14 && !(await cats()).includes('world') && (await a.js('return document.querySelectorAll(".settings-panel").length')) === 1);
  await a.go('home');
  await enter(a, 'Перший');
  await a.go('options');
  check('у всесвіті 15 категорій', (await cats()).length === 15 && (await cats()).includes('world'));
  await a.shot('settings');

  // Особисті параметри Ади.
  const open = async (id) => { await a.click(`//nav[contains(@class,"settings-nav")]//button[@data-cat="${id}"]`); await sleep(250); };
  await open('sounds');
  check('у «Звуках» лише звуки', (await a.js('return document.querySelector(".settings-panel").id')) === 'set-sounds' && !(await a.has('//button[@aria-label="Швидкість"]', 200)) && !(await a.has(switchOf('Фонова атмосфера'), 200)));
  await a.click(switchOf('Звуки кнопок'));
  await open('look');
  await choose(a, 'Швидкість', 'повільна');
  await choose(a, 'Усі анімації', 'вимкнено');
  check('анімації вимикаються одразу', (await root(a, 'motion')) === 'off');
  await open('nav');
  await choose(a, 'Після запуску та входу', 'відкривати останній всесвіт');
  await open('ambient');
  await a.click(switchOf('Фонова атмосфера'));
  await sleep(500);
  check('атмосфера звучить', (await root(a, 'ambient')) === 'on');
  await a.go('states');
  await a.go('chars');
  check('і не зникає після зміни вкладок', (await root(a, 'ambient')) === 'on');

  // Стан блоків у редакторі держави.
  await a.go('states');
  await listen(a);
  await a.button('Створити державу');
  check('нова держава має свій звук', (await sounds(a)).includes('createState'));
  const state = await a.js('return location.hash.slice(1)');
  await toggle(a, 'kingdom.editor.founding');
  await toggle(a, 'kingdom.editor.history');
  await a.go('places');
  await a.go(state);
  await sleep(500);
  const blocks = async () => [await isOpen(a, 'kingdom.editor.general'), await isOpen(a, 'kingdom.editor.founding'), await isOpen(a, 'kingdom.editor.history')].join();
  check('блоки держави пам’ятають стан після іншої вкладки', (await blocks()) === 'true,false,false', await blocks());
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  await sleep(2500);
  await a.end();

  // Перезапуск: автовідкриття, стан блоків, параметри.
  a = await start(data, app);
  check('«останній всесвіт» відкривається сам', await a.has('//button[contains(@class,"world")][contains(.,"Перший")]', 10000));
  await sleep(600);
  check('атмосфера продовжує після запуску', (await root(a, 'ambient')) === 'on');
  check('анімації лишилися вимкненими', (await root(a, 'motion')) === 'off');
  await a.go(state);
  await sleep(500);
  check('блоки держави пам’ятають стан після перезапуску', (await blocks()) === 'true,false,false', await blocks());
  await a.go('options');
  await sleep(300);
  check('налаштування відкриваються з першої категорії', (await a.js('return document.querySelector(".settings-panel").id')) === 'set-look');
  await a.button('Головне меню').catch(() => a.click('//button[contains(@class,"home-menu")]'));
  check('меню відкривається навіть з автовідкриттям', await a.has(menu, 8000));

  // Другий акаунт має все типове.
  await a.button('Вийти / змінити акаунт');
  await sleep(800);
  check('на екрані входу атмосфера мовчить', (await root(a, 'ambient')) !== 'on');
  await register(a, 'Бор', 'pass-67890');
  check('другий акаунт потрапляє в меню', await a.has(menu, 8000) && !(await a.text()).includes('Перший'));
  await createUniverse(a, 'Борів світ');
  await sleep(400);
  check('анімації й атмосфера в нього свої', (await root(a, 'motion')) === 'on' && (await root(a, 'ambient')) !== 'on', await root(a, 'motion'));
  await a.go('options');
  check('і починає з першої категорії', (await a.js('return document.querySelector(".settings-panel").id')) === 'set-look');
  await a.go('account');
  await a.button('Вийти / змінити акаунт');
  await a.click('//button[contains(@class,"pick")][normalize-space(.)="Ада"]');
  await a.type('//input[@id="auth-password"]', 'pass-12345');
  await a.click('//button[@type="submit"]');
  check('перший акаунт повертається у свій останній всесвіт', await a.has('//button[contains(@class,"world")][contains(.,"Перший")]', 15000));
  check('зі своїми параметрами', (await root(a, 'motion')) === 'off');
  await sleep(1500);
  await a.end();
  check('параметри лежать окремо в базі акаунтів', pref('Ада', 'pref:snd-buttons') === 'false' && pref('Ада', 'pref:start') === '"last"' && pref('Бор', 'pref:snd-buttons') === undefined, String(pref('Ада', 'pref:start')));
  check('пароль не зберігається відкрито', !fs.readFileSync(path.join(data, 'app.db')).includes(Buffer.from('pass-12345')));
});
