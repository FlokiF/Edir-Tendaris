// Чиста логіка порівняння версій. Придатна і для майбутнього мобільного клієнта.
import type { Entity, VV } from './model';

export function compareVV(a: VV, b: VV): 'equal' | 'newer' | 'older' | 'concurrent' {
  let more = false, less = false;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if ((a[k] || 0) > (b[k] || 0)) more = true;
    if ((a[k] || 0) < (b[k] || 0)) less = true;
  }
  return more && less ? 'concurrent' : more ? 'newer' : less ? 'older' : 'equal';
}
export const maxVV = (a: VV, b: VV): VV => {
  const out: VV = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] || 0, n);
  return out;
};

const stable = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(stable).join()}]`
    : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${k}:${stable((v as any)[k])}`).join()}}`
      : JSON.stringify(v);
/** Зміст без службових полів. */
export function sameContent(a: Entity, b: Entity): boolean {
  const strip = ({ u: _u, c: _c, vv: _v, ...rest }: Entity) => ({ ...rest, del: rest.del ? 1 : 0 });
  return stable(strip(a)) === stable(strip(b));
}

/** Де держава стоїть на мапі: питати людину немає про що, діє пізніше пересування. Обидва пристрої дійдуть того самого. */
const LATEST = new Set(['polnode']);
const latest = (a: Entity, b: Entity): Entity => {
  const pick = a.u !== b.u ? (a.u > b.u ? a : b) : stable(a) > stable(b) ? a : b;
  return { ...pick, vv: maxVV(a.vv, b.vv) };
};

export type Merge =
  | { action: 'keep' }
  | { action: 'take'; entity: Entity }
  | { action: 'conflict'; remote: Entity };

/** Що робити з версією з іншого пристрою. Старіша ніколи не замінює новішу. */
export function mergeOne(local: Entity | undefined, remote: Entity): Merge {
  if (!local) return { action: 'take', entity: remote };
  const order = compareVV(remote.vv, local.vv);
  if (sameContent(local, remote)) {
    return order === 'equal' || order === 'older' ? { action: 'keep' } : { action: 'take', entity: { ...remote, vv: maxVV(local.vv, remote.vv) } };
  }
  if (order === 'newer') return { action: 'take', entity: remote };
  if (order === 'older') return { action: 'keep' };
  if (LATEST.has(local.kind)) return { action: 'take', entity: latest(local, remote) };
  return { action: 'conflict', remote };
}

/* ---------- Об’єднання різних полів ---------- */
/** Зв’язки й дані доповнень мають зміст лише цілими: частина від одного, частина від іншого дала б неправду. */
const WHOLE = new Set(['kin', 'reign', 'holding', 'possession', 'rel', 'link', 'mod', 'bond', 'pact', 'pactlog', 'mood']);
/** Поля, які міняються разом. */
const TOGETHER = [['portraitId', 'portraitSourceId', 'portraitCrop'], ['capital', 'capitalId'], ['period', 'periodId'], ['fPeriod', 'fPeriodId'], ['stateId', 'stateIds'], ['start', 'end'], ['dateStart', 'dateEnd'], ['born', 'died'], ['levelId', 'order'], ['zoom', 'px', 'py'], ['symbol', 'sign']];
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** base — спільний предок. null — змінювали те саме, і вибирати має людина. */
export function mergeFields(base: Entity, mine: Entity, theirs: Entity): Entity | null {
  if (LATEST.has(mine.kind)) return latest(mine, theirs);
  if (WHOLE.has(mine.kind) || base.purged || mine.purged || theirs.purged || !!mine.del !== !!theirs.del) return null;
  const same = (a: unknown, b: unknown) => stable(a) === stable(b);
  const keys = [...new Set([base, mine, theirs].flatMap((e) => Object.keys(e)))].filter((k) => !['id', 'kind', 'u', 'c', 'vv', 'del'].includes(k));
  const group = (k: string) => TOGETHER.find((g) => g.includes(k)) || [k];
  const changed = (e: Entity, k: string) => group(k).some((f) => !same(e[f], base[f]));
  const out: Entity = { ...mine, vv: maxVV(mine.vv, theirs.vv) };
  for (const k of keys) {
    if (same(mine[k], theirs[k]) || !changed(theirs, k)) continue;
    if (!changed(mine, k)) { if (theirs[k] === undefined) delete out[k]; else out[k] = theirs[k]; continue; }
    // Переліки посилань: додане й прибране кожним діє разом.
    if (group(k).length === 1 && texts(mine[k]) && texts(theirs[k]) && texts(base[k] ?? [])) {
      const was = new Set<string>(base[k] ?? []), their = new Set<string>(theirs[k]);
      const kept = mine[k].filter((x: string) => their.has(x) || !was.has(x));
      out[k] = [...kept, ...theirs[k].filter((x: string) => !was.has(x) && !kept.includes(x))];
      continue;
    }
    return null;
  }
  return out;
}
