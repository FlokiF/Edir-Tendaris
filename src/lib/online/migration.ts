// Перенесення локального акаунта на сервер. План будується й показується людині до будь-якої дії; локальні дані
// не видаляються й не змінюються, а повторний запуск після обриву продовжує з того самого місця.
import type { Account } from '../auth';
import type { Role } from '../roles';
import { requireFeature } from '../features';
import { mergeSnapshots, scopeOf, snapshotOf, type SettingsSnapshot } from '../settingScope';
import { ApiError, type OnlineApi } from './contracts';
import { syncUniverse, type Replica } from './sync';

export interface LocalUniverse { id: string; uid: string; name: string; role: Role; archived: boolean; records: number }
export interface MigrationPlan {
  account: { id: string; nickname: string };
  settings: SettingsSnapshot;
  /** Лишаються на комп’ютері: шляхи, масштаб, назва пристрою. Лише назви ключів. */
  staysHere: string[];
  universes: { local: LocalUniverse; action: 'upload' | 'skip'; why: string }[];
  /** Що людина має знати чи вирішити. */
  notes: string[];
}
export function planMigration(account: Account, all: [string, string][], universes: LocalUniverse[]): MigrationPlan {
  const list = universes.map((local): MigrationPlan['universes'][number] => {
    if (local.uid === 'legacy') return { local, action: 'skip', why: 'всесвіт із версії 1.0.0 має спільну для всіх позначку: спершу йому потрібен власний ідентифікатор' };
    if (local.role !== 'owner') return { local, action: 'skip', why: 'переносить лише власник' };
    return { local, action: 'upload', why: '' };
  });
  return {
    account: { id: account.id, nickname: account.nickname },
    settings: snapshotOf(all, universes),
    staysHere: all.map(([k]) => k).filter((k) => scopeOf(k) !== 'account'),
    universes: list,
    notes: ['Пароль не переноситься: для сервера треба задати новий.', 'Локальний акаунт і всі дані лишаються на цьому комп’ютері.',
      ...(list.some((u) => u.action === 'skip') ? ['Частина всесвітів не переноситься: причини вказано поруч.'] : [])],
  };
}

export interface MigrationReport { profileSaved: boolean; universes: { uid: string; pushed: number; conflicts: number }[] }
/** open — дані локального всесвіту; доступні лише тому, хто ввійшов і має на них права. */
export async function runMigration(api: OnlineApi, plan: MigrationPlan, open: (u: LocalUniverse) => Promise<Replica>, trial = false): Promise<MigrationReport> {
  if (!trial) requireFeature('onlineAccounts');
  const report: MigrationReport = { profileSaved: false, universes: [] };
  for (let attempt = 0; !report.profileSaved; attempt++) {
    const p = await api.profile.get();
    try {
      await api.profile.put({ displayName: p.displayName || plan.account.nickname, avatarId: p.avatarId, settings: mergeSnapshots(plan.settings, p.settings), rev: p.rev });
      report.profileSaved = true;
    } catch (e) { if (!(e instanceof ApiError && e.code === 'conflict') || attempt > 4) throw e; }
  }
  for (const { local } of plan.universes.filter((u) => u.action === 'upload')) {
    await api.universes.create(local.uid, local.name);
    const r = await syncUniverse(api, local.uid, await open(local), trial);
    report.universes.push({ uid: local.uid, pushed: r.pushed, conflicts: r.conflicts.length });
  }
  return report;
}
