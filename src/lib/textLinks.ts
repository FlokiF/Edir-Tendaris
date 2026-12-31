// Назви, вписані текстом, і посилання на справжні записи. Правило просте: якщо для чогось є власний розділ,
// інші розділи посилаються на запис, а не зберігають копію назви. Тут — перехід зі старого тексту й підказки для форм.
import { get, list, patch, create, nameOf, alive, canEdit, type Entity, type Kind } from './store';
import { TEXT_LINKS, type TextLink } from './model';
import { plainText } from './richtext';
import { relate, relatedTo } from './relations';

const low = (s: string) => s.trim().toLocaleLowerCase('uk').replace(/['ʼ`]/g, '’');
export const linkDef = (kind: Kind, text: string): TextLink => TEXT_LINKS.find((t) => t.kind === kind && t.text === text)!;

/** Окремі назви з тексту. Порожньо, якщо це не перелік, а розповідь: її не розбираємо. */
export function namesIn(text: string): string[] {
  const raw = String(text || '').replace(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g, '$1');
  const plain = raw.includes('](') || /[*_~`#>]/.test(raw) ? plainText(raw) : raw;
  const parts = plain.split(/[,;\n]/).map((s) => s.trim().replace(/^[-•]\s*/, '').replace(/\.$/, '')).filter(Boolean);
  return parts.every((p) => p.length <= 60 && p.split(/\s+/).length <= 6) ? [...new Set(parts)] : [];
}
/** Єдиний запис із такою назвою; якщо їх кілька — вирішує людина. */
export function onlyMatch(name: string, targets: Kind[]): Entity | null {
  const wanted = low(name);
  const hits = targets.flatMap((k) => list(k)).filter((e) => low(nameOf(e)) === wanted || String(e.altNames || e.nicknames || '').split(/[,;\n]/).some((a) => a.trim() && low(a) === wanted));
  return hits.length === 1 ? hits[0] : null;
}

export function linkedIds(e: Entity, t: TextLink): string[] {
  if (t.rel) return relatedTo(e.id, t.targets).map((x) => x.other.id);
  return (t.many ? (e[t.field!] as string[]) : [e[t.field!] as string]).filter((id) => get(id));
}
export function link(id: string, t: TextLink, target: string) {
  const e = get(id);
  if (!e) return;
  if (t.rel) relate(id, target);
  else if (!t.many) patch(id, { [t.field!]: target });
  else if (!(e[t.field!] as string[]).includes(target)) patch(id, { [t.field!]: [...e[t.field!], target] });
}
/** Прибрати назву з тексту: вона вже стала посиланням. Решта тексту не змінюється. */
export function dropName(id: string, t: TextLink, name: string) {
  const e = get(id);
  if (!e) return;
  const left = namesIn(e[t.text]).filter((n) => n !== name);
  patch(id, { [t.text]: left.join(', ') });
}
/** Назва з тексту стає посиланням: на наявний запис або на щойно створений. Без target створює перший із можливих видів, тож для кількох видів спершу питають людину. */
export function promote(id: string, t: TextLink, name: string, target = ''): string {
  const to = target || onlyMatch(name, t.targets)?.id || create(t.targets[0], { name });
  if (!to) return '';
  link(id, t, to);
  dropName(id, t, name);
  return to;
}

/**
 * Перехід на 1.7.0. Текст стає посиланнями лише тоді, коли КОЖНА назва в ньому однозначно відповідає одному запису:
 * тоді нічого не губиться. Решта лишається текстом, і форма пропонує зіставити її вручну.
 */
export function adoptTexts(only?: Entity[]): number {
  let n = 0;
  for (const t of TEXT_LINKS) {
    for (const e of only ? only.filter((x) => x.kind === t.kind) : list(t.kind)) {
      const names = namesIn(e[t.text]);
      if (!names.length || (!t.many && (names.length > 1 || linkedIds(e, t).length))) continue;
      const hits = names.map((name) => onlyMatch(name, t.targets));
      if (hits.some((h) => !h)) continue;
      for (const h of hits) link(e.id, t, h!.id);
      patch(e.id, { [t.text]: '' });
      n += hits.length;
    }
  }
  return n;
}
/** «Пов’язані записи» власних категорій стають звичайними зв'язками: їх видно з обох боків. */
export function adoptRefs(): number {
  if (!canEdit()) return 0;
  let n = 0;
  for (const x of list('record')) {
    const ids = x.refIds as string[];
    if (!ids.length) continue;
    // Запис у кошику чи ще не отриманий обміном лишаємо, поки він не з'явиться.
    const ready = ids.filter((id) => relate(x.id, id));
    if (!ready.length) continue;
    patch(x.id, { refIds: ids.filter((id) => !ready.includes(id)) });
    n += ready.length;
  }
  return n;
}

/* ---------- Читання: одне місце для всіх розділів ---------- */
/** Назва періоду: із запису, а якщо його немає — з тексту. */
export const periodOf = (e: Entity): string => { const p = get(e.kind === 'state' ? e.fPeriodId : e.periodId); return p ? nameOf(p) : String((e.kind === 'state' ? e.fPeriod : e.period) || '').trim(); };
export const sideOf = (c: Entity, side: 'A' | 'B'): Entity[] => alive(c[`side${side}Ids`] as string[]);
/** Держави, причетні до запису. У конфлікті це і сторони, і решта вказаних держав. */
export function statesIn(e: Entity): string[] {
  const own = (e.stateIds as string[] | undefined) || [];
  if (e.kind !== 'conflict') return own;
  return [...new Set([...own, ...sideOf(e, 'A'), ...sideOf(e, 'B')].map((x) => (typeof x === 'string' ? x : x.kind === 'state' ? x.id : '')).filter(Boolean))];
}
/** З ким воює держава в цьому конфлікті. Якщо сторін не вказано — усі інші держави. */
export function opponents(c: Entity, stateId: string): Entity[] {
  const states = (s: 'A' | 'B') => sideOf(c, s).filter((x) => x.kind === 'state');
  const a = states('A'), b = states('B');
  if (a.some((x) => x.id === stateId)) return b;
  if (b.some((x) => x.id === stateId)) return a;
  return a.length || b.length ? [] : alive(statesIn(c).filter((id) => id !== stateId));
}
