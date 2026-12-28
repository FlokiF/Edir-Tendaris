// Бічна панель: групи вкладок, які згортаються, переставляються й повертаються до типового порядку.
import React, { useState } from 'react';
import { list, get, nameOf, project, projectName, canEdit } from '../lib/store';
import { session, toMenu } from '../lib/session';
import { GROUPS, SECTIONS } from '../lib/sections';
import { layoutOf, moveItem, moveGroup, type NavLayout } from '../lib/nav';
import { play } from '../lib/sounds';
import { go, oops, usePref } from '../ui';
import { ROLE_LABEL } from './UniversesPage';
import Fold from './Fold';
import { ModuleNav } from './Modules';
import Icon, { type IconName } from './Icon';

export interface NavItem { id: string; label: string; icon: IconName; routes: string[]; count: number }

/** Те, що справді показується: розташування акаунта, розділи й власні категорії цього всесвіту, без прихованих. */
export function useNav() {
  const [saved, save] = usePref<NavLayout | null>('nav', null);
  const hidden: string[] = project()?.hidden || [];
  const cats = list('category');
  const layout = layoutOf(saved, hidden.includes('own') ? [] : cats.map((c) => `cat-${c.id}`));
  const item = (id: string): NavItem | null => {
    if (id.startsWith('cat-')) {
      const c = get(id.slice(4));
      return c?.kind === 'category' && !hidden.includes('own') ? { id, label: nameOf(c), icon: 'record', routes: [id], count: list('record').filter((r) => r.categoryId === c.id).length } : null;
    }
    const s = SECTIONS.find((x) => x.id === id);
    return s && !(s.hide && hidden.includes(s.hide)) ? { id, label: s.label, icon: s.icon as IconName, routes: s.routes, count: s.kind ? list(s.kind).length : 0 } : null;
  };
  return { layout, save, item, changed: !!saved };
}

type Drag = { type: 'item' | 'group'; id: string } | null;

export default function Sidebar({ route, open, close }: { route: string; open: boolean; close: () => void }) {
  const { layout, save, item } = useNav();
  const [mode, setMode] = usePref<'full' | 'icons'>('nav-mode', 'full');
  const [drag, setDrag] = useState<Drag>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const [p0, p1] = route.split('-');
  const icons = mode === 'icons';
  const here = (i: NavItem) => i.routes.includes(p0) || (p0 === 'cat' && i.id === `cat-${p1}`);
  const to = (r: string) => { close(); go(r); };
  const half = (e: React.DragEvent) => { const b = e.currentTarget.getBoundingClientRect(); return e.clientY > b.top + b.height / 2; };
  const drop = (e: React.DragEvent, group: string, id: string | null) => {
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();
    const after = id ? half(e) : false;
    if (drag.type === 'group') {
      const ids = layout.map((g) => g.id);
      const i = ids.indexOf(group);
      save(moveGroup(layout, drag.id, id === null && half(e) ? ids[i + 1] ?? null : group));
    } else {
      const items = layout.find((g) => g.id === group)!.items;
      save(moveItem(layout, drag.id, group, id === null ? items[0] ?? null : after ? items[items.indexOf(id) + 1] ?? null : id));
    }
    play('move');
    setDrag(null);
    setOver(null);
  };
  const allow = (e: React.DragEvent, id: string, type: 'item' | 'group') => {
    if (!drag || (drag.type === 'group' && type === 'item')) return;
    e.preventDefault();
    const after = half(e);
    if (over?.id !== id || over.after !== after) setOver({ id, after });
  };
  const start = (d: NonNullable<Drag>) => (e: React.DragEvent) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', d.id); setDrag(d); };
  const mark = (id: string) => (over?.id === id && drag ? (over.after ? ' drop-after' : ' drop-before') : '');
  const end = () => { setDrag(null); setOver(null); };

  const states = list('state');
  return (
    <nav className={`sidebar${open ? ' open' : ''}${icons ? ' rail' : ''}`} aria-label="Розділи">
      <div className="brand"><span className="seal" aria-hidden="true" /><span className="wordy">Едір - Тендаріс</span></div>
      <button className="nav home-menu" data-hint={icons ? 'Головне меню' : undefined} onClick={() => void toMenu().catch(oops)}><Icon name="menu" /><span className="nav-label">Головне меню</span></button>
      <button className="world" aria-current={p0 === 'universes' ? 'page' : undefined} onClick={() => to('universes')} title="Усі всесвіти">
        <span className="world-name">{projectName() || session.universe?.name}</span>
        <span className="world-sub">{canEdit() ? 'усі всесвіти' : ROLE_LABEL.viewer}</span>
      </button>
      <button className="nav" aria-current={p0 === 'home' ? 'page' : undefined} data-hint={icons ? 'Огляд всесвіту' : undefined} onClick={() => to('home')}><Icon name="world" /><span className="nav-label">Огляд всесвіту</span></button>
      {layout.map((g) => {
        const group = GROUPS.find((x) => x.id === g.id)!;
        const items = g.items.map(item).filter((x): x is NavItem => !!x);
        if (!items.length && !drag) return null;
        return (
          <div key={g.id} className="nav-block" onDragEnd={end}>
            <Fold id={`nav.${g.id}`} initial className="nav-group" summaryClass={`nav-head${mark(g.id)}`} summary={(
              <span className="nav-head-in" draggable={!icons} title={icons ? group.label : 'Перетягніть, щоб переставити групу'} onDragStart={start({ type: 'group', id: g.id })} onDragOver={(e) => allow(e, g.id, 'group')} onDrop={(e) => drop(e, g.id, null)}>
                <Icon name={group.icon as IconName} size={15} /><span className="nav-label">{group.label}</span>
              </span>
            )}>
              {items.map((i) => (
                <React.Fragment key={i.id}>
                  <button className={`nav${drag?.id === i.id ? ' dragged' : ''}${mark(i.id)}`} data-nav={i.id} draggable={!icons} aria-current={here(i) ? 'page' : undefined} data-hint={icons ? i.label : undefined}
                    onDragStart={start({ type: 'item', id: i.id })} onDragOver={(e) => allow(e, i.id, 'item')} onDrop={(e) => drop(e, g.id, i.id)} onClick={() => to(i.id)}>
                    <Icon name={i.icon} /><span className="nav-label">{i.label}</span>{i.count > 0 && <span className="count">{i.count}</span>}
                  </button>
                  {i.id === 'states' && !icons && states.length > 0 && here(i) && (
                    <div className="subnav">{states.map((s) => <button key={s.id} aria-current={p0 === 's' && p1 === s.id ? 'page' : undefined} onClick={() => to(`s-${s.id}-road`)}>{nameOf(s)}</button>)}</div>
                  )}
                </React.Fragment>
              ))}
            </Fold>
          </div>
        );
      })}
      <ModuleNav route={route} icons={icons} close={close} />
      <span className="spacer" />
      <button className="nav rail-toggle" aria-pressed={icons} data-hint={icons ? 'Розгорнути панель' : undefined} onClick={() => setMode(icons ? 'full' : 'icons')}><Icon name={icons ? 'widen' : 'narrow'} /><span className="nav-label">Згорнути панель</span></button>
    </nav>
  );
}
