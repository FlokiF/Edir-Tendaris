// Оновлення з 1.0.0: дані створює справжня стара програма, відкриває справжня нова.
//   EDIR_OLD_APP=…/edir-tendaris-1.0.0 EDIR_APP=…/edir-tendaris node tests/upgrade.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, sqlite, enter } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP;
const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
if (!oldApp) throw new Error('Вкажіть EDIR_OLD_APP — програму 1.0.0');
const data = dir('data'), sync = dir('sync'), vault = dir('vault');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28MYAAAAASUVORK5CYII=';

await run(async (session) => {
  let a = await session(data, oldApp);
  await a.find('//h1');
  await sleep(500);
  let t = 1000;
  const item = (kind, id, fields) => { const u = ++t; return { id, kind, u, data: JSON.stringify({ ...fields, id, kind, u, c: u, vv: { old: 1 } }) }; };
  await a.invoke('db_save', { items: [
    item('state', 's1', { name: 'Стара держава', fDate: '10 рік' }),
    item('place', 'p1', { name: 'Старе місто', type: 'Місто', stateIds: ['s1'] }),
    item('event', 'e1', { stateId: 's1', title: 'Стара подія', dateStart: '120 рік', placeIds: ['p1'] }),
    item('character', 'c1', { name: 'Іван', gender: 'Чоловік', portraitId: 'att1' }),
    item('character', 'c2', { name: 'Невідома стать', gender: '' }),
    item('character', 'c3', { name: 'Дитя', gender: '' }),
    item('kin', 'k1', { type: 'parent', a: 'c1', b: 'c3', role: 'Мати', nature: 'Усиновлення', legit: '', start: '', end: '', ended: '', notes: '' }),
    item('kin', 'k2', { type: 'parent', a: 'c2', b: 'c3', role: 'Батько', nature: '', legit: '', start: '', end: '', ended: '', notes: '' }),
  ] });
  await a.invoke('attach_put', { id: 'att1', mime: 'image/png', name: 'p.png', data: PNG });
  await a.invoke('meta_set', { key: 'syncFolder', value: JSON.stringify(sync) });
  await a.invoke('meta_set', { key: 'vault', value: JSON.stringify(vault) });
  await a.js('localStorage.setItem("kc-pref:tree-light", "false")');
  await a.end();

  const db = path.join(data, 'edir.db');
  const before = sqlite(db, 'select id from entities').map((r) => r[0]);
  check(`1.0.0 записала дані (${before.length} записів)`, before.length >= 8 && !fs.existsSync(path.join(data, 'app.db')));

  a = await session(data, app);
  const password = 'дуже-таємний-пароль-42';
  await register(a, 'Тарас', password);
  await enter(a);
  await a.find('//h1[contains(.,"Огляд всесвіту")]', 15000);
  await a.watchErrors();
  await sleep(1200);
  await a.shot('upgrade-overview');
  check('перший акаунт одразу отримав старий всесвіт', true);
  await a.go('states');
  check('держава на місці', (await a.text()).includes('Стара держава'));
  await a.go('events');
  check('подія на місці', (await a.text()).includes('Стара подія'));
  await a.go('chars');
  await a.button('Іван');
  await a.find('//div[contains(@class,"portrait-row")]//img');
  check('персонаж і портрет на місці', true);
  await a.go('s-s1-geo');
  await a.shot('upgrade-geo');
  check('прив’язка місця до держави перенесена в географію', (await a.text()).includes('Старе місто'));
  await a.go('sync');
  check('папка синхронізації перейшла в акаунт', (await a.value('//input[@id="Папка синхронізації"]')) === sync);
  await a.go('obsidian');
  check('папка Obsidian перейшла в акаунт', (await a.value('//input[@id="Папка Obsidian Vault"]')) === vault);
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, (await a.errors()).join('; '));
  await sleep(600);
  await a.end();

  const after = new Map(sqlite(db, 'select id, data from entities').map(([id, d]) => [id, JSON.parse(d)]));
  check('жоден старий запис не зник', before.every((id) => after.has(id) && !after.get(id).purged && !after.get(id).del));
  check('роль, що суперечила статі, виправлена', after.get('k1').role === 'Батько', after.get('k1').role);
  check('природа зв’язку (усиновлення) збережена', after.get('k1').nature === 'Усиновлення');
  check('стать не вигадано, спірна роль лишилася для рішення користувача', after.get('c2').gender === '' && after.get('k2').role === 'Батько');
  const snaps = fs.readdirSync(path.join(data, 'backups'));
  check('знімок перед переходом на 1.1.0 є', snaps.some((f) => f.includes('before-migration-1-1-0')), snaps.join(', '));
  check('знімок перед виправленням ролей є', snaps.some((f) => f.includes('before-migration-110')), snaps.join(', '));
  const old = path.join(data, 'backups', snaps.find((f) => f.includes('before-migration-1-1-0')));
  check('у знімку лежать дані до змін', JSON.parse(sqlite(old, "select data from entities where id='k1'")[0][0]).role === 'Мати');
  const bytes = ['app.db', 'app.db-wal'].map((f) => path.join(data, f)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f));
  check('пароль не зберігається відкритим текстом', bytes.every((b) => !b.includes(Buffer.from(password))) && bytes.some((b) => b.includes('$argon2')));

  a = await session(data, app);
  await enter(a);
  await a.find('//h1[contains(.,"Огляд всесвіту")]', 15000);
  check('повторний запуск відкриває той самий всесвіт без входу', true);
  await a.go('chars');
  check('дані на місці після перезапуску', (await a.text()).includes('Іван'));
  await a.end();
});
