// Obsidian: запис у Vault без перезапису чужого, та розпізнавання нотаток під час імпорту.
import { IMAGE_DIR, fromObsidian, loadImages } from './noteImages';
import { backend } from './backend';
import { settings, setSetting, list, get, create, patch, nameOf, flush } from './store';
import { addParent, addPartner, familyOf } from './kin';
import { hold, ownerIds, matchCapital, setCapital } from './geo';
import { relate, relatedTo } from './relations';
import { adoptTexts } from './textLinks';
import type { Note } from './markdown';
import type { Entity, Kind } from './model';

export const VAULT_DIR = 'Едір - Тендаріс';

export function hashText(s: string): string {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
  return `${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}-${s.length}`;
}
const norm = (s: string) => s.replace(/\r\n/g, '\n');

export interface VaultPlan {
  write: Note[];
  same: Note[];
  /** Файл існує і або створений не програмою, або змінений після останнього запису. */
  blocked: (Note & { reason: 'foreign' | 'edited'; current: string })[];
}

export async function planVault(vault: string, notes: Note[]): Promise<VaultPlan> {
  const plan: VaultPlan = { write: [], same: [], blocked: [] };
  for (const n of notes) {
    const path = `${VAULT_DIR}/${n.path}`;
    const current = await backend.fsRead(vault, path);
    const tracked = settings.obsFiles[`${vault}|${path}`];
    if (current === null) plan.write.push({ ...n, path });
    else if (norm(current) === n.text) plan.same.push({ ...n, path });
    else if (tracked && hashText(norm(current)) === tracked.hash) plan.write.push({ ...n, path });
    else plan.blocked.push({ ...n, path, current, reason: tracked ? 'edited' : 'foreign' });
  }
  return plan;
}

/** Записує лише дозволене. overwrite — шляхи, перезапис яких користувач підтвердив. */
export async function applyVault(vault: string, plan: VaultPlan, overwrite: Set<string> = new Set()) {
  const files = { ...settings.obsFiles };
  const chosen = [...plan.write, ...plan.blocked.filter((b) => overwrite.has(b.path))];
  for (const n of chosen) {
    await backend.fsWrite(vault, n.path, n.text);
    files[`${vault}|${n.path}`] = { id: n.id, hash: hashText(n.text) };
  }
  for (const n of plan.same) files[`${vault}|${n.path}`] = { id: n.id, hash: hashText(n.text) };
  await setSetting('obsFiles', files);
  // Файли зображень мають унікальні назви: наявні не чіпаємо, бракуючі додаємо.
  const images = await loadImages([...chosen, ...plan.same].flatMap((n) => n.images));
  for (const image of images.files) await backend.fsPutFile(vault, `${VAULT_DIR}/${IMAGE_DIR}/${image.file}`, image.data);
  // Старі файли перейменованих записів не видаляємо: лише повідомляємо про них.
  const now = new Map([...chosen, ...plan.same].map((n) => [n.id, n.path]));
  const stale = Object.entries(files).filter(([k, v]) => k.startsWith(`${vault}|`) && now.has(v.id) && k !== `${vault}|${now.get(v.id)}`).map(([k]) => k.slice(vault.length + 1));
  return { written: chosen.length, images: images.files.length, missing: images.missing, unchanged: plan.same.length, skipped: plan.blocked.length - plan.blocked.filter((b) => overwrite.has(b.path)).length, stale };
}

/* ---------- Імпорт ---------- */
export interface Parsed {
  path: string; title: string; id: string; kind: Kind | ''; fields: Record<string, string>; links: Record<string, string[]>; text: string; dates: string[]; wiki: string[];
}

const TEXT_FIELD: Partial<Record<Kind, string>> = { state: 'history', character: 'bio', dynasty: 'history', religion: 'beliefs', people: 'desc', event: 'desc', period: 'desc', place: 'desc', conflict: 'course', org: 'desc', god: 'bio', creature: 'look', artifact: 'history', term: 'definition' };
export const IMPORT_KINDS: Kind[] = ['character', 'state', 'dynasty', 'religion', 'people', 'event', 'period', 'place', 'conflict', 'org', 'god', 'creature', 'artifact', 'term'];

// Підпис у нотатці → поле запису.
const LABELS: Partial<Record<Kind, Record<string, string>>> = {
  character: { 'ім’я': 'name', 'прізвища та інші імена': 'nicknames', прізвиська: 'nicknames', стать: 'gender', 'дата народження': 'born', народження: 'born', born: 'born', 'дата смерті': 'died', смерть: 'died', died: 'died', титули: 'titles', титул: 'titles', походження: 'origin', біографія: 'bio', нотатки: 'notes' },
  state: { назва: 'name', 'альтернативні назви': 'altNames', 'тип держави': 'type', столиця: 'capital', статус: 'status', 'походження назви': 'nameOrigin', територія: 'territory', 'короткий опис': 'summary', 'дата заснування': 'fDate', засновано: 'fDate', 'форма правління': 'government', 'принцип передачі влади': 'succession', 'політичні інституції': 'institutions', 'адміністративний поділ': 'divisions', 'додаткові нотатки': 'notes' },
  dynasty: { 'інші назви': 'altNames', 'дата заснування': 'start', 'дата завершення': 'end', 'історія династії': 'history', нотатки: 'notes' },
  religion: { 'інші назви': 'altNames', засновник: 'founder', 'час виникнення': 'origin', божества: 'deities', вірування: 'beliefs', поширення: 'spread', нотатки: 'notes' },
  people: { 'інші назви': 'altNames', походження: 'origin', опис: 'desc', нотатки: 'notes' },
  event: { дата: 'dateStart', тип: 'type', 'історичний період': 'period', опис: 'desc', причини: 'causes', наслідки: 'effects', учасники: 'participants', нотатки: 'notes' },
  period: { 'інші назви': 'altNames', початок: 'start', кінець: 'end', опис: 'desc', нотатки: 'notes' },
  place: { 'інші назви': 'altNames', тип: 'type', опис: 'desc', нотатки: 'notes' },
  conflict: { 'інші назви': 'altNames', тип: 'type', початок: 'start', кінець: 'end', причини: 'causes', перебіг: 'course', підсумок: 'outcome', 'одна сторона': 'sideA', 'інша сторона': 'sideB', нотатки: 'notes' },
  org: { 'інші назви': 'altNames', тип: 'type', засновано: 'founded', опис: 'desc', нотатки: 'notes' },
  god: { 'інші імена': 'altNames', титули: 'titles', стать: 'gender', 'форма існування': 'form', 'сфера впливу': 'domain', символи: 'symbols', походження: 'origin', біографія: 'bio', нотатки: 'notes' },
  creature: { 'інші назви': 'altNames', тип: 'type', класифікація: 'classification', розумність: 'mind', 'тривалість життя': 'lifespan', походження: 'origin', зовнішність: 'look', здібності: 'abilities', слабкості: 'weaknesses', 'середовище проживання': 'habitat', 'географічне поширення': 'spread', історія: 'history', нотатки: 'notes' },
  artifact: { 'інші назви': 'altNames', тип: 'type', матеріал: 'material', 'час створення': 'start', походження: 'origin', 'магічні властивості': 'magic', здібності: 'abilities', 'обмеження та небезпеки': 'dangers', історія: 'history', нотатки: 'notes' },
  term: { 'інші написання': 'altNames', категорія: 'type', вимова: 'pronunciation', мова: 'lang', 'частина мови': 'pos', визначення: 'definition', 'походження слова': 'etymology', нотатки: 'notes' },
};
// Підписи, за якими посилання стають зв’язками.
const LINK_LABELS = ['батько', 'мати', 'з батьків', 'партнери', 'партнер', 'чоловік', 'дружина', 'діти', 'династія', 'держави', 'держава', 'засновник', 'представники', 'раса або народ', 'народ / раса', 'пов’язані записи', 'творець'];

const wikiNames = (s: string) => [...s.matchAll(/(?<!!)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim().split('/').pop()!.replace(/\.md$/, ''));
const plain = (s: string) => s.replace(/!\[\[[^\]]*\]\]/g, '').replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1');

export function parseNote(path: string, source: string): Parsed {
  let text = norm(source).replace(/^\uFEFF/, '');
  const front: Record<string, string> = {};
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const line of fm[1].split('\n')) { const m = line.match(/^([^:]+):\s*(.*)$/); if (m) front[m[1].trim().toLocaleLowerCase('uk')] = m[2].trim().replace(/^["']|["']$/g, ''); }
    text = text.slice(fm[0].length);
  }
  const h1 = text.match(/^# (.+)$/m);
  const title = plain(h1 ? h1[1].trim() : path.split('/').pop()!.replace(/\.md$/i, ''));
  if (h1) text = text.replace(h1[0], '');
  const kindFront = (front['tendaris-type'] || front['type'] || '') as Kind;
  const folder = path.toLocaleLowerCase('uk');
  const kind: Kind | '' = IMPORT_KINDS.includes(kindFront) ? kindFront
    : /персонаж|character/.test(folder) ? 'character' : /держав|state|kingdom/.test(folder) ? 'state' : /династ|dynast/.test(folder) ? 'dynasty'
      : /реліг|religion/.test(folder) ? 'religion' : /народ|race/.test(folder) ? 'people' : /поді|event/.test(folder) ? 'event' : /пантеон|божеств|pantheon/.test(folder) ? 'god'
        : /сутност|істот|creature|bestiar/.test(folder) ? 'creature' : /артефакт|artifact/.test(folder) ? 'artifact' : /термін|словник|term|glossar/.test(folder) ? 'term' : '';

  const fields: Record<string, string> = {};
  const links: Record<string, string[]> = {};
  const rest: string[] = [];
  const dates: string[] = [];
  const labels = kind ? LABELS[kind]! : {};
  const put = (label: string, value: string): boolean => {
    const key = label.trim().toLocaleLowerCase('uk').replace(/'/g, '’');
    const v = value.trim();
    if (!v) return true;
    if (/дата|народж|смерт|початок|кінець|born|died|date/.test(key)) dates.push(`${label.trim()}: ${plain(v)}`);
    const found = wikiNames(v);
    if (LINK_LABELS.includes(key) && found.length) { links[key] = [...(links[key] || []), ...found]; return true; }
    const field = labels[key];
    if (!field) return false;
    // Столицю порівнюємо за назвою, тож посилання [[…]] стає звичайним текстом.
    if (field === 'capital') { fields[field] = plain(v); return true; }
    fields[field] = fields[field] ? `${fields[field]}\n${v}` : v;
    return true;
  };
  for (const [k, v] of Object.entries(front)) if (!k.startsWith('tendaris') && k !== 'type') put(k, v);

  const lines = text.split('\n');
  // Власні нотатки програми знаємо точно: довгий текст триває до наступного відомого підпису, хоч би які заголовки були всередині.
  const own = !!front['tendaris-id'];
  const endsBlock = (line: string) => {
    if (!own) return /^(#{1,6}\s|\*\*[^*]+:\*\*)/.test(line);
    const label = line.match(/^\*\*([^*]{1,60}?):\*\*\s*$/)?.[1].trim().toLocaleLowerCase('uk').replace(/'/g, '’');
    if (label && (labels[label] || label === 'пов’язані записи' || label === 'історія володіння')) return true;
    return /^(## \d+\. |### .*\[\[)/.test(line);
  };
  for (let i = 0; i < lines.length; i++) {
    const inline = lines[i].match(/^\s*(?:[-*]\s+)?\*\*([^*]{1,60}?):?\*\*:?\s*(.*)$/) || lines[i].match(/^\s*(?:[-*]\s+)?([\p{L}’' /]{2,40}):\s+(.+)$/u);
    const heading = lines[i].match(/^(#{2,6})\s+(.+)$/);
    if (heading && labels[heading[2].trim().toLocaleLowerCase('uk')]) {
      const block: string[] = [];
      while (i + 1 < lines.length && !/^#{1,6}\s/.test(lines[i + 1])) block.push(lines[++i]);
      put(heading[2], block.join('\n'));
      continue;
    }
    if (inline) {
      let value = inline[2];
      const bullet = /^\s*[-*]\s/.test(lines[i]);
      // Значення може тривати: з відступом під пунктом списку або абзацом нижче.
      if (bullet) while (i + 1 < lines.length && /^ {2,}\S/.test(lines[i + 1])) value += `\n${lines[++i].slice(2)}`;
      else if (!value.trim()) {
        const block: string[] = [];
        while (i + 1 < lines.length && !endsBlock(lines[i + 1])) block.push(lines[++i]);
        value = block.join('\n');
      }
      if (put(inline[1], value)) continue;
      rest.push(`**${inline[1]}:** ${value}`.trim());
      continue;
    }
    if (/^#{2,6}\s+\d+\.\s/.test(lines[i]) && (lines[i + 1] ?? '').trim() === '') continue;
    rest.push(lines[i]);
  }
  return { path, title, id: front['tendaris-id'] || '', kind, fields, links, dates, wiki: [...new Set(wikiNames(source))], text: rest.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

const lower = (s: string) => s.trim().toLocaleLowerCase('uk');
export function findByName(name: string, kind?: Kind): Entity | null {
  const n = lower(name);
  for (const k of kind ? [kind] : IMPORT_KINDS) {
    const hit = list(k).find((e) => lower(nameOf(e)) === n || String(e.altNames || e.nicknames || '').split(/[,;\n]/).some((a) => lower(a) === n));
    if (hit) return hit;
  }
  return null;
}
export const matchExisting = (p: Parsed, kind: Kind) => {
  const byId = get(p.id);
  return byId && byId.kind === kind ? byId : findByName(p.title, kind);
};

export interface Choice { note: Parsed; kind: Kind | ''; action: 'create' | 'fill' | 'replace' | 'skip' }

export async function importNotes(choices: Choice[]) {
  await flush();
  await backend.snapshotCreate('before-obsidian-import');
  const attachments = new Set(await backend.attachIds());
  const done: { c: Choice; id: string }[] = [];
  let created = 0, updated = 0;
  for (const c of choices) {
    if (c.action === 'skip' || !c.kind) continue;
    const titleField = c.kind === 'event' ? 'title' : 'name';
    const data: Record<string, string> = { ...c.note.fields };
    delete data.name;
    for (const k of Object.keys(data)) data[k] = data[k].trim();
    const textField = TEXT_FIELD[c.kind]!;
    const extra = c.note.text;
    const existing = c.action === 'create' ? null : matchExisting(c.note, c.kind);
    // Нерозпізнаний текст не губимо; у нотатках, створених програмою, це лише службові заголовки.
    if (extra && !c.note.id) data[textField] = [data[textField], extra].filter(Boolean).join('\n\n');
    for (const k of Object.keys(data)) data[k] = fromObsidian(data[k], attachments);
    if (existing) {
      const changes: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) if (v && (c.action === 'replace' || !String(existing[k] || '').trim())) changes[k] = v;
      if (Object.keys(changes).length) { patch(existing.id, changes); updated++; }
      done.push({ c, id: existing.id });
    } else {
      done.push({ c, id: create(c.kind, { ...data, [titleField]: c.note.title }) });
      created++;
    }
  }
  // Другий прохід: посилання між імпортованими та наявними записами.
  let linked = 0;
  for (const { c, id } of done) {
    const me = get(id)!;
    if (me.kind === 'state' && c.note.fields.capital) {
      const city = matchCapital(me, c.note.fields.capital.trim());
      if (city && city.id !== me.capitalId && (!me.capitalId || c.action === 'replace')) { setCapital(id, city.id); linked++; }
    }
    const add = (e: Entity, field: string, other: string) => { if (!e[field].includes(other)) { patch(e.id, { [field]: [...get(e.id)![field], other] }); linked++; } };
    for (const [label, names] of Object.entries(c.note.links)) {
      for (const name of names) {
        const person = () => findByName(name, 'character');
        if (label === 'пов’язані записи') {
          const other = findByName(name);
          if (other && other.id !== id && !relatedTo(id).some((r) => r.other.id === other.id) && relate(id, other.id)) linked++;
          continue;
        }
        if (label === 'творець') {
          const maker = me.kind === 'artifact' ? findByName(name) : null;
          if (maker) add(me, 'creatorIds', maker.id);
          continue;
        }
        if (me.kind === 'character' && ['батько', 'мати', 'з батьків'].includes(label)) {
          const p = person();
          if (p && !familyOf(id).parents.some((x) => x.other?.id === p.id) && !addParent(id, p.id, label === 'батько' ? 'Батько' : label === 'мати' ? 'Мати' : '')) linked++;
        } else if (me.kind === 'character' && label === 'діти') {
          const p = person();
          if (p && !familyOf(id).children.some((x) => x.other?.id === p.id) && !addParent(p.id, id, me.gender === 'Чоловік' ? 'Батько' : me.gender === 'Жінка' ? 'Мати' : '')) linked++;
        } else if (me.kind === 'character' && ['партнери', 'партнер', 'чоловік', 'дружина'].includes(label)) {
          const p = person();
          if (p && !familyOf(id).partners.some((x) => x.other?.id === p.id) && !addPartner(id, p.id)) linked++;
        } else if (label === 'династія' && me.kind === 'character') {
          const d = findByName(name, 'dynasty');
          if (d) add(d, 'memberIds', id);
        } else if (label === 'представники' && me.kind === 'dynasty') {
          const p = person();
          if (p) add(me, 'memberIds', p.id);
        } else if (label === 'засновник' && me.kind === 'religion') {
          const p = findByName(name, 'character') || findByName(name, 'god');
          if (p) add(me, 'founderIds', p.id);
        } else if (label === 'засновник' && me.kind === 'state') {
          const p = person();
          if (p) add(me, 'fFounderIds', p.id);
        } else if (label === 'засновник' && me.kind === 'dynasty') {
          const p = person();
          if (p && !get(id)!.founderId) { patch(id, { founderId: p.id }); linked++; }
        } else if (['держави', 'держава'].includes(label)) {
          const s = findByName(name, 'state');
          if (s && me.kind === 'event') { if (!get(id)!.stateId) { patch(id, { stateId: s.id }); linked++; } }
          else if (s && me.kind === 'place') { if (!ownerIds(id).includes(s.id)) { hold(id, s.id); linked++; } }
          else if (s && Array.isArray(me.stateIds)) add(me, 'stateIds', s.id);
        } else if (['раса або народ', 'народ / раса'].includes(label) && Array.isArray(me.peopleIds)) {
          const p = findByName(name, 'people');
          if (p) add(me, 'peopleIds', p.id);
        }
      }
    }
  }
  // Періоди, сторони війни, божества: у нотатці це посилання, тож і в програмі мають бути посиланнями.
  linked += adoptTexts(done.map((d) => get(d.id)!).filter(Boolean));
  await flush();
  return { created, updated, linked };
}
