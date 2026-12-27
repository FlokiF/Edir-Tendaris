// Оболонка: бічне меню, маршрути, вкладки розділів, стан збереження.
import { plainText } from './lib/richtext';
import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore, list, get, nameOf, status, project, projectName, settings, canEdit, LINK_TYPES } from './lib/store';
import { session, onSession, sessionVersion, signOut } from './lib/session';
import { updateState, onUpdate, updateVersion } from './lib/updater';
import AuthScreen from './views/Auth';
import UniversesPage, { ROLE_LABEL } from './views/UniversesPage';
import AccountPage from './views/AccountPage';
import UpdatesPage from './views/UpdatesPage';
import { useRoute, go, Overlays, Empty } from './ui';
import { StatePage, createState } from './state';
import { EventSearch, eventsOf } from './timeline';
import { Graph, LinkEditor, NewLink, liveLinks } from './genealogy';
import { EntityPage, SECTIONS } from './entities';
import Overview from './views/Overview';
import SearchPage from './views/SearchPage';
import FamilyTree from './views/FamilyTree';
import DynastyTree from './views/DynastyTree';
import Atlas from './views/Atlas';
import ObsidianPage from './views/ObsidianPage';
import SyncPage from './views/SyncPage';
import BackupsPage from './views/BackupsPage';
import SettingsPage from './views/SettingsPage';
import Select from './views/Select';

function StatesPage() {
  const states = list('state');
  return (
    <div className="page">
      <h1>Держави</h1>
      {!states.length ? (
        <Empty title="Архів чекає на першу державу">
          <p>Тут буде лише те, що напишете ви. Почніть із назви, дати чи однієї події.</p>
          <div className="row center"><button className="btn primary" onClick={createState}>Створити державу</button></div>
        </Empty>
      ) : (
        <React.Fragment>
          <div className="toolbar"><button className="btn primary" onClick={createState}>Створити державу</button><EventSearch /></div>
          <div className="cards">
            {states.map((s) => (
              <button key={s.id} className="card state-card" onClick={() => go(`s-${s.id}-road`)}>
                <span className="name">{nameOf(s)}</span>
                <span className="muted">{[s.type, s.status].filter(Boolean).join(' · ') || 'тип і статус не вказані'}</span>
                {s.summary && <span className="excerpt">{plainText(s.summary)}</span>}
                <span className="meta">{s.fDate ? `Заснування: ${s.fDate} · ` : ''}подій: {eventsOf(s.id).length}</span>
              </button>
            ))}
          </div>
        </React.Fragment>
      )}
    </div>
  );
}

function BranchesPage() {
  const [sel, setSel] = useState(null);
  const [hideLone, setHideLone] = useState(false);
  const [type, setType] = useState('');
  const states = list('state');
  const links = liveLinks().filter((l) => !type || l.type === type);
  const linked = new Set(links.flatMap((l) => [l.from, l.to]));
  const nodes = hideLone || type ? states.filter((s) => linked.has(s.id)) : states;
  const cur = links.find((l) => l.id === sel);
  return (
    <div className="page">
      <h1>Гілки держав</h1>
      <p className="hint">Хто з кого постав. Натисніть на державу, щоб відкрити її, або на лінію, щоб редагувати зв’язок. Перебіг у часі показує «Історія → Атлас часу».</p>
      {!states.length ? (
        <Empty title="Ще немає держав"><button className="btn primary" onClick={createState}>Створити державу</button></Empty>
      ) : (
        <React.Fragment>
          <NewLink />
          <div className="row">
            {states.length > 1 && <label className="check"><input type="checkbox" checked={hideLone} onChange={(e) => setHideLone(e.target.checked)} /> приховати держави без зв’язків</label>}
            <Select aria-label="Тип зв’язку" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">усі типи зв’язків</option>
              {LINK_TYPES.map((t) => <option key={t}>{t}</option>)}
            </Select>
          </div>
          {nodes.length ? <Graph nodes={nodes} edges={links} selected={sel} onSelect={setSel} /> : <Empty title="Таких зв’язків ще немає" />}
          {cur && <LinkEditor key={cur.id} link={cur} />}
          {links.length > 0 && (
            <div className="list">
              {links.map((l) => (
                <button key={l.id} aria-current={sel === l.id ? 'page' : undefined} onClick={() => setSel(l.id)}>
                  <span className="date">{l.date || 'без дати'}</span><span>{nameOf(get(l.from))} → {nameOf(get(l.to))}</span><span className="muted">{l.type}</span>
                </button>
              ))}
            </div>
          )}
        </React.Fragment>
      )}
    </div>
  );
}

// [ключ меню, назва, маршрути, вкладки]
const MENU = [
  ['home', 'Огляд всесвіту', ['home']],
  ['states', 'Держави', ['states', 'branches', 's'], [['states', 'Картки'], ['branches', 'Гілки держав']]],
  ['chars', 'Персонажі', ['chars', 'tree'], [['chars', 'Картки'], ['tree', 'Сімейні дерева']]],
  ['dyns', 'Династії', ['dyns', 'dtree'], [['dyns', 'Картки'], ['dtree', 'Династичні дерева']]],
  ['rels', 'Релігії', ['rels']],
  ['peoples', 'Народи', ['peoples']],
  ['history', 'Історія', ['history', 'events', 'periods', 'wars'], [['history', 'Атлас часу'], ['events', 'Події'], ['periods', 'Періоди'], ['wars', 'Війни та конфлікти']]],
  ['places', 'Географія', ['places']],
  ['orgs', 'Організації', ['orgs']],
];
const TOOLS = [['obsidian', 'Obsidian'], ['sync', 'Синхронізація'], ['backups', 'Резервні копії'], ['options', 'Налаштування']];
const COUNT = { states: 'state', chars: 'character', dyns: 'dynasty', rels: 'religion', peoples: 'people', places: 'place', orgs: 'org' };

function SaveStatus() {
  if (status.error) return <button className="status bad" onClick={() => go('backups')} title={status.error}>Не зберігається! Зробіть копію</button>;
  return <span className={`status ${status.saving ? '' : 'ok'}`} role="status">{status.saving ? 'Зберігаю…' : 'Збережено на комп’ютері'}</span>;
}

function Shell() {
  useStore();
  useSyncExternalStore(onUpdate, updateVersion);
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  const [p0, p1, p2, p3] = route.split('-');
  const content = useRef(null);
  // Куди повертатися після закриття повноекранного атласу.
  const back = useRef('home');
  if (p0 !== 'history') back.current = route;
  // Новий розділ відкривається з початку сторінки.
  useEffect(() => { setMenu(false); if (content.current) content.current.scrollTop = 0; }, [route]);
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); go('search'); setTimeout(() => document.getElementById('global-search')?.focus(), 0); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const hidden = project()?.hidden || [];
  const group = MENU.find((m) => m[2].includes(p0));
  const conflicts = Object.keys(settings.conflicts).length;
  let page;
  if (p0 === 's') page = <StatePage id={p1} tab={p2 || 'road'} eventId={p3} />;
  else if (p0 === 'states') page = <StatesPage />;
  else if (p0 === 'branches') page = <BranchesPage />;
  else if (SECTIONS[p0]) page = <EntityPage key={p0} section={p0} id={p1} />;
  else if (p0 === 'cat') page = <EntityPage key={p1} category={p1} id={p2} />;
  else if (p0 === 'tree') page = <FamilyTree key={p1 || ''} rootId={p1} />;
  else if (p0 === 'dtree') page = <DynastyTree dynastyId={p1} />;
  else if (p0 === 'history') page = <Atlas onClose={() => go(back.current)} />;
  else if (p0 === 'search') page = <SearchPage />;
  else if (p0 === 'obsidian') page = <ObsidianPage />;
  else if (p0 === 'sync') page = <SyncPage />;
  else if (p0 === 'backups') page = <BackupsPage />;
  else if (p0 === 'options') page = <SettingsPage />;
  else if (p0 === 'universes') page = <UniversesPage />;
  else if (p0 === 'account') page = <AccountPage />;
  else if (p0 === 'updates') page = <UpdatesPage />;
  else page = <Overview />;

  const states = list('state');
  const nav = (key, label, current, extra) => (
    <button key={key} className="nav" aria-current={current ? 'page' : undefined} onClick={() => { setMenu(false); go(key); }}>{label}{extra}</button>
  );
  return (
    <div className={`shell ${canEdit() ? '' : 'readonly'}`}>
      <nav className={`sidebar ${menu ? 'open' : ''}`} aria-label="Розділи">
        <div className="brand"><span className="seal" aria-hidden="true" /><span>Едір - Тендаріс</span></div>
        <button className="world" aria-current={p0 === 'universes' ? 'page' : undefined} onClick={() => { setMenu(false); go('universes'); }} title="Усі всесвіти">
          <span className="world-name">{projectName() || session.universe?.name}</span>
          <span className="world-sub">{canEdit() ? 'усі всесвіти' : ROLE_LABEL.viewer}</span>
        </button>
        {MENU.filter(([k]) => !hidden.includes(k)).map(([k, label, routes]) => {
          const n = COUNT[k] ? list(COUNT[k]).length : 0;
          return (
            <React.Fragment key={k}>
              {nav(k, label, routes.includes(p0), n > 0 && <span className="count">{n}</span>)}
              {k === 'states' && states.length > 0 && routes.includes(p0) && (
                <div className="subnav">{states.map((s) => <button key={s.id} aria-current={p0 === 's' && p1 === s.id ? 'page' : undefined} onClick={() => { setMenu(false); go(`s-${s.id}-road`); }}>{nameOf(s)}</button>)}</div>
              )}
            </React.Fragment>
          );
        })}
        {list('category').map((c) => (
          <button key={c.id} className="nav" aria-current={p0 === 'cat' && p1 === c.id ? 'page' : undefined} onClick={() => { setMenu(false); go(`cat-${c.id}`); }}>{nameOf(c)}</button>
        ))}
        <div className="nav-sep" />
        {TOOLS.filter(([k]) => !hidden.includes(k)).map(([k, label]) => nav(k, label, p0 === k, k === 'sync' && conflicts > 0 && <span className="count alert" title="Конфлікти синхронізації">{conflicts}</span>))}
        <div className="nav-sep" />
        {nav('account', session.account?.nickname || 'Акаунт', p0 === 'account')}
        {nav('updates', 'Оновлення програми', p0 === 'updates', updateState.check?.available && <span className="count alert" title="Є нова версія">{updateState.check.version}</span>)}
      </nav>
      {menu && <div className="scrim menu-scrim" onClick={() => setMenu(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="menu-btn" onClick={() => setMenu(!menu)} aria-expanded={menu}>☰ Розділи</button>
          {group?.[3] && (
            <nav className="tabs top" aria-label="Вкладки розділу">
              {group[3].map(([k, t]) => <button key={k} aria-current={p0 === k ? 'page' : undefined} onClick={() => go(k)}>{t}</button>)}
            </nav>
          )}
          <span className="spacer" />
          <button className="search-open" onClick={() => go('search')}>Пошук <kbd>Ctrl K</kbd></button>
          <SaveStatus />
        </header>
        {!canEdit() && <div className="readonly-note" role="note">У цьому всесвіті у вас доступ лише для перегляду.</div>}
        <main className="content" ref={content}>{page}</main>
      </div>
      <Overlays />
    </div>
  );
}

function Gate() {
  if (session.phase === 'auth') return <AuthScreen />;
  if (session.phase === 'choose') {
    return (
      <div className="gate wide">
        <div className="gate-brand"><span className="seal" aria-hidden="true" /> Едір - Тендаріс</div>
        <div className="row center"><span className="muted">Акаунт: {session.account?.nickname}</span><button className="btn small ghost" onClick={() => void signOut()}>Вийти / змінити акаунт</button></div>
        <UniversesPage />
      </div>
    );
  }
  if (session.phase === 'error') {
    return (
      <div className="page narrow">
        <h1>Базу не вдалося відкрити</h1>
        <p>Програма нічого не записувала й не змінювала. Закрийте інші копії програми та спробуйте ще раз. Знімки бази лежать у папці backups поруч із базою.</p>
        <p className="path">{status.loadError || session.error}</p>
        <button className="btn" onClick={() => void signOut().then(() => location.reload())}>Увійти з іншим акаунтом</button>
      </div>
    );
  }
  return <div className="page"><p className="muted">Відкриваю архів…</p></div>;
}

export default function App() {
  useSyncExternalStore(onSession, sessionVersion);
  if (session.phase === 'ready') return <Shell />;
  return <React.Fragment><Gate /><Overlays /></React.Fragment>;
}
