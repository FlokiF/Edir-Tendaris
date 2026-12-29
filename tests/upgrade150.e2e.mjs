// Перехід із 1.4.0: база, портрети, папка обміну, порядок вкладок і вибір звуків лишаються, сервера ніхто не нав’язує.
//   EDIR_OLD_APP=…/1.4.0/edir-tendaris EDIR_APP=…/edir-tendaris node tests/upgrade150.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';
const oldApp = process.env.EDIR_OLD_APP, app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const data = dir('data'), sync = dir('sync');
await run(async (start) => {
  let a = await start(data, oldApp);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Старий світ');
  await a.go('chars'); await a.button('Додати персонажа');
  await a.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Ім’я")]]//input', 'Аделаїда');
  await a.go('sync'); await a.type('//input[@id="Папка синхронізації"]', sync); await a.button('Синхронізувати зараз'); await sleep(1500);
  await a.invoke('settings_set', { key: 'pref:snd-typing', value: 'false' });
  await a.end();
  const [w] = sqlite(path.join(data, 'app.db'), 'select dir from universes')[0], db = path.join(data, w, 'edir.db');
  const before = sqlite(db, 'select id, data from entities order by id');

  a = await start(data, app);
  await enter(a); await a.watchErrors();
  await sleep(2500);
  const after = sqlite(db, 'select id, data from entities order by id');
  check('записи після переходу ті самі до байта', JSON.stringify(before) === JSON.stringify(after), `${before.length} / ${after.length}`);
  const hint = () => a.js('return document.querySelector("[data-indicator=cloud]").dataset.hint');
  check('індикатор і далі показує папку', /папку|Очікують|Синхронізую/.test(await hint()), await hint());
  await a.go('sync');
  check('папка обміну на місці', (await a.value('//input[@id="Папка синхронізації"]')) === sync);
  await a.go('options'); await a.js('document.getElementById("set-sounds").open = true'); await sleep(400);
  check('вимкнений звук набору лишився вимкненим', (await a.js('return document.querySelector(`[aria-label="Звук написання"]`).checked')) === false);
  check('пера можна вибрати', await a.has('//*[@aria-label="Перо"]'));
  check('Discord вимкнено', (await a.invoke('presence_status')).state === 'off');
  check('входу на сервер немає', (await a.invoke('server_saved')) === false);
  check('помилок не було', !(await a.errors()).length, (await a.errors()).join('; '));
  await a.end();
  // Стара програма поруч: база тієї самої схеми відкривається й нею.
  a = await start(data, oldApp);
  await enter(a);
  await a.go('chars');
  check('1.4.0 після 1.5 бачить ті самі записи', (await a.text()).includes('Аделаїда'));
  await a.end();
  check('файл обміну записано', fs.existsSync(path.join(sync, 'EdirTendaris')));
});
