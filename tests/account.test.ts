import { describe, expect, it } from 'vitest';
import { writeSettingsFile, readSettingsFile, compareSettings } from '../src/lib/settingsFile';
import { linkIdentity, linkedIdentities } from '../src/lib/identity';

const me = { id: 'u1111', nickname: 'Ада', provider: 'local' };
const store = () => {
  const map = new Map<string, string>();
  return { map, all: async () => [...map], set: async (k: string, v: string) => void map.set(k, v) };
};

describe('налаштування та прив’язка акаунта', () => {
  it('у файл потрапляють лише особисті параметри, без прив’язок', () => {
    const text = writeSettingsFile(me, [['pref:theme', '"parchment"'], ['identity:server', '{"externalId":"x"}'], ['lastUniverse', 'main'], ['u:legacy:syncFolder', '"C:/x"']]);
    const file = readSettingsFile(text);
    expect(file.account).toEqual({ id: 'u1111', nickname: 'Ада' });
    expect(file.settings.map(([k]) => k)).toEqual(['pref:theme', 'u:legacy:syncFolder']);
  });
  it('видно, що саме буде перезаписано', () => {
    const file = readSettingsFile(JSON.stringify({ app: 'edir-tendaris-settings', version: 1, settings: { 'pref:theme': '"dark"', 'pref:intro': 'false', 'pref:dir': '"h"', password: 'x' } }));
    expect(file.account).toBeNull();
    expect(compareSettings(file, [['pref:theme', '"parchment"'], ['pref:dir', '"h"']])).toEqual({ changed: [['pref:theme', '"dark"'], ['pref:intro', 'false']], replaced: 1 });
    expect(() => readSettingsFile('{}')).toThrow('не файл налаштувань');
    expect(() => readSettingsFile(JSON.stringify({ app: 'edir-tendaris-settings', version: 3, settings: {} }))).toThrow('новішою');
  });
  it('зовнішній ідентифікатор прив’язується й знімається', async () => {
    const s = store();
    await linkIdentity(s, 'server', 'abc-123');
    expect((await linkedIdentities(s)).map((x) => [x.provider, x.externalId])).toEqual([['server', 'abc-123']]);
    await linkIdentity(s, 'server', '');
    expect(await linkedIdentities(s)).toEqual([]);
    await expect(linkIdentity(s, 'local', 'a')).rejects.toThrow();
  });
});
