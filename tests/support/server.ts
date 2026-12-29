// Справжній сервер на випадковому порту й клієнт до нього. У програмі те саме робить Rust: тримає жетони й оновлює їх.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { Service } from '../../server/src/service';
import { listen } from '../../server/src/http';
import { apiOver, type Call } from '../../src/lib/online/client';
import { ApiError, type OnlineApi, type ServerUser } from '../../src/lib/online/contracts';

export const PASS = 'довгий-пароль-1';
export class TestServer {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edir-server-'));
  s = new Service(this.dir);
  http!: http.Server; port = 0;
  async start() { this.http = await listen(this.s, this.port, '127.0.0.1'); this.port = (this.http.address() as { port: number }).port; return this; }
  async stop() { this.http.closeAllConnections(); await new Promise((r) => this.http.close(r)); this.s.close(); }
  /** Як після перезавантаження телефона: той самий порт і тека, нова програма. */
  async up() { this.s = new Service(this.dir); await this.start(); }
  async end() { await this.stop().catch(() => {}); try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch { /* Windows не стирає файлів «аварійно вимкненого» сервера, поки живий процес тестів */ } }
  client(device: string) { return new Client(this, device); }
  async owner(device = 'd1') { const c = this.client(device); await c.enter('/v1/setup', { code: this.s.setupCode(), login: 'Ада', password: PASS }); return c; }
  /** Новий користувач за запрошенням від owner. */
  async guest(owner: Client, login: string, device: string, universe: string | null = null, role: any = 'editor') {
    const { code } = await owner.api.invites.create({ universe, role, hours: 24, maxUses: 1, forLogin: null });
    const c = this.client(device);
    await c.enter('/v1/auth/register', { invite: code, login, password: PASS });
    return c;
  }
}
export class Client {
  access = ''; refresh = ''; user!: ServerUser; recovery = '';
  /** Скільки запитів дійшло; cut — обірвати відповідь на запит, що підходить. */
  calls: string[] = []; cut: ((m: string, p: string) => boolean) | null = null;
  api: OnlineApi;
  constructor(private t: TestServer, readonly device: string) { this.api = apiOver(this.call); }
  async raw(method: string, p: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
    this.calls.push(`${method} ${p.split('?')[0]}`);
    let r: Response;
    // З'єднання з пулу могло закритися разом із сервером: одна повторна спроба, як у клієнті програми.
    const once = () => fetch(`http://127.0.0.1:${this.t.port}${p}`, { method, headers: { ...(this.access ? { authorization: `Bearer ${this.access}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    try { r = await once().catch(once); } catch { throw new ApiError('unavailable', 'Сервер недоступний.'); }
    const out = await r.json();
    if (this.cut?.(method, p)) { this.cut = null; throw new ApiError('unavailable', 'Зв’язок обірвався.'); }
    return { status: r.status, body: out };
  }
  call: Call = async (method, p, body) => {
    let r = await this.raw(method, p, body);
    if (r.status === 401 && this.refresh) { await this.renew(); r = await this.raw(method, p, body); }
    if (r.status !== 200) throw new ApiError(r.body.error, r.body.message);
    return r.body;
  };
  async renew() { const r = await this.raw('POST', '/v1/auth/refresh', { refresh: this.refresh }); if (r.status !== 200) throw new ApiError(r.body.error, r.body.message); this.access = r.body.access; this.refresh = r.body.refresh; }
  async enter(p: string, body: Record<string, unknown>) {
    const r = await this.raw('POST', p, { ...body, device: { id: this.device, name: `Комп’ютер ${this.device}`, platform: 'windows', appVersion: '1.5.0' } });
    if (r.status !== 200) throw new ApiError(r.body.error, r.body.message);
    this.user = r.body.user; this.recovery = r.body.recovery; this.access = r.body.tokens.access; this.refresh = r.body.tokens.refresh;
    return this;
  }
  login(login: string, password = PASS) { return this.enter('/v1/auth/login', { login, password }); }
}
