// OnlineApi поверх одного виклику «метод, шлях, тіло». Сам виклик робить Rust: він тримає жетони, оновлює їх
// і пускає лише на дозволену адресу. Тут — тільки адреси дій.
import type { OnlineApi } from './contracts';

export type Call = (method: string, path: string, body?: unknown) => Promise<any>;
const q = (o: Record<string, string | number | null>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== null) p.set(k, String(v)); return p.size ? `?${p}` : ''; };

export function apiOver(call: Call): OnlineApi {
  const u = (uid: string, rest = '') => `/v1/universes/${encodeURIComponent(uid)}${rest}`, e = encodeURIComponent;
  return {
    version: () => call('GET', '/v1/version'),
    me: () => call('GET', '/v1/auth/me'),
    changePassword: (old, next) => call('POST', '/v1/auth/password', { old, next }),
    devices: { list: () => call('GET', '/v1/auth/devices'), revoke: (id) => call('DELETE', `/v1/auth/devices/${e(id)}`) },
    profile: { get: () => call('GET', '/v1/profile'), put: (p) => call('PUT', '/v1/profile', p) },
    universes: { list: () => call('GET', '/v1/universes'), create: (uid, name) => call('POST', '/v1/universes', { uid, name }), remove: (uid) => call('DELETE', u(uid)), restore: (uid) => call('POST', u(uid, '/restore')) },
    members: { list: (uid) => call('GET', u(uid, '/members')), set: (uid, id, role) => call('PUT', u(uid, `/members/${e(id)}`), { role }), remove: (uid, id) => call('DELETE', u(uid, `/members/${e(id)}`)) },
    invites: {
      create: (i) => call('POST', '/v1/invites', i), list: (uid) => call('GET', `/v1/invites${q({ universe: uid })}`), revoke: (id) => call('DELETE', `/v1/invites/${e(id)}`),
      preview: (code) => call('POST', '/v1/invites/preview', { code }), accept: (code) => call('POST', '/v1/invites/accept', { code }),
    },
    sync: {
      head: (uid) => call('GET', u(uid, '/head')),
      pull: (uid, since, limit) => call('GET', u(uid, `/changes${q({ since, limit })}`)),
      push: (uid, items) => call('POST', u(uid, '/changes'), { items }),
      history: (uid, entity, before, limit) => call('GET', u(uid, `/history${q({ entity, before: before || null, limit })}`)),
      version: (uid, id, seq) => call('GET', u(uid, `/versions/${e(id)}/${seq}`)),
    },
    attachments: { missing: async (uid, ids) => (ids.length ? call('POST', u(uid, '/attachments/missing'), { ids }) : []), put: (uid, id, f) => call('PUT', u(uid, `/attachments/${e(id)}`), f), get: (uid, id) => call('GET', u(uid, `/attachments/${e(id)}`)) },
    admin: {
      status: () => call('GET', '/v1/admin/status'), setPublic: (address) => call('PUT', '/v1/admin/public', { address }), users: () => call('GET', '/v1/admin/users'), setUser: (id, p) => call('PATCH', `/v1/admin/users/${e(id)}`, p), resetUser: (id) => call('POST', `/v1/admin/users/${e(id)}/reset`),
      backups: () => call('GET', '/v1/admin/backups'), backup: () => call('POST', '/v1/admin/backups'), restore: (name) => call('POST', `/v1/admin/backups/${e(name)}/restore`),
    },
  };
}
