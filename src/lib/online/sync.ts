// Один прохід обміну з сервером. Черги як окремого списку немає навмисно: «чекає на відправлення» — це кожен запис,
// новіший за версію, яку сервер підтвердив (known). Записи й known лежать у локальній базі, тож черга переживає
// закриття програми, а повторне надсилання після обриву нічого не дублює.
import type { Entity, VV } from '../model';
import { compareVV, mergeFields, mergeOne } from '../merge';
import { requireFeature } from '../features';
import type { Role } from '../roles';
import type { OnlineApi, PushResult } from './contracts';

/** Що сервер точно має: версія та її номер у журналі (за ним береться спільний предок для об’єднання). */
export interface Known { vv: VV; seq: number }
export interface Replica {
  epoch: string;
  cursor: number;
  known: Map<string, Known>;
  /** Привести запис із сервера до форми цієї версії програми; null — вид запису їй ще невідомий. */
  read(e: Entity): Entity | null;
  /** Записи, про які людина ще має вирішити: їх не надсилаємо. */
  held(): Set<string>;
  get(id: string): Entity | undefined;
  all(): Entity[];
  /** Прийняти версію сервера як є. */
  put(e: Entity): void;
  /** Записати об’єднану версію: новий крок цього пристрою. */
  merge(e: Entity): void;
  /** Стан обміну після кожної сторінки: обрив не змушує починати спочатку. */
  save(): Promise<void>;
  /** Файли, без яких запис неповний. */
  files(e: Entity): string[];
  hasFile(id: string): boolean;
  readFile(id: string): Promise<{ mime: string; name: string; data: string } | null>;
  writeFile(id: string, f: { mime: string; name: string; data: string }): Promise<void>;
}
/** base — версія, від якої відходили обидва, якщо сервер її ще пам’ятає. */
export interface Clash { id: string; server: Entity; from: string; base: Entity | null }
export interface SyncReport { pulled: number; pushed: number; merged: number; files: number; role: Role; conflicts: Clash[]; /** Записи з новішої версії програми. */ unknown: number; /** Зображення, яких немає ні тут, ні на сервері. */ lost: number }

export const pendingOf = (r: Pick<Replica, 'all' | 'known'>): Entity[] => r.all().filter((e) => { const k = r.known.get(e.id); return !k || compareVV(e.vv, k.vv) === 'newer' || compareVV(e.vv, k.vv) === 'concurrent'; });

export async function syncUniverse(api: OnlineApi, uid: string, local: Replica): Promise<SyncReport> {
  requireFeature('onlineSync');
  const report: SyncReport = { pulled: 0, pushed: 0, merged: 0, files: 0, role: 'viewer', conflicts: [], unknown: 0, lost: 0 };
  const tried = new Set<string>();
  /** Правили обидва: різні поля об’єднуємо, те саме поле — лишаємо обидві версії людині. */
  const settle = async (id: string, server: Entity, seq: number, from: string) => {
    const base = local.known.get(id), found = base ? await api.sync.version(uid, id, base.seq) : null, ancestor = found && local.read(found);
    // Поки чекали на предка, людина могла писати далі: беремо запис таким, яким він є зараз.
    const mine = local.get(id)!, now = mergeOne(mine, server);
    if (now.action === 'keep') { local.known.set(id, { vv: server.vv, seq }); return; }
    const merged = ancestor && mergeFields(ancestor, mine, server);
    if (merged) { local.merge(merged); local.known.set(id, { vv: server.vv, seq }); report.merged++; return; }
    // Предком лишається версія, від якої відходили обидва.
    report.conflicts = [...report.conflicts.filter((c) => c.id !== id), { id, server, from, base: ancestor || null }];
  };

  const receive = async () => {
    for (let more = true; more;) {
      let page = await api.sync.pull(uid, local.cursor, 200);
      if (page.epoch !== local.epoch) {
        // Базу сервера повернуто з копії (або це перше знайомство): звіряємо все спочатку, локального не втрачаючи.
        const again = !!local.epoch;
        local.known.clear(); local.cursor = 0; local.epoch = page.epoch;
        if (again) page = await api.sync.pull(uid, 0, 200);
      }
      report.role = page.role;
      // Спершу файли, потім записи: інакше після обриву портрет вважався б отриманим.
      for (const { entity } of page.changes) for (const f of entity.purged ? [] : local.files(entity)) if (!local.hasFile(f) && !tried.has(f)) {
        tried.add(f);
        try { await local.writeFile(f, await api.attachments.get(uid, f)); report.files++; } catch (e) { if ((e as { code?: string }).code !== 'not-found') throw e; }
      }
      for (const { entity: raw, seq, by, device } of page.changes) {
        const entity = local.read(raw);
        if (!entity) { report.unknown++; continue; }
        const r = mergeOne(local.get(entity.id), entity);
        if (r.action === 'conflict') { await settle(entity.id, entity, seq, `${by}, ${device}`); continue; }
        if (r.action === 'take') { local.put(r.entity); report.pulled++; }
        local.known.set(entity.id, { vv: entity.vv, seq });
        report.conflicts = report.conflicts.filter((c) => c.id !== entity.id);
      }
      local.cursor = page.changes.at(-1)?.seq ?? page.head;
      more = page.more;
      await local.save();
    }
  };
  /** Повертає true, якщо щось об’єднано й варто надіслати ще раз. */
  const send = async (): Promise<boolean> => {
    const held = new Set([...local.held(), ...report.conflicts.map((c) => c.id)]);
    const items = pendingOf(local).filter((e) => !held.has(e.id));
    const needed = [...new Set(items.flatMap((e) => (e.purged ? [] : local.files(e))))].filter((f) => !tried.has(f) || local.hasFile(f));
    for (let i = 0; i < needed.length; i += 1000) for (const id of await api.attachments.missing(uid, needed.slice(i, i + 1000))) {
      const f = await local.readFile(id);
      if (f) { await api.attachments.put(uid, id, f); report.files++; } else { report.lost++; tried.add(id); }
    }
    let again = false;
    for (const part of batches(items)) {
      const r: PushResult = await api.sync.push(uid, part.map((entity) => ({ entity })));
      if (r.epoch !== local.epoch) return true;
      const sent = new Map(part.map((e) => [e.id, e.vv]));
      for (const { id, seq } of r.accepted) local.known.set(id, { vv: sent.get(id)!, seq });
      report.pushed += r.accepted.length;
      for (const c of r.conflicts) { const n = report.merged, server = local.read(c.server); if (server) await settle(c.id, server, c.seq, `${c.by}, ${c.device}`); again ||= report.merged > n; }
      await local.save();
    }
    return again;
  };

  await receive();
  for (let round = 0; round < 4 && report.role !== 'viewer'; round++) {
    if (!(await send())) break;
    await receive();
  }
  return report;
}
/** До 200 записів і приблизно 2 МБ за раз. */
function* batches(items: Entity[]): Generator<Entity[]> {
  let part: Entity[] = [], size = 0;
  for (const e of items) {
    const n = JSON.stringify(e).length;
    if (part.length && (part.length >= 200 || size + n > 2_000_000)) { yield part; part = []; size = 0; }
    part.push(e); size += n;
  }
  if (part.length) yield part;
}
