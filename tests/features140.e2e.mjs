// Нове у 1.4.0 на справжній програмі: перехід із 1.3.0, спорідненість, обмін із другом на 1.3.0, вимкнені онлайн-функції.
//   EDIR_OLD_APP=…/1.3.0/edir-tendaris EDIR_APP=…/edir-tendaris node tests/features140.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite, windows } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP;
const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
if (!oldApp) throw new Error('Вкажіть EDIR_OLD_APP — програму 1.3.0');
const data = dir('data'), data2 = dir('friend'), sync = dir('sync');
const folder = (d = data) => path.join(d, 'universes', fs.readdirSync(path.join(d, 'universes'))[0]);
const rows = (d = data) => sqlite(path.join(folder(d), 'edir.db'), 'select data from entities').map(([x]) => JSON.parse(x));
const kin = (d = data) => rows(d).filter((e) => e.kind === 'kin' && e.type === 'sibling' && !e.del && !e.purged);
const syncNow = async (a) => { await a.go('sync'); await a.button('Синхронізувати зараз'); await sleep(1800); };
const sibling = async (a, button, name) => { await a.button(button); await a.type('//input[@id="kin-name"]', name); };
const pick = async (a, trigger, option) => { await a.click(trigger); await a.click(`//div[contains(@class,"select-pop")]//*[contains(@class,"opt")][normalize-space(.)="${option}"]`); await sleep(300); };

await run(async (start) => {
  // Дані створює справжня 1.3.0: брат і сестра без батьків, зв'язок без виду.
  let a = await start(data, oldApp);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Світ');
  await a.go('chars'); await a.button('Додати персонажа'); await a.field('Ім’я', 'Радомир');
  await sibling(a, 'Додати вручну', 'Злата'); await a.click('//div[contains(@class,"kin")]//button[normalize-space(.)="Додати"]');
  await a.go('gods'); await a.button('Додати божество'); await a.field('Ім’я', 'Арон');
  await a.go('sync'); await a.type('//input[@id="Папка синхронізації"]', sync); await a.button('Синхронізувати зараз'); await sleep(1500);
  await a.end();
  const before = rows();
  check('1.3.0 створила зв’язок без виду', kin().length === 1 && kin()[0].nature === '');

  a = await start(data2, oldApp);
  await register(a, 'Друг', 'friend-pass-1');
  await a.click('//summary[contains(.,"зі спільної папки")]');
  await a.type('//input[@aria-label="Спільна папка"]', sync); await a.button('Шукати'); await a.button('Підключити');
  await a.find('//button[contains(@class,"world")]', 15000);
  await syncNow(a);
  await a.end();

  a = await start(data, app);
  await enter(a, 'Світ');
  await a.watchErrors();
  await sleep(800);
  check('усі записи 1.3.0 на місці й без змін', before.every((e) => { const now = rows().find((x) => x.id === e.id); return now && JSON.stringify(now) === JSON.stringify(e); }));
  check('знімок перед переходом', fs.readdirSync(path.join(folder(), 'backups')).some((f) => f.includes('before-1-4-0')));
  check('версії баз не змінилися: 1.3.0 зможе їх відкрити', sqlite(path.join(folder(), 'edir.db'), 'pragma user_version')[0][0] === 1 && sqlite(path.join(data, 'app.db'), 'pragma user_version')[0][0] === 1);
  const zlata = rows().find((e) => e.name === 'Злата').id, rado = rows().find((e) => e.name === 'Радомир').id;

  await a.go('tree');
  check('брат і сестра без батьків з’єднані на дереві', await a.js('return document.querySelectorAll("[data-sib=open]").length') === 1);
  await a.go(`chars-${rado}`);
  await pick(a, `//div[@data-sibling="${zlata}"]//button[contains(@class,"select")]`, 'Рідні');
  await a.click(`//div[@data-sibling="${zlata}"]//input[@type="checkbox"]`); await sleep(700);
  check('вид і близнюцтво записано в той самий зв’язок', kin().length === 1 && kin()[0].id === before.find((e) => e.kind === 'kin').id && kin()[0].nature === 'Рідні' && kin()[0].twin === '1');
  await a.go('tree');
  check('на дереві — рідні та близнюки', await a.js('return [...document.querySelectorAll("[data-sib]")].map((e) => e.dataset.sib).sort().join()') === 'full,twin');
  await a.shot('tree140');

  // Суперечність з батьками: попередження, а не виправлення.
  for (const [who, dad] of [[rado, 'Мирон'], [zlata, 'Гнат']]) {
    await a.go(`chars-${who}`); await a.button('Додати з батьків'); await a.type('//input[@id="kin-name"]', dad);
    await pick(a, '//button[@id="kin-role"]', 'Батько'); await a.click('//div[contains(@class,"kin")]//button[normalize-space(.)="Додати"]'); await sleep(500);
  }
  check('суперечність показано', (await a.text()).includes('Суперечність: різні батьки'));
  await sleep(500);
  check('але нічого не змінено', kin()[0].nature === 'Рідні' && rows().filter((e) => e.kind === 'kin' && e.type === 'parent').length === 2);

  // Онлайн вимкнено.
  const page = async (r) => { await a.go(r); return a.text(); };
  const everywhere = (await page('account')) + (await page('options')) + (await page('universes')) + (await page('home'));
  check('жодних обіцянок того, чого немає', !/Каталог доповнень|Запросити|Увійти через сервер|Адміністратор/i.test(everywhere), everywhere);
  const refused = await a.js('return Promise.all(["online_login", "invite_create", "module_install"].map((c) => window.__TAURI_INTERNALS__.invoke(c, {}).then(() => c, () => ""))).then((x) => x.join(""))');
  check('таких команд немає й у ядрі', refused === '');
  if (!windows) {
    const pids = fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)).filter((x) => { try { return /edir-tendaris|WebKit(Network|Web)/.test(fs.readFileSync(`/proc/${x}/cmdline`, 'utf8').split('\0')[0]); } catch { return false; } });
    const inodes = new Set(pids.flatMap((x) => { try { return fs.readdirSync(`/proc/${x}/fd`).map((f) => { try { return /socket:\[(\d+)\]/.exec(fs.readlinkSync(`/proc/${x}/fd/${f}`))?.[1]; } catch { return undefined; } }); } catch { return []; } }).filter(Boolean));
    const lines = ['tcp', 'tcp6', 'udp', 'udp6'].filter((f) => fs.existsSync(`/proc/net/${f}`)).flatMap((f) => fs.readFileSync(`/proc/net/${f}`, 'utf8').trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/)));
    const mine = lines.filter((l) => inodes.has(l[9]));
    const net = mine.filter((l) => !/^(0+|0100007F|0+FFFF00000100007F|0+01000000):/.test(l[2])).map((l) => l[2]);
    check(`перевірка бачить сокети програми (процесів ${pids.length}, сокетів ${inodes.size})`, pids.length >= 2 && inodes.size > 0);
    check('програма не має жодного мережевого з’єднання', net.length === 0, net.join('; '));
  }
  check('вікно не може писати системних ключів', await a.js('return window.__TAURI_INTERNALS__.invoke("app_setting_set", { key: "device", value: "x" }).then(() => false, () => true)'));
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  await syncNow(a);
  await a.end();

  // Друг на 1.3.0 править своє й обмінюється.
  a = await start(data2, oldApp);
  await enter(a);
  await syncNow(a);
  await a.go(`chars-${rado}`); await a.field('Прізвища та інші імена', 'Мовчазний'); await sleep(700);
  await syncNow(a);
  check('друг на 1.3.0 обмінюється без помилок', !/не вдалася|новішу версію/.test(await a.text()));
  await a.end();
  check('друг бачить вид зв’язку', kin(data2)[0].nature === 'Рідні');

  a = await start(data, app);
  await enter(a, 'Світ');
  await syncNow(a);
  check('правка друга прийшла, близнюцтво не стерто', rows().find((e) => e.id === rado).nicknames === 'Мовчазний' && kin()[0].twin === '1');
  // Копія й відновлення.
  await a.go('backups'); await a.button('Створити знімок зараз'); await sleep(700);
  await a.go(`chars-${rado}`); await a.click(`//div[@data-sibling="${zlata}"]//button[contains(@class,"chip-x")]`); await sleep(600);
  check('зв’язок видалено', kin().length === 0);
  await a.go('backups');
  await a.click('(//div[contains(@class,"table")]/div[span[contains(.,"створений вами")]]//button)[1]');
  await a.click('//div[@role="alertdialog"]//button[contains(@class,"danger")]'); await sleep(1500);
  check('знімок повертає вид і близнюцтво', kin().length === 1 && kin()[0].nature === 'Рідні' && kin()[0].twin === '1');
  await a.end();

  // Повернення на 1.3.0 після 1.4.0.
  a = await start(data, oldApp);
  await enter(a, 'Світ');
  await a.go(`chars-${rado}`);
  check('1.3.0 відкриває всесвіт після 1.4.0', (await a.text()).includes('Злата'));
  await a.end();
});
