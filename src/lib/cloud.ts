// Стан обміну для індикатора у верхній панелі. Інтерфейс знає лише CloudProvider: сервер групи
// або спільна папка як запасний шлях. Стан ніколи не прикрашаємо:
// «зелено» означає лише те, що справді перевірено, і підказка каже, що саме.
import { allRaw, canEdit, settings } from './store';
import { syncNow, syncState } from './sync';
import { serverStatus, syncServer, world } from './online/world';

export type CloudState = 'off' | 'waiting' | 'ok' | 'error';
export interface CloudProvider { id: string; status(): { state: CloudState; text: string }; sync(): Promise<unknown> }

const at = (ms: number) => new Date(ms).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' });

export const folderProvider: CloudProvider = {
  id: 'folder',
  status() {
    if (!canEdit()) return { state: 'off', text: 'Обмін недоступний: у вас доступ лише для перегляду.' };
    if (!settings.syncFolder) return { state: 'off', text: 'Синхронізацію не налаштовано. Усе зберігається лише на цьому комп’ютері.' };
    if (syncState.running) return { state: 'waiting', text: 'Синхронізую…' };
    if (syncState.error) return { state: 'error', text: syncState.error };
    const conflicts = Object.keys(settings.conflicts).length;
    if (conflicts) return { state: 'waiting', text: `Конфліктів: ${conflicts}. Їх треба розв’язати в налаштуваннях.` };
    if (!settings.lastSync) return { state: 'waiting', text: 'Синхронізації ще не було.' };
    const changed = allRaw().reduce((n, e) => (e.u > settings.lastSync ? n + 1 : n), 0);
    if (changed) return { state: 'waiting', text: `Очікують обміну записів: ${changed}.${settings.syncAuto ? '' : ' Автоматичну синхронізацію вимкнено.'}` };
    return { state: 'ok', text: `Файл обміну записано у вашу папку ${at(settings.lastSync)}. Чи вивантажила його хмара, показує сам OneDrive або Google Drive.` };
  },
  sync: syncNow,
};
export const serverProvider: CloudProvider = { id: 'server', status: serverStatus, sync: syncServer };
/** Сервер — головний шлях; папка показує свій стан, лише якщо спільного всесвіту на сервері немає. */
export const cloud = (): CloudProvider => (world.link || !settings.syncFolder ? serverProvider : folderProvider);
