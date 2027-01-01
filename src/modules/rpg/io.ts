// Файли на екрані: зберегти через системне вікно, прочитати вибраний файл, створити записи.
import { backend } from '../../lib/backend';
import { addAttachment } from '../../lib/store';
import { saveFile } from '../../files';
import { oops, toast } from '../../ui';
import { all, create, find } from './data';
import { FILE_KINDS, fileName, fresh, read, write, type FileKind, type Picture } from './files';
import { newKey, type Campaign, type Hero, type Item, type OwnRace, type Recipe, type Spell } from './model';

const picture = async (id: string): Promise<Picture | null> => { const [a] = id ? await backend.attachGet(id) : []; return a ? { mime: a.mime, data: a.data, name: a.name } : null; };
export async function exportHero(id: string) { const h = find('heroes', id)?.data; if (h) await saveFile(fileName('hero', h.name), write('hero', h, { portrait: await picture(h.portraitId), race: h.raceId ? find('races', h.raceId)?.data : null })); }
export const exportOne = (kind: 'spell' | 'item' | 'recipe' | 'race', data: Spell | Item | Recipe | OwnRace) => saveFile(fileName(kind, data.name), write(kind, data));
export async function exportCampaign(id: string, notes: boolean) { const c = find('campaigns', id)?.data; if (c) await saveFile(fileName('campaign', c.name), write('campaign', notes ? c : { ...c, notes: '' }, { heroes: c.heroes.flatMap((x) => { const h = find('heroes', x); return h ? [{ id: x, data: h.data }] : []; }) })); }
/** Раса з файлу: така сама вже є — беремо її, а не створюємо другу. */
async function race(r: OwnRace | null): Promise<string> { if (!r) return ''; const same = all('races').find((x) => x.data.name === r.name && x.data.element === r.element); return same?.id || create('races', { ...r, people: null }, true); }
async function addHero(h: Hero, r: OwnRace | null, portrait: Picture | null): Promise<string> { const raceId = h.race === 'own' ? await race(r) : ''; return create('heroes', { ...fresh(h), raceId, demo: false, portraitId: portrait ? await addAttachment(portrait) : '' }); }
/** Текст файлу → новий запис. Завжди новий: наявні листи імпорт не перезаписує. */
export async function importText(text: string, want?: FileKind): Promise<{ kind: FileKind; id: string } | null> {
  const f = read(text, want);
  let id = '';
  if (f.kind === 'hero') id = await addHero(f.data as Hero, f.race, f.portrait);
  else if (f.kind === 'spell') id = await create('spells', { ...fresh(f.data as Spell), demo: false });
  else if (f.kind === 'item') id = await create('items', { ...fresh(f.data as Item), demo: false });
  else if (f.kind === 'recipe') id = await create('recipes', { ...fresh(f.data as Recipe), demo: false });
  else if (f.kind === 'race') id = await race(f.data as OwnRace);
  else {
    const c = f.data as Campaign, map = new Map<string, string>();
    for (const h of f.heroes) map.set(h.id, await create('heroes', { ...fresh(h.data), raceId: '', race: h.data.race, demo: false }, true));
    const ids = (l: string[]) => l.map((x) => map.get(x)).filter(Boolean) as string[];
    id = await create('campaigns', { ...c, demo: false, heroes: ids(c.heroes), groups: c.groups.map((g) => ({ ...g, id: newKey(), heroes: ids(g.heroes) })), sessions: c.sessions.map((s) => ({ ...s, events: s.events.map((e) => ({ ...e, heroes: ids(e.heroes), event: null })) })) });
  }
  return id ? { kind: f.kind, id } : null;
}
export async function importFile(file: File | undefined, want?: FileKind) {
  if (!file) return null;
  try { const r = await importText(await file.text(), want); if (r) toast(`${FILE_KINDS[r.kind]}: імпортовано`); return r; } catch (e: any) { oops(e.message); return null; }
}
