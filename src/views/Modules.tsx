// Місця для доповнень: головне меню, бічна панель, сторінка доповнення та категорія налаштувань.
// Поки доповнень немає, жодне з них нічого не показує: порожніх розділів і кнопок наперед програма не малює.
import React, { useMemo, useSyncExternalStore } from 'react';
import { activeModules, activate, allPackages, deactivate, install, installedOf, isActive, modulesVersion, onModules, orphans, packageOf, remove, stateOf, update, updateNeeded } from '../lib/modules/registry';
import { permissionLabel, type Permission } from '../lib/modules/manifest';
import { docsOf, exportModuleData } from '../lib/modules/exchange';
import { hostFor } from '../lib/modules/host';
import { enabled } from '../lib/features';
import { saveFile } from '../files';
import { session } from '../lib/session';
import { prefKey } from '../lib/modules/host';
import { Row, Switch } from './SettingRows';
import { confirmBox, go, oops, toast, usePref, Empty } from '../ui';
import Icon, { iconOr } from './Icon';

export const useModules = () => useSyncExternalStore(onModules, modulesVersion);
/** Чи є що показувати взагалі. */
export const hasModules = () => enabled('modules') && (allPackages().length > 0 || orphans().length > 0);
const routeTo = (id: string, view: string) => `mod-${id}-${view}`;
const nameById = (id: string) => packageOf(id)?.manifest.name || id;

/** Сторінки відкритого доповнення: [адреса, назва]. */
export const moduleTabs = (id: string): [string, string][] | null => (isActive(id) ? packageOf(id)!.manifest.views.map((v) => [routeTo(id, v.id), v.title]) : null);

export function ModuleNav({ route, icons, close }: { route: string; icons: boolean; close: () => void }) {
  useModules();
  const active = activeModules().filter((p) => p.manifest.views.length);
  if (!active.length) return null;
  const [p0, id, view] = route.split('-');
  return (
    <div className="nav-block" data-modules>
      {active.map(({ manifest: m }) => (
        <React.Fragment key={m.id}>
          <div className="nav-head"><span className="nav-head-in" title={m.name}><Icon name={iconOr(m.icon)} size={15} /><span className="nav-label">{m.name}</span></span></div>
          {m.views.map((v) => (
            <button key={v.id} className="nav" aria-current={p0 === 'mod' && id === m.id && view === v.id ? 'page' : undefined} data-hint={icons ? v.title : undefined} onClick={() => { close(); go(routeTo(m.id, v.id)); }}>
              <Icon name={iconOr(v.icon)} /><span className="nav-label">{v.title}</span>
            </button>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
}

/** Помилка всередині доповнення не зачіпає програму. */
class Guard extends React.Component<{ name: string; children: React.ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(e: unknown) { return { error: String((e as Error)?.message || e) }; }
  render() { return this.state.error ? <Empty title={`Доповнення «${this.props.name}» зупинилося`}><p>Решта програми працює, записи не змінено. {this.state.error}</p></Empty> : this.props.children; }
}
export function ModulePage({ id, view, arg, sub }: { id: string; view: string; arg: string; sub: string }) {
  useModules();
  const host = useMemo(() => hostFor(id), [id]);
  const p = packageOf(id);
  if (!p || !isActive(id)) return <div className="page"><Empty title="Доповнення недоступне"><p>{p ? stateOf(id).problems.join('; ') || 'Воно вимкнене. Увімкнути можна в налаштуваннях.' : 'На цьому комп’ютері його немає. Дані, які воно створило, лишаються у всесвіті.'}</p></Empty></div>;
  const View = p.views[view] || p.views[p.manifest.views[0]?.id];
  return <Guard key={`${id}-${view}`} name={p.manifest.name}>{View ? <React.Suspense fallback={<div className="page" />}><View host={host} arg={arg} sub={sub} /></React.Suspense> : null}</Guard>;
}

function ModuleValue({ label, pref, initial }: { label: string; pref: string; initial: string | number }) {
  const [value, set] = usePref<string | number>(pref, initial), number = typeof initial === 'number';
  return <Row label={label}><input aria-label={label} type={number ? 'number' : 'text'} value={value} onChange={(e) => set(number ? Number(e.target.value) || 0 : e.target.value)} /></Row>;
}
/** Категорія «Доповнення». З'являється, лише коли є чим керувати. */
export function ModulesSettings() {
  useModules();
  const world = session.phase === 'ready';
  const act = (f: () => unknown) => async () => { try { await f(); } catch (e) { oops((e as Error).message); } };
  const consent = (id: string, perms: Permission[]) => !perms.length || confirmBox({ title: `«${nameById(id)}» просить дозволу`, text: `Доповнення зможе: ${perms.map((x) => permissionLabel(x, nameById)).join('; ')}.`, ok: 'Дозволити', tone: 'primary' });
  const drop = async (id: string) => {
    const n = world ? docsOf(id).length : 0;
    const answer = await confirmBox({ title: `Видалити доповнення «${nameById(id)}»?`, text: n ? `У цьому всесвіті воно створило записів: ${n}. Вони залишаться й повернуться разом із доповненням.` : 'Дані, які воно створило, залишаться у всесвітах.', ok: 'Видалити, дані лишити', ...(n ? { alt: 'Дані теж у кошик' } : {}) });
    if (answer) await remove(id, answer === 'alt' ? 'trash' : 'keep');
  };
  return (
    <React.Fragment>
      {allPackages().map(({ manifest: m }) => {
        const { state, problems } = stateOf(m.id), next = updateNeeded(m.id);
        return (
          <div className="card module" key={m.id} data-module={m.id}>
            <div className="row"><Icon name={iconOr(m.icon)} /><strong>{m.name}</strong><span className="muted">{installedOf(m.id)?.version || m.version}</span><span className="badge">{{ available: 'не встановлено', inactive: 'вимкнено', active: 'увімкнено', blocked: 'не працює' }[state]}</span></div>
            {m.description && <p className="hint">{m.description}</p>}
            {problems.map((x) => <p className="warn" key={x}>{x}</p>)}
            {state === 'active' && Object.entries(m.settings).map(([k, s]) => (typeof s.initial === 'boolean'
              ? <Switch key={k} label={s.label} pref={prefKey(m, k)} initial={s.initial} />
              : <ModuleValue key={k} label={s.label} pref={prefKey(m, k)} initial={s.initial} />))}
            <div className="row">
              {state === 'available' && <button className="btn" onClick={act(async () => { if (await consent(m.id, m.permissions)) { await install(m.id, m.permissions); await activate(m.id); } })}>Встановити</button>}
              {next && <button className="btn primary" onClick={act(async () => { if (await consent(m.id, next.permissions)) await update(m.id, next.permissions); })}>Оновити до {next.to}</button>}
              {state === 'inactive' && <button className="btn" onClick={act(() => activate(m.id))}>Увімкнути</button>}
              {state === 'active' && world && m.views.length > 0 && <button className="btn primary" onClick={() => go(routeTo(m.id, m.views[0].id))}>Відкрити</button>}
              {state === 'active' && <button className="btn" onClick={act(() => deactivate(m.id))}>Вимкнути</button>}
              {world && docsOf(m.id).length > 0 && <button className="btn ghost" onClick={act(() => saveFile(`${m.name} дані.json`, exportModuleData(m.id)))}>Зберегти дані у файл…</button>}
              {state !== 'available' && <button className="btn ghost" onClick={act(() => drop(m.id))}>Видалити…</button>}
            </div>
          </div>
        );
      })}
      {world && orphans().map((o) => (
        <div className="row" key={o.id}><span>Дані доповнення «{o.id}», якого тут немає: записів {o.count}. Вони цілі й беруть участь у копіях.</span>
          <button className="btn small" onClick={act(async () => { await saveFile(`${o.id} дані.json`, exportModuleData(o.id)); toast('Дані збережено'); })}>Зберегти у файл…</button></div>
      ))}
    </React.Fragment>
  );
}
