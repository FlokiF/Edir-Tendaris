// Формування Markdown для Obsidian. Виводяться лише заповнені дані.
import { toObsidian, type NoteImage } from './noteImages';
import { get, list, alive, nameOf, project } from './store';
import { familyOf, parentRole } from './kin';
import { siblingInfo } from './siblings';
import { ownerIds, placeIdsOf, holdingsOfPlace, capitalOf } from './geo';
import { parseYear } from './dates';
import { linkDef, linkedIds, periodOf, statesIn } from './textLinks';
import { CARD_KINDS, type Entity, type Kind } from './model';
import { relatedTo, journeyOf, ownerName } from './relations';
import { active, attitudes, ABOUT, moodWord, otherSide, pactsOf, politicalHistory, roleIn, rulerOf, signed, typeOf } from './politics';
import { byLevel, formOf, seatsOfGod, type Level } from './pantheon';

export const EXPORT_KINDS = CARD_KINDS;
export const FOLDERS: Partial<Record<Kind, string>> = {
  state: 'Держави', character: 'Персонажі', dynasty: 'Династії', religion: 'Релігії', people: 'Народи', event: 'Події',
  period: 'Періоди', place: 'Географія', conflict: 'Війни', org: 'Організації', record: 'Інше',
  god: 'Пантеон', creature: 'Сутності', artifact: 'Артефакти', term: 'Термінологія',
};

export const safeName = (s: string) => (s || '').replace(/[\[\]#^|\\/:*?"<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 90).trim();

/** Унікальна назва нотатки для кожної сутності. */
export function noteNames(): Record<string, string> {
  const map: Record<string, string> = {}, used = new Set<string>();
  EXPORT_KINDS.forEach((kind) => list(kind).forEach((e) => {
    const base = safeName(nameOf(e)) || 'Без назви';
    let n = base, i = 2;
    while (used.has(n.toLocaleLowerCase('uk'))) n = `${base} (${i++})`;
    used.add(n.toLocaleLowerCase('uk'));
    map[e.id] = n;
  }));
  return map;
}

const eventsSorted = () => [...list('event')].sort((a, b) => a.order - b.order || a.c - b.c);
const dateOf = (e: Entity) => [e.dateStart?.trim(), e.dateEnd?.trim()].filter(Boolean).join(' — ');

function writer(names: Record<string, string>) {
  const link = (e: Entity) => {
    const shown = nameOf(e).replace(/[\[\]|\n]/g, ' ');
    return names[e.id] === shown ? `[[${names[e.id]}]]` : `[[${names[e.id]}|${shown}]]`;
  };
  const links = (ids: string[]) => alive(ids || []).map(link).join(', ');
  const has = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
  const item = (label: string, value: unknown) => (has(value) ? `- **${label}:** ${value.trim().replace(/\n/g, '\n  ')}` : '');
  const block = (label: string, value: unknown) => (has(value) ? `**${label}:**\n\n${value.trim()}` : '');
  const join = (parts: string[], sep = '\n') => parts.filter(Boolean).join(sep);
  // Спершу список коротких пунктів, потім довгі тексти окремими абзацами.
  const body = (items: string[], blocks: string[] = []) => join([join(items), ...blocks], '\n\n');
  const sub = (title: string, text: string) => (text ? `### ${title}\n\n${text}` : `### ${title}`);
  return { link, links, has, item, block, join, body, sub };
}
type W = ReturnType<typeof writer>;

/** Посилання разом із тим, що лишилося текстом. */
const both = (e: Entity, text: string, w: W) => [w.links(linkedIds(e, linkDef(e.kind, text))), String(e[text] || '').trim()].filter(Boolean).join(', ');
const period = (e: Entity, w: W) => { const p = get(e.kind === 'state' ? e.fPeriodId : e.periodId); return p ? w.link(p) : periodOf(e); };

const siblingsText = (id: string, w: W) => familyOf(id).siblings.filter((s) => s.other).map((s) => {
  const info = siblingInfo(id, s.other!.id);
  const about = [info.nature.toLocaleLowerCase('uk'), info.twin ? 'близнюки' : ''].filter(Boolean).join(', ');
  return w.link(s.other!) + (about ? ` (${about})` : '');
}).join(', ');

function characterBody(c: Entity, w: W) {
  const f = familyOf(c.id);
  const who = (e: Entity | null) => (e ? w.link(e) : 'невідомий');
  const tail = (...xs: string[]) => { const t = xs.filter(Boolean).join(', '); return t ? ` (${t})` : ''; };
  const parents = (role: string) => f.parents.filter((p) => parentRole(p.rec!) === role).map((p) => who(p.other) + tail(p.rec!.nature, p.rec!.legit)).join(', ');
  const dyns = list('dynasty').filter((d) => d.memberIds.includes(c.id) || d.founderId === c.id);
  const reigns = list('reign').filter((r) => r.characterId === c.id && get(r.dynastyId))
    .map((r) => `${r.role} (${w.link(get(r.dynastyId)!)})${[r.start, r.end].filter(Boolean).length ? `, ${[r.start, r.end].filter(Boolean).join(' — ')}` : ''}`).join('; ');
  const other = (c.relations as any[]).map((r) => { const t = get(r.target); return [r.type, t && w.link(t)].filter(Boolean).join(': '); }).filter(Boolean).join('; ');
  const events = eventsSorted().filter((e) => e.characterIds.includes(c.id));
  return w.body([
    w.item('Прізвища та інші імена', c.nicknames), w.item('Стать', c.gender), w.item('Дата народження', c.born), w.item('Дата смерті', c.died),
    w.item('Раса або народ', w.links(c.peopleIds)), w.item('Титули', c.titles), w.item('Держави', w.links(c.stateIds)), w.item('Місця', w.links(c.placeIds)),
    w.item('Династія', dyns.map(w.link).join(', ')), w.item('Правління', reigns),
    w.item('Батько', parents('Батько')), w.item('Мати', parents('Мати')), w.item('З батьків', parents('')),
    w.item('Партнери', f.partners.map((p) => who(p.other) + tail(p.rec!.nature, p.rec!.start && `з ${p.rec!.start}`, p.rec!.end && `до ${p.rec!.end}`, p.rec!.ended)).join('; ')),
    w.item('Діти', f.children.map((p) => who(p.other) + tail(p.rec!.nature, p.rec!.legit)).join(', ')),
    w.item('Брати та сестри', siblingsText(c.id, w)),
    w.item('Інші зв’язки', other),
    w.item('Події', events.map((e) => [dateOf(e), w.link(e)].filter(Boolean).join(' — ')).join('; ')),
  ], [w.block('Походження', c.origin), w.block('Біографія', c.bio), w.block('Нотатки', c.notes)]);
}

function dynastyBody(d: Entity, w: W) {
  const founder = get(d.founderId);
  const ruling = list('state').filter((s) => s.dynastyIds.includes(d.id)).map((s) => s.id);
  const reigns = list('reign').filter((r) => r.dynastyId === d.id && get(r.characterId)).sort((a, b) => a.order - b.order)
    .map((r, i) => `${i + 1}. ${w.link(get(r.characterId)!)} — ${[r.role, r.title, [r.start, r.end].filter(Boolean).join(' — ')].filter(Boolean).join(', ')}`).join('\n');
  const parent = get(d.parentId), next = get(d.successorId);
  return w.body([
    w.item('Інші назви', d.altNames), w.item('Засновник', founder ? w.link(founder) : ''), w.item('Дата заснування', d.start), w.item('Дата завершення', d.end),
    w.item('Представники', w.links(d.memberIds)), w.item('Держави', w.links([...new Set<string>([...d.stateIds, ...ruling])])),
    w.item('Побічна лінія династії', parent ? w.link(parent) : ''), w.item('Бічні лінії', list('dynasty').filter((x) => x.parentId === d.id).map(w.link).join(', ')),
    w.item('Влада перейшла до', next ? w.link(next) : ''), w.item('Чому припинилася лінія', d.endReason),
  ], [reigns ? `**Порядок правління:**\n\n${reigns}` : '', w.block('Історія династії', d.history), w.block('Нотатки', d.notes)]);
}

function religionBody(r: Entity, w: W, onlyState?: Entity) {
  const per = list('state').filter((s) => !onlyState || s.id === onlyState.id)
    .flatMap((s) => (s.religions as any[]).filter((x) => x.id === r.id).map((x) => ({ s, x })));
  const local = onlyState ? per[0]?.x : null;
  return w.body([
    w.item('Інші назви', r.altNames), w.item('Статус', local?.status), w.item('Засновник', both(r, 'founder', w)), w.item('Час виникнення', r.origin),
    !onlyState && per.length ? w.item('Держави', per.map((p) => w.link(p.s)).join(', ')) : '',
  ], [
    w.block('Божества', onlyState ? both(r, 'deities', w) : r.deities), w.block('Вірування', r.beliefs), w.block('Поширення', r.spread), w.block('Вплив на державу', local?.influence),
    ...(onlyState ? [] : per.map((p) => w.body([w.item(`Статус у ${w.link(p.s)}`, p.x.status)], [w.block(`Вплив на ${nameOf(p.s)}`, p.x.influence)]))),
    w.block('Нотатки', r.notes),
  ]);
}

function eventBody(e: Entity, w: W, context?: Entity) {
  const owner = get(e.stateId);
  return w.body([
    w.item('Дата', context ? '' : dateOf(e)), w.item('Тип', e.type), w.item('Історичний період', period(e, w)),
    w.item(context ? 'Подія держави' : 'Держава', owner && owner.id !== context?.id ? w.link(owner) : ''),
    w.item('Пов’язані персонажі', w.links(e.characterIds)), w.item('Пов’язані держави', w.links(e.stateIds.filter((x: string) => x !== context?.id))),
    w.item('Пов’язані династії', w.links(e.dynastyIds)), w.item('Місця', w.links(e.placeIds)), w.item('Війни та конфлікти', w.links(e.conflictIds)),
    w.item('Організації', w.links(e.orgIds)),
  ], [w.block('Опис', e.desc), w.block('Причини', e.causes), w.block('Наслідки', e.effects), w.block('Учасники', e.participants), w.block('Нотатки', e.notes)]);
}

/** Відносини, ставлення знаті й політична історія. Порожньо, якщо нічого не записано: старі нотатки не міняються. */
function politicsBody(s: Entity, w: W): string {
  const all = pactsOf(s.id), moods = attitudes(s.id), ruler = s.rulerId ? rulerOf(s) : null;
  const history = politicalHistory(s.id).filter((h) => h.act !== 'event');
  const row = (p: Entity) => { const role = roleIn(p, s.id); return `- **${typeOf(p.type).name}:** ${w.link(otherSide(p, s.id))}${role ? ` (${nameOf(s)} — ${role})` : ''}${[p.start, p.end].some(Boolean) ? `, ${[p.start, p.end].filter(Boolean).join(' — ')}` : ''}${p.reason.trim() ? `\n  ${p.reason.trim().replace(/\n/g, '\n  ')}` : ''}`; };
  return w.join([
    ruler ? w.item('Нинішній правитель', w.link(ruler.person)) : '',
    all.some(active) ? `### Чинні відносини\n\n${all.filter(active).map(row).join('\n')}` : '',
    all.some((p) => !active(p)) ? `### Завершені відносини\n\n${all.filter((p) => !active(p)).map(row).join('\n')}` : '',
    moods.length ? `### Ставлення знаті\n\n${moods.map((m) => `- **${m.subject ? w.link(m.subject) : 'Знать загалом'}** ${ABOUT.find(([k]) => k === m.about)![1]}: ${signed(m.value)}, ${moodWord(m.value)}`).join('\n')}` : '',
    history.length ? `### Політичні події\n\n${history.map((h) => `- ${h.date ? `${h.date} — ` : ''}${h.text}${h.states.filter((x) => x.id !== s.id).length ? `: ${h.states.filter((x) => x.id !== s.id).map(w.link).join(', ')}` : ''}${h.reason.trim() ? `. ${h.reason.trim().replace(/\n/g, ' ')}` : ''}`).join('\n')}` : '',
  ], '\n\n');
}
const seatText = (g: Entity) => seatsOfGod(g.id).map((s) => { const p = get(s.pantheonId)!, i = byLevel(p).findIndex((r) => r.some((x) => x.id === s.id)); return `${nameOf(p)} (${formOf(p.form).name.toLocaleLowerCase('uk')}): ${[(p.levels as Level[])[i]?.name, s.title.trim()].filter(Boolean).join(', ')}`; }).join('; ');

const liveLinks = () => list('link').filter((l) => get(l.from) && get(l.to));

function stateBody(s: Entity, w: W, details: boolean) {
  const events = eventsSorted().filter((e) => e.stateId === s.id || e.stateIds.includes(s.id));
  const links = liveLinks();
  const preds = links.filter((l) => l.to === s.id), succs = links.filter((l) => l.from === s.id);
  const dyns = alive([...new Set<string>([...s.dynastyIds, ...list('dynasty').filter((d) => d.stateIds.includes(s.id)).map((d) => d.id), ...events.flatMap((e) => e.dynastyIds)])]);
  const chars = alive([...new Set<string>([
    ...list('character').filter((c) => c.stateIds.includes(s.id)).map((c) => c.id), ...s.fFounderIds,
    ...events.flatMap((e) => e.characterIds), ...dyns.flatMap((d) => [d.founderId, ...d.memberIds]),
  ].filter(Boolean))]);
  const religions = alive([...new Set<string>([...s.religions.map((r: any) => r.id), ...s.fReligionIds])]);
  const linkText = (l: Entity, other: string) => {
    const head = `- ${w.link(get(other)!)} — ${[l.type, l.date].filter(Boolean).join(', ')}`;
    const rest = w.join([w.item('Причина', l.reason), w.item('Територіальне походження', l.territory), w.item('Нотатки', l.notes)]);
    return rest ? `${head}\n${rest.replace(/^/gm, '  ')}` : head;
  };
  const sections: [string, string][] = [
    ['Загальна інформація', w.body([
      w.item('Назва', s.name), w.item('Альтернативні назви', s.altNames), w.item('Тип держави', s.type), w.item('Народ / раса', w.links(s.peopleIds)),
      w.item('Столиця', capitalOf(s) ? w.link(capitalOf(s)!) : s.capital), w.item('Статус', s.status),
    ], [w.block('Походження назви', s.nameOrigin), w.block('Територія', s.territory), w.block('Короткий опис', s.summary)])],
    ['Заснування', w.body([
      w.item('Дата', s.fDate), w.item('Історичний період', period(s, w)), w.item('Засновник', [s.fFounders.trim(), w.links(s.fFounderIds)].filter(Boolean).join(', ')),
      w.item('Початкова релігія', w.links(s.fReligionIds)),
    ], [
      w.block('Походження засновників', s.fOrigin), w.block('Причини', s.fReason), w.block('Обставини', s.fCircumstances),
      w.block('Початкові території', s.fTerritories), w.block('Початковий політичний устрій', s.fSystem), w.block('Додатковий опис', s.fNotes),
    ])],
    ['Політична структура', w.body([w.item('Форма правління', s.government), w.item('Правляча династія', w.links(s.dynastyIds))], [
      w.block('Принцип передачі влади', s.succession), w.block('Політичні інституції', s.institutions),
      w.block('Адміністративний поділ', s.divisions), w.block('Важливі політичні особливості', s.polFeatures),
    ])],
    ['Політика', politicsBody(s, w)],
    ['Релігія', w.join(religions.map((r) => w.sub(w.link(r), religionBody(r, w, s))), '\n\n')],
    ['Історичний опис', s.history.trim()],
    ['Історична хронологія', w.join(events.map((e) => w.sub([dateOf(e), nameOf(e)].filter(Boolean).join(' — ').replace(/\n/g, ' '),
      w.join([details ? '' : `Нотатка події: ${w.link(e)}`, eventBody(e, w, s)], '\n\n'))), '\n\n')],
    ['Історичні гілки', w.join([
      preds.length ? `### Держави-попередники\n\n${preds.map((l) => linkText(l, l.from)).join('\n')}` : '',
      succs.length ? `### Держави-наступники\n\n${succs.map((l) => linkText(l, l.to)).join('\n')}` : '',
    ], '\n\n')],
    ['Персонажі', details ? w.join(chars.map((c) => w.sub(w.link(c), characterBody(c, w))), '\n\n') : w.join(chars.map((c) => `- ${w.link(c)}`))],
    ['Династії', details ? w.join(dyns.map((d) => w.sub(w.link(d), dynastyBody(d, w))), '\n\n') : w.join(dyns.map((d) => `- ${w.link(d)}`))],
    ['Географія', w.join(alive(placeIdsOf(s.id)).map((p) => `- ${w.link(p)}${p.type ? ` — ${p.type}` : ''}`))],
    ['Додаткові нотатки', s.notes.trim()],
  ];
  return sections.filter(([, t]) => t).map(([title, text], i) => `## ${i + 1}. ${title}\n\n${text}`).join('\n\n');
}

/** Текст однієї нотатки. details — розгорнути пов’язані записи всередині (для окремого файлу). */
export function entityMarkdown(e: Entity, names = noteNames(), details = true): string {
  return entityNote(e, names, details).text;
}
/** Текст нотатки та зображення, на які вона посилається. */
export function entityNote(e: Entity, names = noteNames(), details = true): { text: string; images: NoteImage[] } {
  const w = writer(names);
  let body = '';
  switch (e.kind) {
    case 'state': body = stateBody(e, w, details); break;
    case 'character': body = characterBody(e, w); break;
    case 'dynasty': body = dynastyBody(e, w); break;
    case 'religion': body = religionBody(e, w); break;
    case 'event': body = eventBody(e, w); break;
    case 'people': body = w.body([w.item('Інші назви', e.altNames), w.item('Держави', list('state').filter((s) => s.peopleIds.includes(e.id)).map(w.link).join(', '))],
      [w.block('Походження', e.origin), w.block('Опис', e.desc), w.block('Нотатки', e.notes)]); break;
    case 'period': body = w.body([w.item('Інші назви', e.altNames), w.item('Початок', e.start), w.item('Кінець', e.end), w.item('Держави', w.links(e.stateIds)), w.item('Місця', w.links(e.placeIds))],
      [w.block('Опис', e.desc), w.block('Нотатки', e.notes)]); break;
    case 'place': { const up = get(e.parentId); body = w.body([w.item('Інші назви', e.altNames), w.item('Тип', e.type), w.item('Входить до', up ? w.link(up) : ''),
      w.item('Містить', list('place').filter((p) => p.parentId === e.id).map(w.link).join(', ')), w.item('Держави', w.links(ownerIds(e.id))),
      w.item('Раніше належало', w.links([...new Set<string>(holdingsOfPlace(e.id).filter((h) => h.ended).map((h) => h.stateId))]))],
      [w.block('Опис', e.desc), w.block('Нотатки', e.notes)]); break; }
    case 'conflict': body = w.body([w.item('Інші назви', e.altNames), w.item('Тип', e.type), w.item('Початок', e.start), w.item('Кінець', e.end),
      w.item('Держави', w.links(statesIn(e))), w.item('Персонажі', w.links(e.characterIds)), w.item('Місця', w.links(e.placeIds))],
      [w.block('Одна сторона', both(e, 'sideA', w)), w.block('Інша сторона', both(e, 'sideB', w)), w.block('Причини', e.causes), w.block('Перебіг', e.course), w.block('Підсумок', e.outcome), w.block('Нотатки', e.notes)]); break;
    case 'org': body = w.body([w.item('Інші назви', e.altNames), w.item('Тип', e.type), w.item('Засновано', e.founded), w.item('Припинила існування', e.dissolved),
      w.item('Очільники', w.links(e.leaderIds)), w.item('Члени', w.links(e.memberIds)), w.item('Держави', w.links(e.stateIds)), w.item('Місця', w.links(e.placeIds))],
      [w.block('Опис', e.desc), w.block('Нотатки', e.notes)]); break;
    case 'god': { const f = familyOf(e.id); const kinNames = (xs: { other: Entity | null }[]) => xs.map((x) => (x.other ? w.link(x.other) : 'невідомий')).join(', ');
      body = w.body([w.item('Інші імена', e.altNames), w.item('Титули', e.titles), w.item('Стать', e.gender), w.item('Форма існування', e.form), w.item('Сфера впливу', e.domain),
        w.item('Символи', e.symbols), w.item('Батьки', kinNames(f.parents)), w.item('Партнери', kinNames(f.partners)), w.item('Діти', kinNames(f.children)), w.item('Брати та сестри', siblingsText(e.id, w)), w.item('Місце в пантеоні', seatText(e))],
      [w.block('Походження', e.origin), w.block('Біографія', e.bio), w.block('Нотатки', e.notes)]); break; }
    case 'creature': body = w.body([w.item('Інші назви', e.altNames), w.item('Тип', e.type), w.item('Класифікація', e.classification), w.item('Розумність', e.mind), w.item('Тривалість життя', e.lifespan)],
      [w.block('Походження', e.origin), w.block('Зовнішність', e.look), w.block('Здібності', e.abilities), w.block('Слабкості', e.weaknesses), w.block('Середовище проживання', e.habitat),
        w.block('Географічне поширення', e.spread), w.block('Історія', e.history), w.block('Нотатки', e.notes)]); break;
    case 'artifact': {
      const path = journeyOf(e.id).map((p, i) => `${i + 1}. ${[get(p.ownerId) ? w.link(get(p.ownerId)!) : ownerName(p) || 'невідомий власник', get(p.placeId) && w.link(get(p.placeId)!), [p.start, p.end].filter(Boolean).join(' — '), p.how].filter(Boolean).join(', ')}`).join('\n');
      body = w.body([w.item('Інші назви', e.altNames), w.item('Тип', e.type), w.item('Матеріал', e.material), w.item('Час створення', e.start), w.item('Творець', w.links(e.creatorIds)),
        w.item('Місце створення', w.links([e.originPlaceId])), w.item('Де зараз', [w.links([e.placeId]), e.whereabouts.trim()].filter(Boolean).join(', '))],
      [path ? `**Історія володіння:**\n\n${path}` : '', w.block('Походження', e.origin), w.block('Магічні властивості', e.magic), w.block('Здібності', e.abilities),
        w.block('Обмеження та небезпеки', e.dangers), w.block('Історія', e.history), w.block('Нотатки', e.notes)]);
      break;
    }
    case 'term': body = w.body([w.item('Інші написання', e.altNames), w.item('Категорія', e.type), w.item('Вимова', e.pronunciation), w.item('Мова', e.lang), w.item('Частина мови', e.pos)],
      [w.block('Визначення', e.definition), w.block('Походження слова', e.etymology), w.block('Нотатки', e.notes)]); break;
    case 'record': {
      const cat = get(e.categoryId);
      const defs = (cat?.fields || []) as { id: string; label: string; long: boolean }[];
      body = w.body([w.item('Категорія', cat ? nameOf(cat) : ''), w.item('Інші назви', e.altNames), ...defs.filter((d) => !d.long).map((d) => w.item(d.label, e.values[d.id])), w.item('Пов’язане', w.links(e.refIds))],
        [...defs.filter((d) => d.long).map((d) => w.block(d.label, e.values[d.id])), w.block('Нотатки', e.notes)]);
      break;
    }
  }
  // Розділ з'являється лише там, де є зв'язки, тож нотатки, записані раніше, не змінюються.
  const related = relatedTo(e.id);
  if (related.length) body += `\n\n**Пов’язані записи:**\n\n${related.map(({ rel, other }) => `- ${w.link(other)}${rel.label ? ` — ${rel.label}` : ''}`).join('\n')}`;
  return toObsidian(`# ${nameOf(e).replace(/\n/g, ' ')}\n\n${body}`.trimEnd() + '\n', names);
}

export interface Note { id: string; path: string; text: string; images: NoteImage[] }
export type Scope = { type: 'one'; id: string } | { type: 'kind'; kind: Kind } | { type: 'all' };

/** Набір файлів зі структурою папок; кожна нотатка позначена id, щоб її можна було впізнати при імпорті. */
export function buildNotes(scope: Scope): Note[] {
  const names = noteNames();
  let items: Entity[];
  if (scope.type === 'all') items = EXPORT_KINDS.flatMap((k) => list(k));
  else if (scope.type === 'kind') items = list(scope.kind);
  else {
    const one = get(scope.id);
    items = one ? [one] : [];
  }
  return items.map((e) => {
    const note = entityNote(e, names, false);
    return {
      id: e.id,
      path: `${FOLDERS[e.kind]}/${names[e.id]}.md`,
      text: `---\ntendaris-id: ${e.id}\ntendaris-type: ${e.kind}\n---\n\n${note.text}`,
      images: note.images,
    };
  });
}
export const sortedByYear = (items: Entity[]) => [...items].sort((a, b) => (parseYear(a.dateStart, project()?.eras, a.sortYear) ?? 0) - (parseYear(b.dateStart, project()?.eras, b.sortYear) ?? 0));
