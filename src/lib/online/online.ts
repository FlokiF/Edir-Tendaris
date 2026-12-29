// Акаунт на сервері групи: адреса, вхід, стан зв’язку. Локальний акаунт від нього не залежить:
// без сервера програма працює так само, а вхід на сервер — додаткова прив’язка.
import { backend, type EnterKind } from '../backend';
import { linkIdentity } from '../identity';
import { apiOver } from './client';
import { ApiError, ONLINE_API, type OnlineApi, type ServerUser } from './contracts';

/** none — сервера не налаштовано; expired — сервер більше не приймає збережений вхід. */
export type OnlinePhase = 'none' | 'signed' | 'expired';
export const online = {
  phase: 'none' as OnlinePhase,
  address: '', serverId: '',
  user: null as ServerUser | null,
  /** Остання відповідь сервера (час) і чому він зараз недоступний. */
  seen: 0, offline: '',
};
const subs = new Set<() => void>();
let version = 0;
export const onlineVersion = () => version;
export const onOnline = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export const tell = () => { version++; subs.forEach((f) => f()); };

const KEY = 'server';
const keep = () => backend.settings.set(KEY, JSON.stringify(online.phase === 'none' ? null : { address: online.address, id: online.serverId, user: online.user }));

/** Кожна відповідь сервера оновлює стан зв’язку, хоч би хто питав. */
export const api: OnlineApi = apiOver(async (method, path, body) => {
  if (online.phase === 'none') throw new ApiError('unauthorized', 'Сервер не підключено.');
  try {
    const r = await backend.server.call(method, path, body);
    const back = !!online.offline || online.phase === 'expired';
    Object.assign(online, { seen: Date.now(), offline: '', phase: 'signed' });
    if (back) tell();
    return r;
  } catch (e) {
    const code = (e as ApiError)?.code || '';
    if (code === 'unavailable') { online.offline = (e as Error).message; tell(); }
    else { online.seen = Date.now(); online.offline = ''; if (code === 'unauthorized') { online.phase = 'expired'; tell(); } }
    throw e;
  }
});

/** Відновити збережений вхід. Мережі не торкається: програма має відкритися й без сервера. */
export async function loadOnline(all: [string, string][]) {
  try {
    const s = JSON.parse(new Map(all).get(KEY) || 'null');
    if (!s?.address || !s.user) return;
    Object.assign(online, { address: String(s.address), serverId: String(s.id), user: s.user, phase: (await backend.server.saved().catch(() => false)) ? 'signed' : 'expired' });
  } catch { /* вхід доведеться повторити */ }
  tell();
}

/** Знайти сервер і переконатися, що версії розуміють одна одну. */
export async function probe(address: string) {
  const r = await backend.server.probe(address);
  if (r.info.minApi > ONLINE_API) throw new ApiError('upgrade-required', 'Сервер новіший за програму. Спершу оновіть Едір - Тендаріс на цьому комп’ютері.');
  if (r.info.api < ONLINE_API) throw new ApiError('upgrade-required', 'Сервер старіший за програму. Власник має оновити його в HomeDroid.');
  return r;
}
/** Повертає код відновлення (лише після створення акаунта): його показують один раз. */
export async function enterServer(address: string, kind: EnterKind, body: { login: string; password: string; code?: string; invite?: string }, deviceName: string): Promise<string | null> {
  const { info } = await probe(address);
  const r = await backend.server.enter(address, kind, body, deviceName);
  Object.assign(online, { phase: 'signed', address: r.address, serverId: info.id, user: r.user, seen: Date.now(), offline: '' });
  await keep();
  await linkIdentity(backend.settings, 'server', `${info.id}/${r.user.id}`);
  tell();
  return r.recovery;
}
export async function leaveServer() {
  await backend.server.leave();
  Object.assign(online, { phase: 'none', address: '', serverId: '', user: null, seen: 0, offline: '' });
  await keep();
  await linkIdentity(backend.settings, 'server', '');
  tell();
}
/** Права могли змінитися: власник дозволив запрошувати. */
export async function refreshUser() {
  const user = await api.me();
  if (JSON.stringify(user) === JSON.stringify(online.user)) return;
  online.user = user;
  await keep();
  tell();
}
