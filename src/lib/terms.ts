// Інструменти словника: алфавіт, схожі написання, дублікати. Без інтерфейсу.
import type { Entity } from './model';

const clean = (s: string) => s.toLocaleLowerCase('uk').normalize('NFD').replace(/[\u0300\u0301\u0302\u0304]/g, '').normalize('NFC').replace(/['’ʼ`"«»\-\s.]/g, '');
/** Перша літера для покажчика; усе, що не літера, — під «#». */
export const letterOf = (name: string) => { const c = name.trim().replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toLocaleUpperCase('uk'); return /\p{L}/u.test(c) ? c : '#'; };
const collator = new Intl.Collator('uk', { sensitivity: 'base' });
export const byAlphabet = (a: string, b: string) => collator.compare(a, b);

/** Скільки правок між словами (з перестановкою сусідніх літер); більше за limit не рахуємо. */
export function distance(a: string, b: string, limit = 3): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(one[j] + 1, cur[j - 1] + 1, one[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1);
      cur[j] = v;
      best = Math.min(best, v);
    }
    if (best > limit) return limit + 1;
    two = one; one = cur;
  }
  return one[b.length];
}

const spellings = (t: Entity) => [String(t.name || ''), ...String(t.altNames || '').split(/[,;\n]/)].map(clean).filter(Boolean);

export interface Lookalikes { same: Entity[]; close: Entity[] }
/** same — те саме слово (можливий дублікат), close — схоже написання. */
export function lookalikes(term: Entity, all: Entity[]): Lookalikes {
  const mine = spellings(term);
  const same: Entity[] = [], close: [number, Entity][] = [];
  if (!mine.length) return { same, close: [] };
  for (const t of all) {
    if (t.id === term.id) continue;
    let best = 9;
    for (const a of mine) for (const b of spellings(t)) {
      const len = Math.min(a.length, b.length);
      const limit = len <= 3 ? 0 : len <= 6 ? 1 : 2;
      const d = a === b ? 0 : len >= 5 && (a.startsWith(b) || b.startsWith(a)) ? 1 : limit ? distance(a, b, limit) : 9;
      if (d <= Math.max(limit, d === 0 ? 0 : 1)) best = Math.min(best, d);
    }
    if (best === 0) same.push(t); else if (best <= 2) close.push([best, t]);
  }
  return { same, close: close.sort((a, b) => a[0] - b[0]).slice(0, 6).map(([, t]) => t) };
}
