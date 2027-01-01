// @vitest-environment jsdom
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';

async function app() {
  vi.resetModules();
  const store = await import('../src/lib/store');
  const backend = (await import('../src/lib/backend')).backend;
  await store.boot();
  opened.push(store);
  return { store, backend, md: await import('../src/lib/markdown'), obs: await import('../src/lib/obsidian') };
}
// Відкладений запис одного тесту не має потрапити в наступний.
const opened: { flush(): Promise<void> }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.flush())); });
beforeEach(() => localStorage.clear());

describe('нотатки з описами та зображеннями', () => {
  it('Vault отримує файли, а повторний імпорт повертає текст без втрат', async () => {
    const { store, backend, md, obs } = await app();
    const image = await store.addAttachment({ mime: 'image/png', name: 'Герб.png', data: 'AAEC' });
    const bio = `## Юність\nРядок із **жирним**.\n![Герб.png|60|center](att:${image})\n### Далі\n- пункт`;
    const id = store.create('character', { name: 'Ада', bio, notes: 'Кінець' });
    await store.flush();
    const [note] = md.buildNotes({ type: 'one', id });
    expect(note.text).toContain(`![[Герб-${image}.png|420]]`);
    const plan = await obs.planVault('/v', [note]);
    const result = await obs.applyVault('/v', plan);
    expect(result).toMatchObject({ written: 1, images: 1, missing: 0 });
    expect(await backend.fsRead('/v', `${obs.VAULT_DIR}/Зображення/Герб-${image}.png`)).toBe('base64:AAEC');

    store.patch(id, { bio: '', notes: '' });
    const parsed = obs.parseNote(note.path, note.text);
    await obs.importNotes([{ note: parsed, kind: 'character', action: 'replace' }]);
    expect(store.get(id)!.bio).toBe(bio);
    expect(store.get(id)!.notes).toBe('Кінець');
  });
});
