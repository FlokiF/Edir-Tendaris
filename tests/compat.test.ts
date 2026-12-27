import { beforeAll, describe, expect, it } from 'vitest';
import { boot, setProject, project, parseBackup, keepNewFields, backup, FILE_SCHEMA } from '../src/lib/store';

describe('сумісність 1.2.0 із 1.1.2', () => {
  beforeAll(async () => { await boot(); setProject({ name: 'Світ', about: 'Мій опис' }); });
  it('версія формату та сама, тож друзі на 1.1.1 і 1.1.2 читають файли 1.2.0', () => expect(FILE_SCHEMA).toBe(4));
  it('правка друга на старій версії не стирає опис усесвіту', () => {
    const { about: _gone, ...old } = project()!;
    expect(keepNewFields({ ...old, name: 'Нова назва' })).toMatchObject({ name: 'Нова назва', about: 'Мій опис' });
  });
  it('стерте на новій версії лишається стертим', () => expect(keepNewFields({ ...project()!, about: '' }).about).toBe(''));
  it('копія зі старої версії читається, нова зберігає опис', async () => {
    const parsed = parseBackup(await backup());
    expect(parsed.items.find((e) => e.kind === 'project')?.about).toBe('Мій опис');
  });
});
