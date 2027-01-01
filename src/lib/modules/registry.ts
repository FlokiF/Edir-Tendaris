// Реєстр доповнень і їхнє життя: встановлення → увімкнення → вимкнення → оновлення → видалення → повернення.
// Встановлено — на комп’ютері, увімкнено — в акаунті, дані — у всесвіті. Видалення доповнення даних не чіпає.
import type { ComponentType } from 'react';
import { backend } from '../backend';
import { getPref, setPref } from '../prefs';
import { canEdit, flush, list, patchMany, trash } from '../store';
import { compareVersions, satisfies } from '../semver';
import { requireFeature } from '../features';
import { HOST_API, parseManifest, type ModuleManifest, type Permission } from './manifest';
import { docsOf } from './exchange';
import type { Host } from './host';

export interface ModulePackage {
  manifest: ModuleManifest;
  views: Record<string, ComponentType<{ host: Host; /** Запис і вкладка з адреси mod-<доповнення>-<сторінка>-<запис>-<вкладка>. */ arg: string; sub: string }>>;
  /** Перенесення даних збірки зі старішої будови: отримує дані та версію, повертає дані чинної версії. */
  migrate?: Record<string, (data: Record<string, unknown>, from: number) => Record<string, unknown>>;
}
export interface Installed { version: string; grants: Permission[]; installedAt: number; updatedAt: number }
export type ModuleState = 'available' | 'inactive' | 'active' | 'blocked';

const packages = new Map<string, ModulePackage>();
let installed: Record<string, Installed> = {};
/** Дані, які не вдалося перенести на нову будову в цьому всесвіті: доповнення не вмикається, дані цілі. */
const broken = new Map<string, string>();
let appVersion = '0.0.0';
const subs = new Set<() => void>();
let version = 0;
export const onModules = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export const modulesVersion = () => version;
const emit = () => { version++; subs.forEach((f) => f()); };

/** Додати пакет до переліку доступних. Сторонні пакети заборонено, доки немає ізольованого середовища для їхнього коду. */
export function register(raw: Omit<ModulePackage, 'manifest'> & { manifest: unknown }, source: 'builtin' | 'external' = 'builtin') {
  requireFeature('modules');
  if (source === 'external') requireFeature('externalModules');
  const manifest = parseManifest(raw.manifest);
  if (packages.has(manifest.id)) throw new Error(`Доповнення «${manifest.id}» уже зареєстровано.`);
  for (const v of manifest.views) if (!raw.views[v.id]) throw new Error(`У доповненні «${manifest.name}» немає сторінки «${v.id}».`);
  packages.set(manifest.id, { ...raw, manifest });
  emit();
}
/** Лише для перевірок. */
export function resetRegistry(app = '1.4.0') { packages.clear(); broken.clear(); installed = {}; appVersion = app; emit(); }

export async function loadRegistry(app: string) {
  if (/^\d+\.\d+\.\d+$/.test(app)) appVersion = app;
  try {
    const data = JSON.parse((await backend.shared.get('modules')) || '{}');
    installed = data?.items && typeof data.items === 'object' ? data.items : {};
  } catch { installed = {}; }
  emit();
}
async function save() { await backend.shared.set('modules', JSON.stringify({ schema: 1, items: installed })); emit(); }

export const packageOf = (id: string) => packages.get(id);
export const allPackages = () => [...packages.values()].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name, 'uk'));
export const installedOf = (id: string): Installed | undefined => installed[id];
const wanted = () => getPref<Record<string, boolean>>('modules', {});
const label = (id: string) => packages.get(id)?.manifest.name || id;

/** Що заважає доповненню працювати. deep — перевіряти й самі залежності. */
export function problemsOf(m: ModuleManifest, seen: string[] = []): string[] {
  const out: string[] = [];
  if (m.api > HOST_API) out.push('потрібна новіша версія програми');
  if (!satisfies(appVersion, m.app)) out.push(`сумісне з версіями програми ${m.app}, а у вас ${appVersion}`);
  for (const [id, range] of Object.entries(m.requires)) {
    const p = packages.get(id);
    if (seen.includes(id)) out.push(`доповнення залежать одне від одного по колу: ${[...seen, m.id, id].map(label).join(' → ')}`);
    else if (!p || !installed[id]) out.push(`потрібне доповнення «${label(id)}» ${range}`);
    else if (!satisfies(p.manifest.version, range)) out.push(`потрібне «${label(id)}» версії ${range}, а встановлено ${p.manifest.version}`);
    else problemsOf(p.manifest, [...seen, m.id]).forEach((x) => out.push(`«${label(id)}»: ${x}`));
  }
  for (const [id, range] of Object.entries(m.optional)) if (installed[id] && packages.has(id) && !satisfies(packages.get(id)!.manifest.version, range)) out.push(`несумісне з «${label(id)}» ${packages.get(id)!.manifest.version}: потрібна ${range}`);
  const newer = Object.entries(m.collections).find(([c, def]) => docsOf(m.id, c).some((d) => d.v > def.version));
  if (newer) out.push(`дані «${newer[1].label}» створено новішою версією доповнення`);
  if (broken.has(m.id)) out.push(broken.get(m.id)!);
  return out;
}
export function stateOf(id: string): { state: ModuleState; problems: string[] } {
  const p = packages.get(id);
  if (!p || !installed[id]) return { state: 'available', problems: [] };
  const problems = problemsOf(p.manifest);
  if (problems.length) return { state: 'blocked', problems };
  if (!wanted()[id]) return { state: 'inactive', problems: [] };
  const off = Object.keys(p.manifest.requires).filter((d) => stateOf(d).state !== 'active');
  return off.length ? { state: 'blocked', problems: [`вимкнено потрібне доповнення «${off.map(label).join('», «')}»`] } : { state: 'active', problems: [] };
}
export const isActive = (id: string) => stateOf(id).state === 'active';
export const activeModules = (): ModulePackage[] => allPackages().filter((p) => isActive(p.manifest.id));
/** Хто потребує цього доповнення. */
export const dependentsOf = (id: string) => allPackages().filter((p) => installed[p.manifest.id] && p.manifest.requires[id]).map((p) => p.manifest.id);

const need = (id: string): ModulePackage => { const p = packages.get(id); if (!p) throw new Error(`Доповнення «${id}» недоступне.`); return p; };
const fail = (id: string, problems: string[]): never => { throw new Error(`«${label(id)}» не можна ввімкнути: ${problems.join('; ')}.`); };

/** grants — на що погодилася людина. Без усіх потрібних дозволів доповнення не встановлюється. */
export async function install(id: string, grants: Permission[]) {
  const { manifest } = need(id);
  if (installed[id]) return;
  const problems = problemsOf(manifest);
  if (problems.length) throw new Error(`«${manifest.name}» не можна встановити: ${problems.join('; ')}.`);
  const missing = manifest.permissions.filter((p) => !grants.includes(p));
  if (missing.length) throw new Error(`Без дозволів доповнення не працюватиме: ${missing.join(', ')}.`);
  const now = Date.now();
  installed = { ...installed, [id]: { version: manifest.version, grants: manifest.permissions, installedAt: now, updatedAt: now } };
  await save();
}
export async function activate(id: string) {
  need(id);
  if (!installed[id]) throw new Error(`«${label(id)}» ще не встановлено.`);
  const problems = problemsOf(packages.get(id)!.manifest);
  if (problems.length) fail(id, problems);
  const off = Object.keys(packages.get(id)!.manifest.requires).filter((d) => !isActive(d));
  if (off.length) fail(id, [`спершу ввімкніть «${off.map(label).join('», «')}»`]);
  setPref('modules', { ...wanted(), [id]: true });
  await migrateData(id);
  emit();
}
export function deactivate(id: string) {
  const users = dependentsOf(id).filter(isActive);
  if (users.length) throw new Error(`«${label(id)}» потрібне доповненням: ${users.map(label).join(', ')}. Спершу вимкніть їх.`);
  setPref('modules', { ...wanted(), [id]: false });
  emit();
}
/** Після оновлення програми пакет новіший за встановлений запис. Нові дозволи треба підтвердити. */
export function updateNeeded(id: string): { from: string; to: string; permissions: Permission[] } | null {
  const p = packages.get(id), i = installed[id];
  if (!p || !i || compareVersions(p.manifest.version, i.version) <= 0) return null;
  return { from: i.version, to: p.manifest.version, permissions: p.manifest.permissions.filter((x) => !i.grants.includes(x)) };
}
export async function update(id: string, grants: Permission[] = []) {
  const u = updateNeeded(id);
  if (!u) return;
  const refused = u.permissions.filter((p) => !grants.includes(p));
  if (refused.length) throw new Error(`Нова версія просить нових дозволів: ${refused.join(', ')}.`);
  installed = { ...installed, [id]: { ...installed[id], version: u.to, grants: need(id).manifest.permissions, updatedAt: Date.now() } };
  await save();
  if (wanted()[id]) await migrateData(id);
}
/** data: keep — дані лишаються у всесвіті й повернуться разом із доповненням; trash — у кошик. */
export async function remove(id: string, data: 'keep' | 'trash' = 'keep') {
  const users = dependentsOf(id);
  if (users.length) throw new Error(`«${label(id)}» потрібне доповненням: ${users.map(label).join(', ')}. Спершу видаліть їх.`);
  if (wanted()[id]) setPref('modules', { ...wanted(), [id]: false });
  const { [id]: _gone, ...rest } = installed;
  installed = rest;
  await save();
  if (data === 'trash') docsOf(id).forEach((d) => trash(d.id));
}

/** Дані доповнень, яких зараз немає на цьому комп’ютері: їх не видно, але вони цілі. */
export function orphans(): { id: string; count: number }[] {
  const n = new Map<string, number>();
  for (const d of list('mod')) if (!installed[d.moduleId] || !packages.has(d.moduleId)) n.set(d.moduleId, (n.get(d.moduleId) || 0) + 1);
  return [...n].map(([id, count]) => ({ id, count }));
}

/** Привести дані відкритого всесвіту до чинної будови. Усе або нічого: помилка лишає дані як були. */
export async function migrateData(id: string): Promise<number> {
  const p = packages.get(id);
  if (!p || !canEdit()) return 0;
  const old = Object.entries(p.manifest.collections).flatMap(([c, def]) => docsOf(id, c).filter((d) => d.v < def.version).map((d) => ({ d, c, to: def.version })));
  if (!old.length) return 0;
  try {
    const next = old.map(({ d, c, to }): [string, Record<string, unknown>] => {
      const run = p.migrate?.[c];
      if (!run) throw new Error(`немає перенесення для «${c}»`);
      const data = JSON.parse(JSON.stringify(run(structuredClone(d.data), d.v)));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`перенесення «${c}» повернуло не дані`);
      return [d.id, { data, v: to }];
    });
    await flush();
    await backend.snapshotCreate(`before-module-${id.replace(/\./g, '-')}`);
    patchMany(next);
    await flush();
    broken.delete(id);
    return next.length;
  } catch (e) {
    broken.set(id, `дані не вдалося перенести на нову версію (${(e as Error).message}); вони лишилися без змін`);
    return 0;
  } finally { emit(); }
}
/** Після відкриття всесвіту. */
export async function prepareModules() { for (const p of allPackages()) if (installed[p.manifest.id] && wanted()[p.manifest.id]) await migrateData(p.manifest.id); }
