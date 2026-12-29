// Запуск на телефоні: HomeDroid дає PORT, решта має безпечні типові значення.
//   node server.mjs                 запустити сервер
//   node server.mjs reset-owner     одноразовий код, щоб власник задав новий пароль
//   node server.mjs backup          зробити копію зараз
//   node server.mjs restore <файл>  повернути базу з копії (сервер має бути зупинений)
import path from 'node:path';
import os from 'node:os';
import { Service, VERSION } from './service';
import { listen } from './http';

const dir = process.env.EDIR_DATA || (process.getuid?.() === 0 ? '/var/lib/edir-server' : path.join(os.homedir(), '.edir-server'));
const port = Number(process.env.PORT) || 8790;
// Навмисно не HOST із HomeDroid (0.0.0.0): Tailscale приводить з'єднання на 127.0.0.1, а домашня мережа сервера не бачить.
const host = process.env.EDIR_HOST || '127.0.0.1';
const say = (t: string) => console.log(`${new Date().toISOString()} ${t}`);

const [cmd, arg] = process.argv.slice(2);
const s = new Service(dir);
s.log = say;
if (cmd === 'reset-owner') {
  const id = s.ownerId();
  if (!id) say('Власника ще немає: запустіть сервер і візьміть код налаштування з журналу.');
  else { const r = s.issueReset(id); say(`Код для «${r.login}», діє добу: ${r.code}`); say('У програмі: Налаштування → Сервер → «Забули пароль?».'); }
  s.close();
} else if (cmd === 'backup') { say(`Копія: ${s.backup('manual').name}`); s.close(); }
else if (cmd === 'restore') { s.replaceWith(path.resolve(arg || '')); say('Базу повернуто з копії. Попередню збережено в backups.'); s.close(); }
else if (cmd) { say(`Невідома команда «${cmd}».`); process.exitCode = 1; s.close(); }
else {
  const server = await listen(s, port, host);
  say(`Сервер Едір - Тендаріс ${VERSION} працює: ${host}:${port}, дані в ${dir}`);
  const setup = s.setupCode();
  if (setup) say(`КОД НАЛАШТУВАННЯ: ${setup} — введіть його в програмі: Налаштування → Сервер. Після перезапуску код буде інший.`);
  const daily = () => { try { const b = s.daily(); if (b) say(`Щоденна копія: ${b.name}, ${Math.ceil(b.size / 1024)} КБ, перевірена`); } catch (e) { say(`Щоденна копія не вдалася: ${(e as Error).message}`); } };
  daily();
  const timer = setInterval(daily, 30 * 60_000);
  const stop = () => { clearInterval(timer); server.close(() => { s.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
