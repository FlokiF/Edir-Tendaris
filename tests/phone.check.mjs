// Сервер у Alpine під proot, як його запускає HomeDroid: завантаження з git, npm ci, npm start, аварійне
// вимкнення, перезапуск, копія, пошкоджена база. Запуск: node tests/phone.check.mjs <тека Alpine>
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootfs = path.resolve(process.argv[2]), PORT = 8790, base = `http://127.0.0.1:${PORT}`;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); if (!ok) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Ті самі прапорці й середовище, що в Alpine.command() HomeDroid 2.1.1.
const env = { HOME: '/root', USER: 'root', LANG: 'C.UTF-8', TERM: 'xterm-256color', TMPDIR: '/tmp', PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' };
const guest = (dir, argv, extra = {}) => ['-0', '--link2symlink', '--kill-on-exit', '-r', rootfs, '-w', dir, '-b', '/dev', '-b', '/proc', '-b', '/sys', '/usr/bin/env', '-i', ...Object.entries({ ...env, ...extra }).map(([k, v]) => `${k}=${v}`), ...argv];
const sh = (script, dir = '/root', extra = {}) => execFileSync('proot', guest(dir, ['/bin/sh', '-ec', script], extra), { stdio: ['ignore', 'pipe', 'inherit'] }).toString();

console.log(sh('uname -m; cat /etc/alpine-release'));
console.log(sh(`command -v git >/dev/null || apk add --no-cache git ca-certificates
git config --global core.createObject rename
git config --global --add safe.directory '*'
rm -rf /srv/edir /srv/.homedroid/edir.git; mkdir -p /srv/.homedroid
git clone --depth 1 --branch server --separate-git-dir=/srv/.homedroid/edir.git file:///srv/origin /srv/edir
cd /srv/edir
command -v npm >/dev/null || apk add --no-cache nodejs npm
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build --if-present
node --version`).split('\n').slice(-6).join('\n'));

let log = '', child;
const up = async () => {
  const t = Date.now();
  child = spawn('proot', guest('/srv/edir', ['/bin/sh', '-c', 'exec npm start'], { PORT, HOST: '0.0.0.0', NODE_ENV: 'production' }), { detached: true });
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 150; i++) { await sleep(200); if (await fetch(`${base}/v1/version`).then((r) => r.ok, () => false)) return Date.now() - t; }
  throw new Error(`не запустився:\n${log}`);
};
const down = async (signal) => { process.kill(-child.pid, signal); await sleep(1500); };
let access = '';
const call = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { ...(access ? { authorization: `Bearer ${access}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const device = { id: 'ci', name: 'Перевірка', platform: 'linux', appVersion: '0' }, PASS = 'довгий-пароль-1';
const login = async () => { access = ''; const t = Date.now(), r = await call('POST', '/v1/auth/login', { login: 'Ада', password: PASS, device }); access = r.body.tokens?.access; return [r.status, Date.now() - t]; };
const ent = (i, v = 1) => ({ entity: { id: `c${i}`, kind: 'character', name: `Особа ${i}`, bio: 'текст '.repeat(300), u: v, c: 1, vv: { ci: v } } });

try {
  check('сервер стартує командою npm start', true, `${await up()} мс`);
  const net = execFileSync('ss', ['-ltn']).toString();
  check('слухає лише 127.0.0.1, хоч HomeDroid і передає HOST=0.0.0.0', net.includes(`127.0.0.1:${PORT}`) && !net.includes(`0.0.0.0:${PORT}`));
  const code = log.match(/КОД НАЛАШТУВАННЯ: (\S+)/)?.[1];
  check('код налаштування видно в журналі', !!code);
  const s = await call('POST', '/v1/setup', { code, login: 'Ада', password: PASS, device });
  check('власника створено', s.status === 200);
  const [st, ms] = await login();
  check('вхід', st === 200, `${ms} мс`);
  await call('POST', '/v1/universes', { uid: 'wci1', name: 'Світ' });
  const t = Date.now();
  for (let i = 0; i < 10; i++) await call('POST', '/v1/universes/wci1/changes', { items: Array.from({ length: 200 }, (_, k) => ent(i * 200 + k)) });
  check('2000 записів прийнято', (await call('GET', '/v1/universes/wci1/head')).body.head === 2000, `${Date.now() - t} мс`);
  // Телефон вимкнувся посеред запису.
  const busy = Promise.all(Array.from({ length: 5 }, (_, i) => call('POST', '/v1/universes/wci1/changes', { items: Array.from({ length: 200 }, (_, k) => ent(i * 200 + k, 2)) }).catch(() => null)));
  await sleep(40);
  await down('SIGKILL'); await busy;
  await up(); await login();
  const h = (await call('GET', '/v1/universes/wci1/head')).body.head;
  check('після kill -9 база ціла, пакет записано повністю або зовсім ні', h >= 2000 && (h - 2000) % 200 === 0, `head ${h}`);
  const b = await call('POST', '/v1/admin/backups');
  check('копію зроблено й перевірено', b.status === 200 && b.body.size > 100_000, b.body.name);
  await down('SIGTERM');
  const data = path.join(rootfs, 'var/lib/edir-server'), db = fs.readdirSync(data).find((f) => f.endsWith('.db'));
  const bytes = fs.readFileSync(path.join(data, db)); bytes.fill(0x55, 0, 40_000); fs.writeFileSync(path.join(data, db), bytes);
  for (const x of ['-wal', '-shm']) fs.rmSync(path.join(data, db + x), { force: true });
  await up(); await login();
  check('пошкоджену базу замінено справною копією', (await call('GET', '/v1/universes/wci1/head')).body.head === h && !!(await call('GET', '/v1/admin/status')).body.recovered);
  await down('SIGTERM');
  // Повторне розгортання стирає теку коду, але не дані.
  sh('cd /srv/edir && git fetch --depth 1 file:///srv/origin server && git reset --hard FETCH_HEAD && git clean -fdx -e node_modules && npm ci');
  await up(); await login();
  check('після нового розгортання дані на місці', (await call('GET', '/v1/universes/wci1/head')).body.head === h);
  const rss = execFileSync('sh', ['-c', "ps -eo rss,args | grep 'server.mjs' | grep -v grep | sort -rn | head -1"]).toString().trim();
  console.log('пам’ять, КБ:', rss);
  await down('SIGTERM');
  check('CLI: reset-owner', /Код для «Ада»/.test(sh('node server.mjs reset-owner', '/srv/edir')));
} catch (e) { check('виконання', false, e.stack); console.log(log); try { process.kill(-child.pid, 'SIGKILL'); } catch {} }
process.exit(failed ? 1 : 0);
