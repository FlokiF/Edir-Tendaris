// Оболонка: бічне меню, маршрути, вкладки розділів, стан збереження.
import { plainText } from './lib/richtext';
import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore, list, get, nameOf, status, canEdit, LINK_TYPES } from './lib/store';
import { sectionOf, areaOf } from './lib/sections';
import { setArea } from './lib/sounds';
import Sidebar from './views/Sidebar';
import { ModulePage, ModuleSidebar, spaceOf, useModules, wayBack } from './views/Modules';
import { Indicators, SettingsButton } from './views/Indicators';
import { AnnalsPage, ChroniclesPage, LexiconPage, OwnPage } from './views/Library';
import { session, onSession, sessionVersion, signOut } from './lib/session';
import AuthScreen from './views/Auth';
import UniversesPage from './views/UniversesPage';
import MainMenu from './views/MainMenu';
import AmbientButton from './views/AmbientButton';
import Icon from './views/Icon';
import { useRoute, go, Overlays, Empty } from './ui';
import { StatePage, createState } from './state';
import { EventSearch, eventsOf } from './timeline';
import { Graph, LinkEditor, NewLink, liveLinks } from './genealogy';
import { EntityPage, SECTIONS } from './entities';
import Overview from './views/Overview';
import SearchPage from './views/SearchPage';
import FamilyTree from './views/FamilyTree';
import DynastyTree from './views/DynastyTree';
import PantheonPage from './views/Pantheon';
import PoliticsPage from './views/Politics';
import WindowButtons from './views/WindowButtons';
import Atlas from './views/Atlas';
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

/** Сторінки, які тепер є категоріями налаштувань. Старі адреси відкривають потрібну категорію. */
const SETTINGS = { options: '', sync: 'sync', backups: 'data', obsidian: 'obsidian', account: 'account', updates: 'updates', server: 'server', discord: 'discord' };
const STATE_TABS = [['states', 'Картки'], ['branches', 'Гілки держав']];

function Shell() {
  useStore();
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  const [p0, p1, p2, p3, p4] = route.split('-');
  const content = useRef(null);
  // Куди повертатися після закриття повноекранного атласу.
  const back = useRef('home');
  if (p0 !== 'history') back.current = route;
  // Новий розділ відкривається з початку сторінки.
  useEffect(() => { setMenu(false); if (content.current) content.current.scrollTop = 0; }, [route]);
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (document.querySelector('[data-in]:not([data-in="editor"])')) return document.querySelector('.content input[type=search]')?.focus(); go('search'); setTimeout(() => document.getElementById('global-search')?.focus(), 0); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  useModules();
  // Доповнення — окремий простір зі своєю панеллю; редактор усесвіту лишається за його межами.
  const space = spaceOf(route, p0 in SETTINGS), back2 = space ? null : wayBack();
  const tabs = sectionOf(route)?.id === 'states' && p0 !== 's' ? STATE_TABS : null;
  let page;
  if (p0 === 's') page = <StatePage id={p1} tab={p2 || 'road'} eventId={p3} />;
  else if (p0 === 'states') page = <StatesPage />;
  else if (p0 === 'branches') page = <BranchesPage />;
  else if (SECTIONS[p0]) page = <EntityPage key={p0} section={p0} id={p1} />;
  else if (p0 === 'cat') page = <EntityPage key={p1} category={p1} id={p2} />;
  else if (p0 === 'tree') page = <FamilyTree key={p1 || ''} rootId={p1} />;
  else if (p0 === 'dtree') page = <DynastyTree dynastyId={p1} />;
  else if (p0 === 'pantheon') page = <PantheonPage id={p1} />;
  else if (p0 === 'politics') page = <PoliticsPage id={p1} />;
  else if (p0 === 'history') page = <Atlas onClose={() => go(back.current)} />;
  else if (p0 === 'search') page = <SearchPage />;
  else if (p0 in SETTINGS) page = <SettingsPage focus={SETTINGS[p0] || p1 || ''} />;
  else if (p0 === 'gtree') page = <FamilyTree key={`g${p1 || ''}`} rootId={p1} kind="god" />;
  else if (p0 === 'annals') page = <AnnalsPage />;
  else if (p0 === 'chronicles') page = <ChroniclesPage />;
  else if (p0 === 'lexicon') page = <LexiconPage />;
  else if (p0 === 'own') page = <OwnPage />;
  else if (p0 === 'mod') page = <ModulePage id={p1 || ''} view={p2 || ''} arg={p3 || ''} sub={p4 || ''} />;
  else if (p0 === 'universes') page = <UniversesPage />;
  else page = <Overview />;

  useEffect(() => setArea(areaOf(route)), [route]);
  return (
    <div className={`shell ${canEdit() ? '' : 'readonly'}`} data-in={space || 'editor'}>
      {space ? <ModuleSidebar id={space} route={route} open={menu} close={() => setMenu(false)} /> : <Sidebar route={route} open={menu} close={() => setMenu(false)} />}
      {menu && <div className="scrim menu-scrim" onClick={() => setMenu(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="menu-btn" onClick={() => setMenu(!menu)} aria-expanded={menu}><Icon name="more" size={16} /> Розділи</button>
          {back2 && <button className="btn small ghost space-back" onClick={() => go(back2.route)}><Icon name="left" size={14} /> {back2.name}</button>}
          {tabs && (
            <nav className="tabs top" aria-label="Вкладки розділу">
              {tabs.map(([k, t]) => <button key={k} aria-current={p0 === k ? 'page' : undefined} onClick={() => go(k)}>{t}</button>)}
            </nav>
          )}
          <span className="spacer" />
          <AmbientButton />
          {!space && <button className="search-open" onClick={() => go('search')}><Icon name="search" size={15} /> Пошук <kbd>Ctrl K</kbd></button>}
          <Indicators />
          <SettingsButton current={p0 in SETTINGS} />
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
  if (session.phase === 'menu') return <MainMenu />;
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
  if (session.phase === 'ready') return <React.Fragment><Shell /><WindowButtons /></React.Fragment>;
  return <React.Fragment><Gate /><Overlays /><WindowButtons /></React.Fragment>;
}
