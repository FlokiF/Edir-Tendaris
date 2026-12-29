// Тихі обов’язки, поки програма відкрита: налаштування акаунта між своїми комп’ютерами та копії сервера
// на комп’ютері власника (телефон не має бути єдиним місцем, де лежать дані).
import { backend } from '../backend';
import { getPref, onPrefs, prefsLoaded, takePrefs } from '../prefs';
import { mergeSnapshots, snapshotOf } from '../settingScope';
import { ApiError } from './contracts';
import { api, online, onOnline, probe, tell } from './online';

export const keeper = { copy: { at: 0, name: '', error: '' }, profile: { at: 0, error: '' }, /** Адреса для тих, у кого немає Tailscale, і чи вона зараз відповідає. */ open: { address: '', error: '' } };

/** Публічну адресу після перезапуску телефона треба вмикати знову, тож програма власника за нею стежить. */
export async function checkOpen() {
  const { publicAddress } = await api.version();
  keeper.open = { address: publicAddress || '', error: publicAddress ? keeper.open.error : '' };
  if (publicAddress && online.user?.owner) keeper.open.error = await probe(publicAddress).then((r) => (r.info.id === online.serverId ? '' : 'за нею відповідає інший сервер'), (e) => String(e.message || e));
}

/** Кожен параметр окремо, діє пізніша зміна. Масштаб, папки й інше тутешнє не переноситься. */
export async function syncProfile(applied: () => void = () => {}, tries = 3): Promise<void> {
  const [theirs, all, universes] = [await api.profile.get(), await backend.settings.all(), await backend.library.list()];
  const mine = snapshotOf(all, universes), merged = mergeSnapshots(mine, theirs.settings?.schema ? theirs.settings : { schema: 1, settings: {}, lastUniverse: null });
  const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  const taken = Object.entries(merged.settings).filter(([k, v]) => mine.settings[k]?.value !== v.value);
  if (taken.length) { await takePrefs(taken); applied(); }
  if (!same(merged.settings, theirs.settings?.settings || {})) {
    try { await api.profile.put({ displayName: theirs.displayName, settings: merged, rev: theirs.rev }); }
    catch (e) { if ((e as ApiError).code === 'conflict' && tries > 1) return syncProfile(applied, tries - 1); throw e; }
  }
  keeper.profile = { at: Date.now(), error: '' };
}

const DAY = 86_400_000;
/** Забрати найсвіжішу копію сервера, якщо її ще немає тут. */
export async function pullCopy(force = false) {
  const there = force ? await api.admin.backup() : (await api.admin.backups())[0];
  if (!there) return;
  const have = await backend.server.copies();
  if (!have.some((c) => c.name === there.name)) await backend.server.copyPull(there.name);
  keeper.copy = { at: Date.parse(there.at) || Date.now(), name: there.name, error: '' };
}

let started = false;
export function startKeeper(applied: () => void) {
  if (started) return;
  started = true;
  let busy = false, nextCopy = 0, soon: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    if (busy || online.phase !== 'signed' || online.offline) return;
    busy = true;
    if (getPref('sync-profile', true) && prefsLoaded()) await syncProfile(applied).catch((e) => { keeper.profile.error = String(e.message || e); });
    if (online.user?.owner && getPref('server-copies', true) && Date.now() > nextCopy) {
      try { await pullCopy(); nextCopy = Date.now() + DAY / 4; } catch (e) { keeper.copy.error = String((e as Error).message || e); nextCopy = Date.now() + DAY / 48; }
    }
    await checkOpen().catch(() => {});
    busy = false;
    tell();
  };
  const later = (ms: number) => { clearTimeout(soon); soon = setTimeout(() => void run(), ms); };
  later(6_000);
  onPrefs(() => { if (!busy) later(6_000); });
  let was = online.phase;
  onOnline(() => { if (online.phase === 'signed' && was !== 'signed') later(1_500); was = online.phase; });
  setInterval(() => void run(), 5 * 60_000);
}
