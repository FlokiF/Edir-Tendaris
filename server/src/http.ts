// Мережевий шар: розбирає запит, викликає Service і віддає JSON. Жодних рішень про права тут немає.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ApiError, type ApiErrorCode } from '../../src/lib/online/contracts';
import { MAX_FILE, type Service, type Who } from './service';

const STATUS: Record<ApiErrorCode, number> = { unauthorized: 401, forbidden: 403, 'not-found': 404, conflict: 409, invalid: 400, expired: 410, 'rate-limited': 429, 'upgrade-required': 426, unavailable: 503 };
const MAX_JSON = 24 * 1024 * 1024, /** Без входу досить кількох рядків: логін, код, пароль. */ MAX_STRANGER = 64 * 1024, MAX_RESTORE = 2 * 1024 * 1024 * 1024;

interface Ctx { s: Service; q: URLSearchParams; p: string[]; body: any; who(): Who; req: http.IncomingMessage; res: http.ServerResponse }
type Handler = (x: Ctx) => unknown;
/** «:» — змінна частина шляху. raw — тіло читає сам обробник. */
const ROUTES: [string, string, Handler, 'raw'?][] = [
  ['GET', '/v1/version', (x) => x.s.info()],
  ['POST', '/v1/setup', (x) => x.s.setup(x.body.code, x.body.login, x.body.password, x.body.device)],
  ['POST', '/v1/setup/restore', async (x) => {
    x.s.checkSetup(String(x.req.headers['x-setup-code'] || ''));
    const file = path.join(x.s.dir, `upload-${process.pid}.db`);
    try { await save(x.req, file, MAX_RESTORE); x.s.replaceWith(file); } finally { fs.rmSync(file, { force: true }); }
    return x.s.info();
  }, 'raw'],
  ['POST', '/v1/auth/register', (x) => x.s.register(x.body.invite, x.body.login, x.body.password, x.body.device)],
  ['POST', '/v1/auth/login', (x) => x.s.login(x.body.login, x.body.password, x.body.device)],
  ['POST', '/v1/auth/refresh', (x) => x.s.refresh(x.body.refresh, x.body.appVersion)],
  ['POST', '/v1/auth/recover', (x) => x.s.recover(x.body.login, x.body.code, x.body.password)],
  ['POST', '/v1/auth/logout', (x) => x.s.logout(x.who())],
  ['POST', '/v1/auth/password', (x) => x.s.changePassword(x.who(), x.body.old, x.body.next)],
  ['GET', '/v1/auth/me', (x) => x.s.me(x.who())],
  ['GET', '/v1/auth/devices', (x) => x.s.devices(x.who())],
  ['DELETE', '/v1/auth/devices/:', (x) => x.s.revokeDevice(x.who(), x.p[0])],
  ['GET', '/v1/profile', (x) => x.s.profile(x.who())],
  ['PUT', '/v1/profile', (x) => x.s.putProfile(x.who(), x.body)],
  ['GET', '/v1/universes', (x) => x.s.universes(x.who())],
  ['POST', '/v1/universes', (x) => x.s.createUniverse(x.who(), x.body.uid, x.body.name)],
  ['DELETE', '/v1/universes/:', (x) => x.s.removeUniverse(x.who(), x.p[0])],
  ['POST', '/v1/universes/:/restore', (x) => x.s.restoreUniverse(x.who(), x.p[0])],
  ['GET', '/v1/universes/:/members', (x) => x.s.members(x.who(), x.p[0])],
  ['PUT', '/v1/universes/:/members/:', (x) => x.s.setMember(x.who(), x.p[0], x.p[1], x.body.role)],
  ['DELETE', '/v1/universes/:/members/:', (x) => x.s.removeMember(x.who(), x.p[0], x.p[1])],
  ['GET', '/v1/universes/:/head', (x) => x.s.head(x.who(), x.p[0])],
  ['GET', '/v1/universes/:/changes', (x) => x.s.pull(x.who(), x.p[0], Number(x.q.get('since')), Number(x.q.get('limit')))],
  ['POST', '/v1/universes/:/changes', (x) => x.s.push(x.who(), x.p[0], x.body.items)],
  ['GET', '/v1/universes/:/history', (x) => x.s.history(x.who(), x.p[0], x.q.get('entity'), Number(x.q.get('before')), Number(x.q.get('limit')))],
  ['GET', '/v1/universes/:/versions/:/:', (x) => x.s.version(x.who(), x.p[0], x.p[1], Number(x.p[2]))],
  ['POST', '/v1/universes/:/attachments/missing', (x) => x.s.missing(x.who(), x.p[0], x.body.ids)],
  ['PUT', '/v1/universes/:/attachments/:', (x) => x.s.putFile(x.who(), x.p[0], x.p[1], x.body)],
  ['GET', '/v1/universes/:/attachments/:', (x) => x.s.getFile(x.who(), x.p[0], x.p[1])],
  ['GET', '/v1/invites', (x) => x.s.invites(x.who(), x.q.get('universe'))],
  ['POST', '/v1/invites', (x) => x.s.createInvite(x.who(), x.body)],
  ['POST', '/v1/invites/preview', (x) => x.s.preview(x.body.code)],
  ['POST', '/v1/invites/accept', (x) => x.s.accept(x.who(), x.body.code)],
  ['DELETE', '/v1/invites/:', (x) => x.s.revokeInvite(x.who(), x.p[0])],
  ['GET', '/v1/admin/status', (x) => x.s.status(x.who())],
  ['PUT', '/v1/admin/public', (x) => x.s.setPublic(x.who(), x.body.address)],
  ['GET', '/v1/admin/users', (x) => x.s.users(x.who())],
  ['PATCH', '/v1/admin/users/:', (x) => x.s.setUser(x.who(), x.p[0], x.body)],
  ['POST', '/v1/admin/users/:/reset', (x) => x.s.resetUser(x.who(), x.p[0])],
  ['GET', '/v1/admin/backups', (x) => x.s.backups(x.who())],
  ['POST', '/v1/admin/backups', (x) => x.s.backupNow(x.who())],
  ['POST', '/v1/admin/backups/:/restore', (x) => { x.s.restoreBackup(x.who(), x.p[0]); return x.s.info(); }],
  ['GET', '/v1/admin/backups/:', (x) => {
    const f = x.s.backupFile(x.who(), x.p[0]);
    x.res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': f.bytes.length, 'x-sha256': f.sha256, 'cache-control': 'no-store' });
    x.res.end(f.bytes);
    return SENT;
  }],
];
const SENT = Symbol('sent');

function match(method: string, pathname: string) {
  const parts = pathname.split('/');
  for (const [m, pattern, run, raw] of ROUTES) {
    const want = pattern.split('/');
    if (m !== method || want.length !== parts.length) continue;
    const p: string[] = [];
    if (want.every((w, i) => (w === ':' ? (p.push(decodeURIComponent(parts[i])), parts[i] !== '') : w === parts[i]))) return { run, p, raw };
  }
  return null;
}
async function read(req: http.IncomingMessage, max: number): Promise<any> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new ApiError('invalid', 'Запит завеликий.'); chunks.push(c); }
  if (!n) return {};
  try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (v && typeof v === 'object') return v; } catch { /* нижче */ }
  throw new ApiError('invalid', 'Некоректний запит.');
}
async function save(req: http.IncomingMessage, file: string, max: number) {
  const out = fs.createWriteStream(file, { mode: 0o600 }); let n = 0;
  for await (const c of req) { n += c.length; if (n > max) { out.destroy(); throw new ApiError('invalid', 'Файл завеликий.'); } if (!out.write(c)) await new Promise<void>((r) => out.once('drain', () => r())); }
  await new Promise<void>((ok, no) => { out.on('error', no); out.end(() => ok()); });
}

export function listen(s: Service, port: number, host: string): Promise<http.Server> {
  const server = http.createServer(async (req, res) => {
    const send = (status: number, body: unknown, extra: Record<string, string> = {}) => {
      if (res.headersSent) return;
      const text = JSON.stringify(body ?? null);
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(text), ...extra });
      res.end(text);
    };
    try {
      const url = new URL(req.url || '/', 'http://x'), m = match(req.method || '', url.pathname);
      // Програма не браузер: запити зі сторінок (вони завжди мають Origin) не приймаємо.
      if (req.headers.origin) throw new ApiError('forbidden', 'Лише для програми.');
      if (!m) throw new ApiError('not-found', 'Невідома адреса.');
      const who = () => s.auth(/^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]);
      let max = MAX_STRANGER;
      if (req.headers.authorization) try { who(); max = MAX_JSON; } catch { /* застарілий жетон — той самий незнайомець; відмовить сам обробник, якщо вхід потрібен */ }
      const body = m.raw || req.method === 'GET' ? {} : await read(req, max);
      // Tailscale Funnel сам записує справжню адресу відвідувача; останню в списку підробити не можна.
      s.from = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').at(-1)!.trim().slice(0, 60);
      const r = await m.run({ s, q: url.searchParams, p: m.p, body, req, res, who });
      if (r !== SENT) send(200, r);
    } catch (e) {
      if (e instanceof ApiError) return send(STATUS[e.code], { error: e.code, message: e.message, retryAfter: e.retryAfter }, e.retryAfter ? { 'retry-after': String(e.retryAfter) } : {});
      if ((e as Error).message === 'URI malformed' || (e as NodeJS.ErrnoException).code === 'ECONNRESET') return send(400, { error: 'invalid', message: 'Некоректний запит.' });
      s.log(`Помилка ${req.method} ${String(req.url).split('?')[0]}: ${(e as Error).stack}`);
      send(500, { error: 'unavailable', message: 'Внутрішня помилка сервера. Подробиці в журналі HomeDroid.' });
    }
  });
  server.requestTimeout = 10 * 60_000; server.headersTimeout = 20_000; server.keepAliveTimeout = 65_000; server.maxConnections = 200;
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, host, () => ok(server)); });
}
