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
  return { action: 'conflict', remote };
}
