// Синхронізація через спільну папку (OneDrive, Google Drive, Dropbox, мережевий диск).
// Кожен пристрій пише ЛИШЕ свій файл, тож один не може затерти інший.
// Порівнюються версії окремих записів, а не файл бази.
import { attachmentsOf } from './richtext';
import { backend, type Attachment } from './backend';
import { settings, setSetting, allRaw, applyRemote, flush, onChange, status, loadAttachment, universe, canEdit, keepNewFields, projectName, poke, FILE_SCHEMA } from './store';
import { normalize, type Entity, type Kind } from './model';

export const SYNC_GROUPS: { id: string; label: string; kinds: Kind[] }[] = [
  { id: 'states', label: 'Держави, події та гілки', kinds: ['state', 'event', 'link', 'period', 'conflict'] },
  { id: 'politics', label: 'Політична мапа та ставлення знаті', kinds: ['pact', 'pactlog', 'pacttype', 'polnode', 'mood'] },
  { id: 'people', label: 'Персонажі, родини та династії', kinds: ['character', 'kin', 'dynasty', 'reign'] },
  { id: 'culture', label: 'Релігії та народи', kinds: ['religion', 'people'] },
  { id: 'world', label: 'Географія та організації', kinds: ['place', 'org', 'holding'] },
  { id: 'myth', label: 'Пантеон, сутності та артефакти', kinds: ['god', 'creature', 'artifact', 'possession', 'pantheon', 'seat', 'bond'] },
  { id: 'terms', label: 'Термінологія', kinds: ['term'] },
  { id: 'rels', label: 'Зв’язки між записами', kinds: ['rel'] },
  { id: 'modules', label: 'Дані доповнень', kinds: ['mod'] },
  { id: 'custom', label: 'Власні категорії', kinds: ['category', 'record'] },
];
const BASE = 'EdirTendaris';
/** Кожен всесвіт має власну підпапку; всесвіт із 1.0.0 лишається там, де був. */
export const syncRoot = () => (universe.layout === 'legacy' ? BASE : `${BASE}/universes/${universe.uid}`);

export interface Shared { uid: string; layout: 'legacy' | 'v2'; name: string }
/** Які всесвіти лежать у спільній папці (щоб підключитися до них з іншого комп’ютера). */
export async function findShared(folder: string): Promise<Shared[]> {
  const files = await backend.fsList(folder, '.json');
  const out: Shared[] = [];
  const read = async (path: string) => { try { return JSON.parse((await backend.fsRead(folder, path)) || '') as { uid?: string; name?: string }; } catch { return null; } };
  if (files.some((p) => p.startsWith(`${BASE}/devices/`))) {
    const info = files.includes(`${BASE}/universe.json`) ? await read(`${BASE}/universe.json`) : null;
    out.push({ uid: 'legacy', layout: 'legacy', name: info?.name || 'Всесвіт із версії 1.0.0' });
  }
  for (const p of files) {
    const m = p.match(/^EdirTendaris\/universes\/([A-Za-z0-9]{1,64})\/universe\.json$/);
    if (!m) continue;
    const info = await read(p);
    out.push({ uid: m[1], layout: 'v2', name: info?.name || 'Всесвіт без назви' });
  }
  return out;
}

export const syncState = { running: false, message: '', error: '' };

const allowed = () => {
  const skip = new Set(SYNC_GROUPS.filter((g) => settings.syncSkip.includes(g.id)).flatMap((g) => g.kinds));
  return (e: Entity) => !skip.has(e.kind);
};

export async function syncNow(): Promise<{ taken: number; conflicts: number } | null> {
  const root = settings.syncFolder;
  if (!root || syncState.running || !canEdit()) return null;
  syncState.running = true;
  syncState.error = '';
  syncState.message = 'Синхронізую…';
  poke();
  try {
    await flush();
    const include = allowed();
    const ROOT = syncRoot();
    const own = `${ROOT}/devices/${settings.deviceId}.json`;
    const files = (await backend.fsList(root, '.json')).filter((p) => p.startsWith(`${ROOT}/devices/`) && p !== own);
    const incoming: { device: string; items: Entity[] }[] = [];
    let broken = 0;
    const newer: string[] = [];
    for (const path of files) {
      try {
        const data = JSON.parse((await backend.fsRead(root, path)) || '');
        if (data.app !== 'edir-tendaris' || !Array.isArray(data.entities)) throw new Error('чужий файл');
        if (data.schema > FILE_SCHEMA) { newer.push(String(data.name || data.device)); continue; }
        // Опис всесвіту (1.2.0) не міняє версію формату: файл без цього поля просто не чіпає наш опис.
        const source = data.entities.map(keepNewFields);
        incoming.push({ device: String(data.name || data.device), items: source.map(normalize).filter(Boolean).filter(include) });
      } catch { broken++; /* хмарний клієнт ще не докачав файл */ }
    }
    let taken = 0, conflicts = Object.keys(settings.conflicts).length;
    if (incoming.length) {
      if (incoming.some((i) => i.items.length)) await backend.snapshotCreate('before-sync');
      for (const i of incoming) {
        const r = applyRemote(i.items, i.device);
        taken += r.taken;
        conflicts = r.conflicts;
      }
    }
    await flush();

    // Портрети та зображення з текстів: надсилаємо свої, отримуємо чужі.
    const have = new Set(await backend.attachIds());
    const there = new Set((await backend.fsList(root, '.json')).filter((p) => p.startsWith(`${ROOT}/attachments/`)).map((p) => p.slice(`${ROOT}/attachments/`.length, -5)));
    for (const e of allRaw()) {
      if (!include(e)) continue;
      for (const id of attachmentsOf(e)) {
      if (have.has(id) && !there.has(id)) {
        const [a] = await backend.attachGet(id);
        if (a) await backend.fsWrite(root, `${ROOT}/attachments/${id}.json`, JSON.stringify(a));
      } else if (!have.has(id) && there.has(id)) {
        try {
          const a = JSON.parse((await backend.fsRead(root, `${ROOT}/attachments/${id}.json`)) || '') as Attachment;
          if (a.id === id) { await backend.attachPut(a); await loadAttachment(id); }
        } catch { broken++; }
      }
      }
    }

    await backend.fsWrite(root, `${ROOT}/universe.json`, JSON.stringify({ app: 'edir-tendaris', uid: universe.uid, layout: universe.layout, name: projectName() || 'Всесвіт без назви' }));
    await backend.fsWrite(root, own, JSON.stringify({
      app: 'edir-tendaris', schema: FILE_SCHEMA, device: settings.deviceId, name: settings.deviceName, at: Date.now(), entities: allRaw().filter(include),
    }));
    await setSetting('lastSync', Date.now());
    syncState.message = [`Отримано змін: ${taken}.`, conflicts ? `Конфліктів: ${conflicts}.` : '', broken ? `Не прочитано файлів: ${broken}, спробую пізніше.` : '', newer.length ? `Пристрій «${newer.join('», «')}» має новішу версію програми: оновіть Едір - Тендаріс, щоб отримати його зміни.` : ''].filter(Boolean).join(' ');
    return { taken, conflicts };
  } catch (e) {
    syncState.error = `Синхронізація не вдалася: ${e}`;
    syncState.message = '';
    return null;
  } finally {
    syncState.running = false;
    await setSetting('deviceName', settings.deviceName); // оновити інтерфейс
  }
}

let soon: ReturnType<typeof setTimeout> | undefined;
let lastStamp = 0;
/** Автоматично: під час запуску, кожні 3 хвилини та незабаром після правок. */
export function startAutoSync() {
  const auto = () => { if (settings.syncAuto && settings.syncFolder && status.ready) void syncNow(); };
  setTimeout(auto, 1500);
  setInterval(auto, 3 * 60 * 1000);
  onChange(() => {
    const newest = allRaw().reduce((m, e) => Math.max(m, e.u), 0);
    if (newest <= lastStamp) return;
    const first = !lastStamp;
    lastStamp = newest;
    if (first || syncState.running) return;
    clearTimeout(soon);
    soon = setTimeout(auto, 30000);
  });
}
