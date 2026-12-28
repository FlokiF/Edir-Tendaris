// Брати й сестри. Вид спорідненості або випливає з відомих батьків, або записаний вручну (kin.type = 'sibling'),
// тож зв'язок не зникає, коли батьків не вказано чи не видно на дереві. Близнюцтво — окрема ознака, а не вид.
// Суперечності лише показуються: програма нічого не виправляє сама.
import { createWithId, get, list, nameOf, patch, project } from './store';
import { kinList, isAncestor, roleByGender } from './kin';
import { parseYear } from './dates';
import type { Entity } from './model';

export const SIBLING_NATURE = ['Рідні', 'Єдинокровні', 'Єдиноутробні', 'Зведені', 'Усиновлені'] as const;
/** Що означає вид: кров, закон чи шлюб батьків. Їх не можна плутати. */
export const SIBLING_MEANING: Record<string, string> = {
  Рідні: 'кровна спорідненість: спільні батько й мати',
  Єдинокровні: 'кровна спорідненість: спільний батько, різні матері',
  Єдиноутробні: 'кровна спорідненість: спільна мати, різні батьки',
  Неповнорідні: 'кровна спорідненість: один спільний з батьків',
  Зведені: 'через шлюб батьків: спільних батьків немає',
  Усиновлені: 'юридична спорідненість через усиновлення',
};
/** Стиль лінії й знака на дереві. Невідомий вид (вписаний майбутньою версією) малюється як неуточнений. */
export type SibStyle = 'full' | 'father' | 'mother' | 'half' | 'step' | 'adopt' | 'open';
const STYLE: Record<string, SibStyle> = { Рідні: 'full', Єдинокровні: 'father', Єдиноутробні: 'mother', Неповнорідні: 'half', Зведені: 'step', Усиновлені: 'adopt' };
export const styleOf = (nature: string): SibStyle => STYLE[nature] || 'open';

const BLOOD = ['', 'Біологічне'], LEGAL = ['Усиновлення', 'Прийомне'];
interface Tie { id: string; role: string; blood: boolean; legal: boolean }
const tiesOf = (child: string, all = kinList()): Tie[] => all.filter((k) => k.type === 'parent' && k.b === child && k.a)
  .map((k) => ({ id: k.a, role: roleByGender(get(k.a)?.gender), blood: BLOOD.includes(k.nature), legal: LEGAL.includes(k.nature) }));

const recordId = (a: string, b: string) => `kins_${[a, b].sort().join('_')}`.slice(0, 80);
export const siblingRecord = (a: string, b: string, all = kinList()): Entity | null => {
  const found = all.filter((k) => k.type === 'sibling' && ((k.a === a && k.b === b) || (k.a === b && k.b === a)));
  return found.find((k) => k.nature || k.twin) || found[0] || null;
};

/** Що кажуть відомі батьки: вид спорідненості ('' — один спільний, другого не знаємо) або null, якщо спільних немає. */
export function byParents(a: string, b: string, all = kinList()): string | null {
  const x = tiesOf(a, all), y = tiesOf(b, all);
  const bx = x.filter((t) => t.blood), by = y.filter((t) => t.blood);
  const shared = bx.filter((t) => by.some((u) => u.id === t.id));
  if (shared.length >= 2) return 'Рідні';
  if (shared.length === 1) {
    if (bx.length < 2 || by.length < 2) return '';
    return shared[0].role === 'Батько' ? 'Єдинокровні' : shared[0].role === 'Мати' ? 'Єдиноутробні' : 'Неповнорідні';
  }
  const common = x.filter((t) => y.some((u) => u.id === t.id));
  if (!common.length) return null;
  return common.some((t) => t.legal || y.find((u) => u.id === t.id)!.legal) ? 'Усиновлені' : '';
}

export interface SiblingInfo {
  rec: Entity | null;
  /** Чинний вид: записаний вручну або виведений із батьків. '' — не уточнено. */
  nature: string;
  derived: string | null;
  twin: boolean;
  /** На чому ґрунтується зв'язок. */
  basis: string[];
  conflicts: string[];
}
export function siblingInfo(a: string, b: string): SiblingInfo {
  const all = kinList();
  const rec = siblingRecord(a, b, all);
  const derived = byParents(a, b, all);
  const nature = rec?.nature || derived || '';
  const twin = !!rec?.twin;
  return { rec, nature, derived, twin, basis: basisOf(a, b, !!rec, all), conflicts: conflictsOf(a, b, rec?.nature || '', twin, all) };
}

const name = (id: string) => nameOf(get(id));
function basisOf(a: string, b: string, manual: boolean, all: Entity[]): string[] {
  const x = tiesOf(a, all), y = tiesOf(b, all);
  const out: string[] = [];
  for (const t of x) {
    const u = y.find((v) => v.id === t.id);
    if (!u) continue;
    const word = t.role === 'Батько' ? 'спільний батько' : t.role === 'Мати' ? 'спільна мати' : 'спільний із батьків';
    out.push(`${word}: ${name(t.id)}${t.legal || u.legal ? ' (усиновлення)' : !t.blood || !u.blood ? ' (батьківство непевне)' : ''}`);
  }
  if (!out.length) {
    for (const k of all) {
      if (k.type !== 'partner' || !k.a || !k.b) continue;
      const one = x.some((t) => t.id === k.a) && y.some((t) => t.id === k.b), two = x.some((t) => t.id === k.b) && y.some((t) => t.id === k.a);
      if (one || two) { out.push(`їхні батьки — пара: ${name(k.a)} та ${name(k.b)}`); break; }
    }
  }
  if (manual) out.push('зв’язок вказано вручну');
  return out;
}

/** Чому такий зв'язок не узгоджується з наявними даними. Порожньо — суперечностей немає. */
export function conflictsOf(a: string, b: string, nature: string, twin: boolean, all = kinList()): string[] {
  const out: string[] = [];
  if (isAncestor(a, b) || isAncestor(b, a)) out.push('один із них записаний предком іншого');
  const x = tiesOf(a, all).filter((t) => t.blood), y = tiesOf(b, all).filter((t) => t.blood);
  const shared = x.filter((t) => y.some((u) => u.id === t.id));
  const names = (ts: Tie[]) => ts.map((t) => name(t.id)).join(' та ');
  /** Обидва мають відомого батька (чи матір), і це різні люди. */
  const differ = (role: string) => {
    const p = x.find((t) => t.role === role), q = y.find((t) => t.role === role);
    return p && q && p.id !== q.id ? `${role === 'Батько' ? 'різні батьки' : 'різні матері'}: ${name(p.id)} і ${name(q.id)}` : '';
  };
  const same = (role: string) => shared.find((t) => t.role === role);
  const fathers = differ('Батько'), mothers = differ('Мати');
  if (nature === 'Рідні') {
    if (fathers) out.push(fathers);
    if (mothers) out.push(mothers);
    if (!fathers && !mothers && new Set([...x, ...y].map((t) => t.id)).size > 2) out.push('у них різні батьки');
  } else if (nature === 'Єдинокровні') {
    if (same('Мати')) out.push(`у них спільна мати: ${name(same('Мати')!.id)}`);
    if (fathers) out.push(fathers);
  } else if (nature === 'Єдиноутробні') {
    if (same('Батько')) out.push(`у них спільний батько: ${name(same('Батько')!.id)}`);
    if (mothers) out.push(mothers);
  } else if ((nature === 'Зведені' || nature === 'Усиновлені') && shared.length) out.push(`за даними про батьків вони кровні: спільні — ${names(shared)}`);
  if (twin) {
    if (['Єдинокровні', 'Зведені', 'Усиновлені'].includes(nature)) out.push(`близнюки не можуть бути «${nature.toLocaleLowerCase('uk')}»: у них спільна мати`);
    else if (mothers && !out.includes(mothers)) out.push(`близнюки, але ${mothers}`);
    const eras = project()?.eras || [];
    const born = [a, b].map((id) => parseYear(get(id)?.born || '', eras));
    if (born[0] !== null && born[1] !== null && Math.abs(born[0]! - born[1]!) > 1) out.push(`близнюки, але народилися в різні роки: ${born[0]} і ${born[1]}`);
  }
  return out;
}

/** Записати або змінити зв'язок. Один запис на пару: повторний виклик не створює другого. */
export function setSibling(a: string, b: string, data: { nature?: string; twin?: boolean } = {}): string {
  if (a === b || !get(a) || !get(b)) return '';
  const change = { ...(data.nature !== undefined ? { nature: data.nature } : {}), ...(data.twin !== undefined ? { twin: data.twin ? '1' : '' } : {}) };
  const old = siblingRecord(a, b);
  if (old) { if (Object.keys(change).length) patch(old.id, change); return old.id; }
  const [x, y] = [a, b].sort();
  return createWithId('kin', recordId(a, b), { type: 'sibling', a: x, b: y, ...change });
}
/** Усі записи про пару: у старих даних їх могло бути кілька. */
export const siblingRecords = (a: string, b: string) => list('kin').filter((k) => k.type === 'sibling' && ((k.a === a && k.b === b) || (k.a === b && k.b === a)));

export interface SibLink { a: string; b: string; style: SibStyle; nature: string; twin: boolean; /** Чи лінію вже видно через спільного батька на дереві. */ joined: boolean }
/** Пари, яким на дереві потрібна власна лінія: спільних батьків не показано або це близнюки. */
export function siblingLinks(shown: Set<string>): SibLink[] {
  const all = kinList();
  const parents = new Map<string, string[]>(), kids = new Map<string, string[]>();
  for (const k of all) {
    if (k.type !== 'parent' || !k.a) continue;
    (parents.get(k.b) || parents.set(k.b, []).get(k.b)!).push(k.a);
    if (shown.has(k.b)) (kids.get(k.a) || kids.set(k.a, []).get(k.a)!).push(k.b);
  }
  const pairs = new Map<string, [string, string]>();
  const add = (a: string, b: string) => { if (a !== b && shown.has(a) && shown.has(b)) pairs.set([a, b].sort().join(), [a, b].sort() as [string, string]); };
  for (const k of all) if (k.type === 'sibling') add(k.a, k.b);
  for (const [p, cs] of kids) if (!shown.has(p)) cs.forEach((a, i) => cs.slice(i + 1).forEach((b) => add(a, b)));
  return [...pairs.values()].map(([a, b]) => {
    const rec = siblingRecord(a, b, all);
    const nature = rec?.nature || byParents(a, b, all) || '';
    const joined = (parents.get(a) || []).some((p) => shown.has(p) && (parents.get(b) || []).includes(p));
    return { a, b, nature, style: styleOf(nature), twin: !!rec?.twin, joined };
  }).filter((l) => !l.joined || l.twin);
}
