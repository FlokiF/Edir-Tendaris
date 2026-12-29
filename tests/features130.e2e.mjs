// Нове у 1.3.0 на справжній програмі: перехід із 1.2.0, нові розділи, зв'язки, навігація по акаунтах,
// індикатори, обмін із другом на старій версії.
//   EDIR_OLD_APP=…/edir-tendaris-1.2.0 EDIR_APP=…/edir-tendaris node tests/features130.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP;
const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
if (!oldApp) throw new Error('Вкажіть EDIR_OLD_APP — програму 1.2.0');
const data = dir('data'), data2 = dir('friend'), sync = dir('sync'), vault = dir('vault');
const folder = () => path.join(data, 'universes', fs.readdirSync(path.join(data, 'universes'))[0]);
const rows = (d = data) => { const f = path.join(d, 'universes', fs.readdirSync(path.join(d, 'universes'))[0]); return sqlite(path.join(f, fs.readdirSync(f).find((x) => x.endsWith('.db'))), 'select data from entities').map(([x]) => JSON.parse(x)); };
const lamp = (a, n) => a.js('const e = document.querySelector(`[data-indicator="${arguments[0]}"]`); return e ? `${[...e.classList].filter((c) => c !== "indicator")}|${e.dataset.hint}|${e.innerText.trim()}` : ""', n);
const order = (a, g) => a.js('return [...document.querySelectorAll(`[data-fold="nav.${arguments[0]}"] [data-nav]`)].map((e) => e.dataset.nav).join()', g);
const link = async (a, field, name) => {
  await a.click(`//button[@aria-label="${field}: обрати"]`);
  await a.type('//input[@aria-label="Пошук за назвою" or @aria-label="Пошук за іменем"][ancestor::div[contains(@class,"pick")]]', name);
  await a.click(`//div[contains(@class,"pick-list")]//label[.//span[normalize-space(.)="${name}"]]//input`);
  await a.click('//div[contains(@class,"dialog")]//button[normalize-space(.)="Готово"]').catch(() => {});
  await sleep(300);
};

await run(async (start) => {
  // Дані створює справжня 1.2.0.
  let a = await start(data, oldApp);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Світ');
  await a.go('chars'); await a.button('Додати персонажа'); await a.field('Ім’я', 'Тарас');
  await a.go('rels'); await a.button('Додати релігію'); await a.field('Назва', 'Віра світанку');
  await a.go('sync'); await a.type('//input[@id="Папка синхронізації"]', sync); await a.button('Синхронізувати зараз');
  await sleep(1500);
  await a.end();
  const before = rows();

  // Друг лишається на 1.2.0 і підключається до тієї самої папки.
  a = await start(data2, oldApp);
  await register(a, 'Друг', 'friend-pass-1');
  await a.click('//summary[contains(.,"зі спільної папки")]');
  await a.type('//input[@aria-label="Спільна папка"]', sync); await a.button('Шукати'); await a.button('Підключити');
  await a.find('//button[contains(@class,"world")]', 15000);
  await a.go('sync'); await a.button('Синхронізувати зараз'); await sleep(1500);
  await a.end();

  a = await start(data, app);
  await enter(a, 'Світ');
  await a.watchErrors();
  await sleep(800);
  check('дані 1.2.0 на місці', before.every((e) => rows().some((x) => x.id === e.id && !x.del)));
  check('знімок перед переходом зроблено', fs.readdirSync(path.join(folder(), 'backups')).some((f) => f.includes('before-1-3-0')));
  check('локальний індикатор зелений, слова лише в підказці', /^ok\|Усі зміни збережено.*\|$/.test(await lamp(a, 'local')), await lamp(a, 'local'));

  await a.go('gods'); await a.button('Додати божество'); await a.field('Ім’я', 'Арон');
  await link(a, 'Пов’язані релігії', 'Віра світанку');
  await a.go('artifacts'); await a.button('Додати артефакт'); await a.field('Назва', 'Клинок');
  await link(a, 'Творець', 'Арон');
  await a.button('Додати власника');
  await a.button('Обрати із записів…');
  await a.type('//div[contains(@class,"pick")]//input[@aria-label="Пошук за назвою"]', 'Тарас');
  await a.click('//div[contains(@class,"pick-list")]//label[.//span[.="Тарас"]]//input');
  await sleep(300);
  await a.type('//input[@aria-label="Від якої дати"]', '1100');
  await a.go('creatures'); await a.button('Додати сутність'); await a.field('Назва', 'Змій');
  await a.type('//div[contains(@class,"field")][label[normalize-space(.)="Тип"]]//input', 'Водяний');
  await a.click('//div[contains(@class,"select-pop")]//div[contains(@class,"add")]');
  for (const w of ['Гард', 'Гарда']) { await a.go('terms'); await a.button('Додати термін'); await a.field('Термін', w); }
  check('словник підказує схоже слово', await a.has('//div[contains(@class,"similar")]//button[.="Гард"]', 2000));
  await a.shot('terms130');
  await sleep(700);
  const all = rows();
  const find = (kind, name) => all.find((e) => e.kind === kind && e.name === name);
  check('нові записи в базі', ['god', 'artifact', 'creature'].every((k) => all.some((e) => e.kind === k)) && all.filter((e) => e.kind === 'term').length === 2);
  check('зв’язок бога з релігією один', all.filter((e) => e.kind === 'rel').length === 1);
  check('власник і творець — посилання', all.some((e) => e.kind === 'possession' && e.ownerId === find('character', 'Тарас').id && e.start === '1100') && find('artifact', 'Клинок').creatorIds[0] === find('god', 'Арон').id);
  await a.go(`rels-${find('religion', 'Віра світанку').id}`);
  check('зв’язок видно на сторінці релігії', await a.has('//section[contains(@class,"related")]//button[contains(.,"Арон")]', 3000));
  await a.go(`chars-${find('character', 'Тарас').id}`);
  check('персонаж бачить свій артефакт', await a.has('//section[contains(@class,"related")]//button[contains(.,"Клинок")]', 3000));

  await a.go('obsidian'); await a.type('//input[@id="Папка Obsidian Vault"]', vault); await a.button('Записати весь проєкт у Vault'); await sleep(1500);
  const note = fs.readFileSync(path.join(vault, 'Едір - Тендаріс', 'Артефакти', 'Клинок.md'), 'utf8');
  check('артефакт в Obsidian із творцем і власниками', note.includes('[[Арон]]') && note.includes('[[Тарас]]') && note.includes('1100'), note);
  await a.go('home');
  check('індикатор обміну чесний: є що надіслати', (await lamp(a, 'cloud')).startsWith('wait|'), await lamp(a, 'cloud'));
  await a.go('sync'); await a.button('Синхронізувати зараз'); await sleep(1800);
  check('після обміну зелений і каже, що саме зроблено', /^ok\|Файл обміну записано у вашу папку/.test(await lamp(a, 'cloud')), await lamp(a, 'cloud'));

  // Навігація.
  await a.go('options');
  await a.click('//*[@data-fold="settings.nav"]/summary'); await sleep(400);
  await a.click('//button[@aria-label="Нижче: Держави"]'); await a.click('//button[@aria-label="Групу нижче: Державотворення"]');
  check('порядок змінено', (await order(a, 'realm')).startsWith('politics,states,dyns'));
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  await a.shot('nav130');
  await sleep(1500);
  await a.end();

  // Друг на 1.2.0 править спільне й обмінюється: нові записи не зникають.
  a = await start(data2, oldApp);
  await enter(a);
  await a.go('sync'); await a.button('Синхронізувати зараз'); await sleep(1800);
  await a.go('chars'); await a.button('Тарас'); await a.field('Прізвища та інші імена', 'Мовчазний'); await sleep(700);
  await a.go('sync'); await a.button('Синхронізувати зараз'); await sleep(1800);
  check('друг на 1.2.0 працює далі без помилок обміну', !(await a.text()).includes('Синхронізація не вдалася') && !(await a.text()).includes('має новішу версію'));
  await a.end();

  a = await start(data, app);
  await enter(a, 'Світ');
  await a.go('sync'); await a.button('Синхронізувати зараз'); await sleep(1800);
  const after = rows();
  check('правка друга прийшла', after.find((e) => e.kind === 'character').nicknames === 'Мовчазний');
  check('нові записи пережили обмін зі старою версією', ['god', 'artifact', 'creature', 'term', 'rel', 'possession'].every((k) => after.filter((e) => e.kind === k && !e.del && !e.purged).length === all.filter((e) => e.kind === k).length));
  check('порядок вкладок пережив перезапуск', (await order(a, 'realm')).startsWith('politics,states,dyns'));

  // Знімок повертає нові види записів.
  await a.go('backups'); await a.button('Створити знімок зараз'); await sleep(700);
  await a.go('gods'); await a.button('Арон'); await a.button('Видалити');
  check('перед видаленням сказано про зв’язки', /Пов’язаних записів: 2/.test(await a.js('return document.querySelector(".dialog").innerText')));
  await a.click('//div[@role="alertdialog"]//button[contains(@class,"danger")]'); await sleep(500);
  check('артефакт не зник разом із творцем', rows().some((e) => e.kind === 'artifact' && !e.del));
  await a.go('backups');
  await a.click('(//div[contains(@class,"table")]/div[span[contains(.,"створений вами")]]//button)[1]');
  await a.click('//div[@role="alertdialog"]//button[contains(@class,"danger")]'); await sleep(1500);
  await a.go('gods');
  check('відновлення повертає божество', await a.has('//div[contains(@class,"list")]//button[contains(.,"Арон")]', 3000));

  // Інший акаунт: своя навігація.
  await a.go('account'); await a.button('Вийти / змінити акаунт');
  await register(a, 'Бор', 'pass-67890'); await createUniverse(a, 'Борів світ');
  check('в іншого акаунта порядок типовий', (await order(a, 'realm')).startsWith('states,politics,dyns'));
  check('власний тип сутності спільний, а записи — ні', !rows().some((e) => e.name === 'Борів світ') && sqlite(path.join(data, 'app.db'), "select value from settings where key='creatureTypes'")[0]?.[0].includes('Водяний'));
  await a.end();
});
