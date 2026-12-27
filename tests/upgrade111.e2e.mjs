// Оновлення з 1.1.0: дані створює справжня 1.1.0, відкриває справжня нова програма.
//   EDIR_OLD_APP=…/edir-tendaris-1.1.0 EDIR_APP=…/edir-tendaris node tests/upgrade111.e2e.mjs
// У Windows обидві змінні вказують на встановлену програму, а EDIR_INSTALLER — на новий інсталятор:
// він запускається поверх так само, як під час оновлення з програми.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP;
const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
if (!oldApp) throw new Error('Вкажіть EDIR_OLD_APP — програму 1.1.0');
const data = dir('data'), vault = dir('vault');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28MYAAAAASUVORK5CYII=';
// Старі описи з усім, що могло б зіпсуватися під час «покращення» тексту.
const BIO = 'Перший абзац.\n\n\nДругий: * зірочка, _підкреслення_ та [[Старе місто]].\n  відступ\n1) пункт\n![[карта.png]]\n> цитата\n';
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const password = 'дуже-таємний-пароль-42';

await run(async (start) => {
  let a = await start(data, oldApp);
  await register(a, 'Тарас', password);
  await createUniverse(a, 'Давній світ');
  const universeId = await a.js('return window.__TAURI_INTERNALS__.invoke("universe_list").then((l) => l[0].id)');
  let t = 1000;
  const item = (kind, id, fields) => { const u = ++t; return { id, kind, u, data: JSON.stringify({ ...fields, id, kind, u, c: u, vv: { old: 1 } }) }; };
  await a.invoke('db_save', { universe: universeId, items: [
    item('state', 's1', { name: 'Держава з містом', capital: 'Старе місто' }),
    item('state', 's2', { name: 'Держава з написом', capital: 'Невідома гавань' }),
    item('place', 'p1', { name: 'Старе місто', type: 'Місто' }),
    item('character', 'c1', { name: 'Іван', bio: BIO, portraitId: 'att1' }),
  ] });
  await a.invoke('attach_put', { universe: universeId, id: 'att1', mime: 'image/png', name: 'p.png', data: PNG });
  await a.invoke('settings_set', { key: 'pref:ui-scale', value: '1.1' });
  await a.invoke('settings_set', { key: 'pref:dir', value: '"h"' });
  await a.invoke('settings_set', { key: 'u:vault', value: JSON.stringify(vault) });
  await sleep(500);
  await a.end();

  const folder = path.join(data, 'universes', fs.readdirSync(path.join(data, 'universes'))[0]);
  const db = path.join(folder, fs.readdirSync(folder).find((f) => f.endsWith('.db')));
  const rows = () => new Map(sqlite(db, 'select id, data from entities').map(([id, d]) => [id, JSON.parse(d)]));
  const before = rows();
  check(`1.1.0 записала дані (${before.size} записів)`, before.size >= 4);
  const appBefore = sqlite(path.join(data, 'app.db'), 'select id, password from accounts');

  if (process.env.EDIR_INSTALLER) {
    execFileSync(process.env.EDIR_INSTALLER, ['/P', '/UPDATE'], { stdio: 'ignore' });
    check('новий інсталятор відпрацював поверх старої версії', true);
  }

  a = await start(data, app);
  await enter(a, 'Давній світ');
  await a.find('//h1[normalize-space(.)="Давній світ"]', 15000);
  check('вхід зберігся: повторна реєстрація не потрібна', true);
  await a.watchErrors();
  await sleep(1200);
  await a.go('chars');
  await a.button('Іван');
  await a.find('//div[contains(@class,"portrait-row")]//img');
  check('персонаж і портрет на місці', true);
  const shown = await a.js('return [...document.querySelectorAll(".field")].find((f) => f.querySelector(":scope > label")?.textContent === "Біографія").querySelector(".rt-body").innerText');
  check('старий опис читається в новому редакторі', ['Перший абзац.', 'зірочка', 'Старе місто', 'відступ', 'пункт', 'карта.png', 'цитата'].every((x) => shown.includes(x)), shown);
  await a.go('s-s1-info');
  check('столиця пов’язана з однойменним містом', await a.has('//div[contains(@class,"capital")]//button[contains(@class,"chip-name")][.="Старе місто"]', 5000));
  await a.go('s-s2-info');
  check('невпізнаний напис столиці збережено', await a.has('//div[contains(@class,"capital")]//*[contains(@class,"unconfirmed-name")][.="Невідома гавань"]', 5000));
  await a.go('updates');
  check('запущена саме нова версія', (await a.text()).includes(version));
  await a.go('account');
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  await sleep(800);
  await a.end();

  const after = rows();
  check('жоден запис не зник', [...before.keys()].every((id) => after.has(id) && !after.get(id).purged && !after.get(id).del));
  check('біографію не переписано', after.get('c1').bio === BIO);
  check('написи столиць не стерто', after.get('s1').capital === 'Старе місто' && after.get('s2').capital === 'Невідома гавань');
  check('зв’язок столиці записано лише там, де є місто', after.get('s1').capitalId === 'p1' && !after.get('s2').capitalId);
  const snaps = fs.readdirSync(path.join(folder, 'backups'));
  const snap = snaps.find((f) => f.includes('before-1-1-1'));
  check('знімок перед переходом на 1.1.1 є', !!snap, snaps.join(', '));
  check('у знімку лежать дані до змін', !!snap && !JSON.parse(sqlite(path.join(folder, 'backups', snap), "select data from entities where id='s1'")[0][0]).capitalId);
  check('акаунт і пароль не змінено', JSON.stringify(sqlite(path.join(data, 'app.db'), 'select id, password from accounts')) === JSON.stringify(appBefore));
  const settings = new Map(sqlite(path.join(data, 'app.db'), 'select key, value from settings'));
  check('налаштування акаунта на місці', settings.get('pref:ui-scale') === '1.1' && settings.get('pref:dir') === '"h"' && settings.get('u:vault') === JSON.stringify(vault));
  check('пароль не зберігається відкритим текстом', ['app.db', 'app.db-wal'].map((f) => path.join(data, f)).filter((f) => fs.existsSync(f)).every((f) => !fs.readFileSync(f).includes(Buffer.from(password))));
});
