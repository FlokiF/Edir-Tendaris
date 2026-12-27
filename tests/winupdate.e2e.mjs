// Справжнє оновлення у Windows: встановлена попередня версія бере реліз з GitHub, перевіряє підпис,
// запускає інсталятор і перезапускається. Запускається після публікації релізу.
//   EDIR_APP=…\edir-tendaris.exe EDIR_EXPECT=1.1.1 node tests/winupdate.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { run, check, dir, sleep, register, createUniverse, running, killApp, sqlite } from './driver.mjs';

const app = process.env.EDIR_APP;
const expected = process.env.EDIR_EXPECT;
if (!app || !expected) throw new Error('Вкажіть EDIR_APP та EDIR_EXPECT');
const data = dir('data');
const PASSWORD = 'pass-12345';
const installed = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\EdirTendaris').DisplayVersion`]).toString().trim();

await run(async (start) => {
  const old = installed();
  let a = await start(data, app);
  await register(a, 'Власник', PASSWORD);
  await createUniverse(a, 'Світ до оновлення');
  await a.button('Нова держава');
  await sleep(800);
  await a.go('updates');
  await a.button('Перевірити оновлення');
  await a.find('//button[normalize-space(.)="Завантажити та встановити"]', 60000);
  check(`версія ${old} бачить ${expected} на GitHub`, (await a.text()).includes(expected));
  await a.button('Завантажити та встановити').catch(() => {});
  for (let i = 0; i < 180 && installed() !== expected; i++) await sleep(1000);
  check('пакет завантажено, підпис прийнято, інсталятор відпрацював', installed() === expected, installed());
  for (let i = 0; i < 30 && !running(); i++) await sleep(1000);
  check('програма перезапустилася сама', running() !== '');
  await a.end();
  killApp();
  await sleep(2000);

  a = await start(data, app);
  await a.find('//button[contains(@class,"world")] | //main[contains(@class,"menu-body")] | //h1[normalize-space(.)="Світ до оновлення"]', 30000);
  await a.go('updates');
  check('запущена нова версія', (await a.text()).includes(expected));
  await a.go('states');
  check('дані на місці', (await a.text()).includes('подій'));
  await a.end();
  const [universe] = fs.readdirSync(path.join(data, 'universes'));
  check('перед оновленням зроблено копію всесвіту', fs.readdirSync(path.join(data, 'universes', universe, 'backups')).some((f) => f.includes('before-update')));
  check('акаунт той самий', sqlite(path.join(data, 'app.db'), 'select count(*) from accounts')[0][0] === 1);
});
