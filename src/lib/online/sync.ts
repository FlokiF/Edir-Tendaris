// Один прохід обміну з сервером. Рішення про злиття приймає та сама функція, що й в обміні через папку (merge.ts),
// тому обидва способи дають однаковий результат, а одночасні правки стають конфліктом, а не втратою.
import type { Entity } from '../model';
import { compareVV, mergeOne } from '../merge';
import { requireFeature } from '../features';
import type { OnlineApi } from './contracts';

export interface Replica {
  /** Остання отримана зміна. */
  cursor: number;
  get(id: string): Entity | undefined;
  all(): Entity[];
  put(e: Entity): void;
  /** Версія, яку сервер уже має. */
  known: Map<string, Entity['vv']>;
}
export interface SyncReport { pulled: number; pushed: number; conflicts: { id: string; server: Entity }[] }

export async function syncUniverse(api: OnlineApi, uid: string, local: Replica, trial = false): Promise<SyncReport> {
  if (!trial) requireFeature('onlineSync');
  const report: SyncReport = { pulled: 0, pushed: 0, conflicts: [] };
  const clash = (id: string, server: Entity) => { report.conflicts = [...report.conflicts.filter((c) => c.id !== id), { id, server }]; };
  for (let more = true; more;) {
    const page = await api.sync.pull(uid, local.cursor, 200);
    for (const { entity } of page.changes) {
      const r = mergeOne(local.get(entity.id), entity);
      if (r.action === 'take') { local.put(r.entity); report.pulled++; }
      else if (r.action === 'conflict') clash(entity.id, entity);
      local.known.set(entity.id, entity.vv);
    }
    local.cursor = page.changes.at(-1)?.seq ?? page.head;
    more = page.more;
  }
  const held = new Set(report.conflicts.map((c) => c.id));
  const items = local.all().filter((e) => { const k = local.known.get(e.id); return !held.has(e.id) && (!k || compareVV(e.vv, k) === 'newer'); }).map((entity) => ({ entity, known: local.known.get(entity.id) ?? null }));
  for (let i = 0; i < items.length; i += 200) {
    const part = items.slice(i, i + 200), r = await api.sync.push(uid, part);
    for (const id of r.accepted) local.known.set(id, part.find((x) => x.entity.id === id)!.entity.vv);
    r.conflicts.forEach((c) => clash(c.id, c.server));
    report.pushed += r.accepted.length;
  }
  return report;
}
