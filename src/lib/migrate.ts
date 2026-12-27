// Перенесення даних 1.0.0 → 1.1.0. Нічого не видаляє; перед зміною записів робиться знімок бази,
// який не прибирається автоматично.
import { backend } from './backend';
import { canEdit, flush, get, list, patch, patchMany, setSetting, settings } from './store';
import { roleByGender, kinList } from './kin';
import type { Entity } from './model';

export interface RoleFix { kin: string; parent: string; child: string; from: string; to: string }
export interface MigrationReport { at: number; fixed: RoleFix[]; seen: boolean }

/** Ролі, що суперечать вказаній статі. Зв'язки без статі чи з невідомими батьками не чіпаються. */
export function contradictingRoles(): RoleFix[] {
  return kinList().filter((k) => k.type === 'parent' && k.a).flatMap((k) => {
    const expected = roleByGender(get(k.a)!.gender);
    return expected && k.role && k.role !== expected ? [{ kin: k.id, parent: k.a, child: k.b, from: k.role, to: expected }] : [];
  });
}

/** Стать не вказана, а в старому записі стояло «Батько» чи «Мати»: пропонуємо підтвердити, нічого не вигадуючи. */
export function unresolvedRoles(): { parent: Entity; role: 'Батько' | 'Мати'; records: Entity[] }[] {
  const out = new Map<string, { parent: Entity; role: 'Батько' | 'Мати'; records: Entity[] }>();
  for (const k of list('kin')) {
    if (k.type !== 'parent' || !k.a || (k.role !== 'Батько' && k.role !== 'Мати')) continue;
    const parent = get(k.a);
    if (!parent || !get(k.b) || parent.gender) continue;
    const key = `${parent.id}:${k.role}`;
    const item = out.get(key) || { parent, role: k.role as 'Батько' | 'Мати', records: [] };
    item.records.push(k);
    out.set(key, item);
  }
  return [...out.values()];
}
export const confirmGender = (item: { parent: Entity; role: 'Батько' | 'Мати' }) => patch(item.parent.id, { gender: item.role === 'Батько' ? 'Чоловік' : 'Жінка' });
export const keepNeutral = (item: { records: Entity[] }) => patchMany(item.records.map((r) => [r.id, { role: '' }]));

export async function migrate110(): Promise<MigrationReport | null> {
  if (!canEdit() || settings.migration110) return settings.migration110 || null;
  const fixed = contradictingRoles();
  if (fixed.length) {
    await backend.snapshotCreate('before-migration-110');
    patchMany(fixed.map((f) => [f.kin, { role: f.to }]));
    await flush();
  }
  const report = { at: Date.now(), fixed, seen: !fixed.length };
  await setSetting('migration110', report);
  return report;
}
