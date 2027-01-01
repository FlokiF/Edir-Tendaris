// Місця для доповнень: головне меню, бічна панель, сторінка доповнення та категорія налаштувань.
// Поки доповнень немає, жодне з них нічого не показує: порожніх розділів і кнопок наперед програма не малює.
import React, { useMemo, useSyncExternalStore } from 'react';
import { activeModules, activate, allPackages, deactivate, install, installedOf, isActive, modulesVersion, onModules, orphans, packageOf, remove, stateOf, update, updateNeeded } from '../lib/modules/registry';
import { permissionLabel, type Permission } from '../lib/modules/manifest';
import { docsOf, exportModuleData } from '../lib/modules/exchange';
import { hostFor } from '../lib/modules/host';
import { enabled } from '../lib/features';
import { saveFile } from '../files';
import { session, switchUniverse, toMenu } from '../lib/session';
import { play } from '../lib/sounds';
import Select from './Select';
import { prefKey } from '../lib/modules/host';
import { Row, Switch } from './SettingRows';
import { confirmBox, go, oops, toast, usePref, Empty } from '../ui';
import Icon, { iconOr } from './Icon';

export const useModules = () => useSyncExternalStore(onModules, modulesVersion);
/** Чи є що показувати взагалі. */
export const hasModules = () => enabled('modules') && (allPackages().length > 0 || orphans().length > 0);
const routeTo = (id: string, view: string) => `mod-${id}-${view}`;
const nameById = (id: string) => packageOf(id)?.manifest.name || id;

/* ---------- Простір доповнення ---------- */
// Доповнення — окреме місце, а не розділ редактора всесвіту: у нього своя бічна панель. Усесвіт під ним той самий.
let space = '', lastPage = '';
/** Де ми зараз: id доповнення або порожньо (редактор). Налаштування відкриваються там, звідки їх покликали. */
export function spaceOf(route: string, settings: boolean): string {
  const [first, id] = route.split('-');
  if (first === 'mod') { if (isActive(id)) { space = id; lastPage = route; } else space = ''; } else if (!settings) space = '';
  if (space && !isActive(space)) space = '';
  return space;
}
/** Сторінка доповнення, з якої вийшли до запису бібліотеки: туди веде «Повернутися». */
export const wayBack = () => (lastPage && isActive(lastPage.split('-')[1]) ? { route: lastPage, name: nameById(lastPage.split('-')[1]).split(' — ')[0] } : null);

/** У редакторі всесвіту від доповнення — лише вхід. */
export function ModuleNav({ icons, close }: { icons: boolean; close: () => void }) {
  useModules();
  const active = activeModules().filter((p) => p.manifest.views.length);
  if (!active.length) return null;
  return (
    <div className="nav-block" data-modules>
      <div className="nav-head"><span className="nav-head-in"><Icon name="module" size={15} /><span className="nav-label">Доповнення</span></span></div>
      {active.map(({ manifest: m }) => { const name = m.name.split(' — ')[0]; return <button key={m.id} className="nav" data-enter={m.id} data-hint={icons ? name : undefined} title={icons ? undefined : m.description} onClick={() => { close(); play('windowOpen'); go(lastPage.startsWith(`mod-${m.id}-`) ? lastPage : routeTo(m.id, m.views[0].id)); }}><Icon name={iconOr(m.icon)} /><span className="nav-label">{name}</span></button>; })}
    </div>
  );
}
/** Бічна панель доповнення: лише його сторінки, усесвіт, у якому воно працює, і виходи. */
export function ModuleSidebar({ id, route, open, close }: { id: string; route: string; open: boolean; close: () => void }) {
  useModules();
  const [mode, setMode] = usePref<'full' | 'icons'>('nav-mode', 'full'), icons = mode === 'icons', m = packageOf(id)!.manifest, [name, more] = m.name.split(' — '), [p0, , view] = route.split('-');
  const worlds = session.universes.filter((u) => !u.archived), to = (r: string) => { close(); go(r); };
  return (
    <nav className={`sidebar module-space${open ? ' open' : ''}${icons ? ' rail' : ''}`} data-space={id} aria-label={name}>
      <div className="brand"><Icon name={iconOr(m.icon)} size={22} /><span className="wordy">{name}{more && <small>{more}</small>}</span></div>
      <button className="nav home-menu" data-hint={icons ? 'Головне меню' : undefined} onClick={() => void toMenu().catch(oops)}><Icon name="menu" /><span className="nav-label">Головне меню</span></button>
      <button className="nav" data-hint={icons ? 'Редактор усесвіту' : undefined} onClick={() => { play('windowClose'); to('home'); }}><Icon name="left" /><span className="nav-label">Редактор усесвіту</span></button>
      <div className="world module-world"><span className="world-sub">Усесвіт гри</span>{worlds.length > 1
        ? <Select aria-label="Усесвіт гри" value={session.universe?.id || ''} onChange={(e) => void switchUniverse(e.target.value, routeTo(id, m.views[0].id)).catch(oops)}>{worlds.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
        : <span className="world-name">{session.universe?.name}</span>}</div>
      <div className="nav-block">{m.views.map((v) => <button key={v.id} className="nav" aria-current={p0 === 'mod' && view === v.id ? 'page' : undefined} data-hint={icons ? v.title : undefined} onClick={() => to(routeTo(id, v.id))}><Icon name={iconOr(v.icon)} /><span className="nav-label">{v.title}</span></button>)}</div>
      <span className="spacer" />
      <button className="nav rail-toggle" aria-pressed={icons} data-hint={icons ? 'Розгорнути панель' : undefined} onClick={() => setMode(icons ? 'full' : 'icons')}><Icon name={icons ? 'widen' : 'narrow'} /><span className="nav-label">Згорнути панель</span></button>
    </nav>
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
