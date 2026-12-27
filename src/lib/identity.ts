// Прив’язка акаунта до зовнішнього ідентифікатора (майбутній сервер). Лише сам ідентифікатор:
// паролі й токени сюди не записуються. Зберігається в налаштуваннях акаунта, інтерфейсу поки немає.
import type { AccountSettings } from './backend';

const PREFIX = 'identity:';
export interface Identity { provider: string; externalId: string; linkedAt: string }

export async function linkedIdentities(settings: AccountSettings): Promise<Identity[]> {
  return (await settings.all()).flatMap(([k, v]) => {
    if (!k.startsWith(PREFIX)) return [];
    try {
      const x = JSON.parse(v);
      return x?.externalId ? [{ provider: k.slice(PREFIX.length), externalId: String(x.externalId), linkedAt: String(x.linkedAt || '') }] : [];
    } catch { return []; }
  });
}

/** externalId = '' знімає прив’язку. */
export async function linkIdentity(settings: AccountSettings, provider: string, externalId: string) {
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(provider) || provider === 'local') throw new Error('Невідомий постачальник входу.');
  if (externalId && !/^[^\s]{1,128}$/.test(externalId)) throw new Error('Некоректний ідентифікатор.');
  await settings.set(PREFIX + provider, JSON.stringify(externalId ? { externalId, linkedAt: new Date().toISOString() } : null));
}
