// Хронологія держави та картка події.
import { plainText } from './lib/richtext';
import React, { useState, useEffect } from 'react';
import { get, list, create, patch, patchMany, trash, restore, nameOf, project } from './lib/store';
import { parseYear } from './lib/dates';
import { Field, Picker, Empty, Zoom, usePan, usePref, confirmBox, toast, go } from './ui.jsx';
import { PlacesField } from './views/Geo';
import Extras from './views/Extras';
import Related from './views/Related';
import Icon from './views/Icon';
import Select from './views/Select';

export const EVENT_TYPES = ['Заснування', 'Війна', 'Революція', 'Династична зміна', 'Релігійна реформа', 'Катастрофа', 'Відкриття', 'Розпад', 'Об’єднання', 'Угода'];

export const dateLabel = (ev) => [ev.dateStart.trim(), ev.dateEnd.trim()].filter(Boolean).join(' — ');
export const allEvents = () => list('event').sort((a, b) => a.order - b.order || a.c - b.c);
export const eventsOf = (stateId) => (stateId ? allEvents().filter((e) => (e.stateId === stateId ? get(stateId) : e.stateIds.includes(stateId))) : allEvents());

function toneOf(type) {
  const t = type.toLowerCase();
  if (/війн|катастроф|розпад|револ|повстан|битв/.test(t)) return 'strife';
  if (/заснув|коронац|об.єдн|віднов/.test(t)) return 'found';
  return '';
}

// Нова подія між двома сусідніми. Якщо проміжок вичерпано, перенумеровуємо.
function orderBetween(before, after) {
  if (!before && !after) { const all = allEvents(); return all.length ? all[all.length - 1].order + 1000 : 1000; }
  if (!before) return after.order - 1000;
  if (!after) return before.order + 1000;
  if (after.order - before.order < 0.001) {
    patchMany(allEvents().map((e, i) => [e.id, { order: (i + 1) * 1000 }]));
    return orderBetween(get(before.id), get(after.id));
  }
  return (before.order + after.order) / 2;
}
export function addEvent(stateId, before, after) {
  // У кінець цієї держави: одразу після її останньої події.
  if (before && !after) {
    const all = allEvents();
    after = all[all.findIndex((e) => e.id === before.id) + 1] || null;
  }
  const id = create('event', { stateId, order: orderBetween(before, after) });
  go(`s-${stateId}-road-${id}`);
}
function placeAfter(events, id, targetId) {
  const rest = events.filter((e) => e.id !== id);
  const i = targetId ? rest.findIndex((e) => e.id === targetId) : -1;
  const before = rest[i] || null;
  let after;
  if (before) { const all = allEvents().filter((e) => e.id !== id); after = all[all.findIndex((e) => e.id === before.id) + 1] || null; }
  else after = rest[0] || null;
  patch(id, { order: orderBetween(before, after) });
}
function move(events, id, dir) {
  const i = events.findIndex((e) => e.id === id);
  const j = i + dir;
  if (j < 0 || j >= events.length) return;
  placeAfter(events, id, dir < 0 ? events[j - 1]?.id || '' : events[j].id);
}

export async function deleteEvent(ev) {
  if (!(await confirmBox({ title: `Видалити «${nameOf(ev)}»?`, text: 'Подія потрапить до кошика в налаштуваннях, звідки її можна повернути.' }))) return false;
  trash(ev.id);
  toast('Подію перенесено в кошик', { label: 'Повернути', run: () => restore(ev.id) });
  return true;
}

export function searchEvents(query, events) {
  const q = query.trim().toLocaleLowerCase('uk');
  if (!q) return [];
  return events.filter((e) => [e.title, e.dateStart, e.dateEnd, e.period].join(' \n ').toLocaleLowerCase('uk').includes(q));
}

export function EventSearch({ stateId }) {
  const [q, setQ] = useState('');
  const [everywhere, setEverywhere] = useState(!stateId);
  const pool = everywhere || !stateId ? allEvents() : eventsOf(stateId);
  const found = searchEvents(q, pool);
  const open = (e) => {
    const sid = stateId && (e.stateId === stateId || e.stateIds.includes(stateId)) ? stateId : get(e.stateId) ? e.stateId : e.stateIds.find(get);
    setQ('');
    go(sid ? `s-${sid}-road-${e.id}` : `events-${e.id}`);
  };
  return (
    <div className="search">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук подій за назвою чи датою" aria-label="Пошук подій за назвою чи датою" />
      {q.trim() && (
        <div className="results">
          {stateId && <label className="check"><input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} /> у всіх державах</label>}
          {found.length === 0 && <p className="muted">Нічого не знайдено.</p>}
          {found.map((e) => (
            <button key={e.id} onClick={() => open(e)}>
              <span className="date">{dateLabel(e) || 'без дати'}</span>
              <span>{nameOf(e)}</span>
              {(everywhere || !stateId) && <span className="muted">{nameOf(get(e.stateId))}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Fork({ links, dir }) {
  return (
    <div className={`fork ${dir}`}>
      <span className="fork-title">{dir === 'in' ? 'Походить від' : 'Далі'}</span>
      <div className="fork-arms">
        {links.map((l) => {
          const other = get(dir === 'in' ? l.from : l.to);
          return (
            <button key={l.id} className="fork-node" onClick={() => go(`s-${other.id}-road`)} title={l.reason || l.type}>
              <span className="dot small" />
              <span className="fork-name">{nameOf(other)}</span>
              <span className="muted">{[l.type, l.date].filter(Boolean).join(', ')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Timeline({ state, eventId }) {
  const sid = state.id;
  const events = eventsOf(sid);
  const [z, setZ] = usePref('zoom', 1);
  const [dir, setDir] = usePref('dir', 'v');
  const pan = usePan();
  const links = list('link').filter((l) => get(l.from) && get(l.to));
  const outs = links.filter((l) => l.from === sid);
  const ins = links.filter((l) => l.to === sid);
  const onTimeline = (l) => events.some((e) => e.id === l.eventId);
  const hasFounding = state.fDate || state.fFounders || state.fFounderIds.length;
  const showFounding = hasFounding && !events.some((e) => e.stateId === sid && /заснув/i.test(e.type));
  const eras = project()?.eras || [];
  const keyed = events.filter((e) => parseYear(e.dateStart, eras, e.sortYear) !== null);

  useEffect(() => {
    if (!eventId) return;
    const el = document.getElementById(`node-${eventId}`);
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [eventId, dir]);

  const sortByKey = async () => {
    if (!(await confirmBox({ title: 'Впорядкувати за роками?', text: `${keyed.length} подій з відомим роком поміняються місцями між собою. Решта залишаться де були.`, ok: 'Впорядкувати' }))) return;
    const slots = keyed.map((e) => e.order).sort((a, b) => a - b);
    const sorted = [...keyed].sort((a, b) => parseYear(a.dateStart, eras, a.sortYear) - parseYear(b.dateStart, eras, b.sortYear));
    patchMany(sorted.map((e, i) => [e.id, { order: slots[i] }]));
  };

  const insert = (i) => (
    <div className="gap" key={`gap-${i}`}>
      <button className="insert" title="Додати подію тут" aria-label="Додати подію в це місце" onClick={() => addEvent(sid, events[i - 1] || null, events[i] || null)}>+</button>
    </div>
  );

  return (
    <div className="timeline">
      <div className="toolbar">
        <button className="btn primary" onClick={() => addEvent(sid, events[events.length - 1] || null, null)}>Додати подію</button>
        <EventSearch stateId={sid} />
        <Zoom z={z} setZ={setZ} />
        <div className="seg" role="group" aria-label="Напрямок хронології">
          <button aria-pressed={dir === 'v'} onClick={() => setDir('v')}>Вертикально</button>
          <button aria-pressed={dir === 'h'} onClick={() => setDir('h')}>Горизонтально</button>
        </div>
        {keyed.length > 1 && <button className="btn ghost" onClick={sortByKey}>Впорядкувати за роком</button>}
      </div>

      {!events.length && !showFounding && !ins.length && !outs.length ? (
        <Empty title="Хронологія поки порожня">
          <p>Кожна подія стане круглою точкою на цій дорозі. Дати можна писати у власному літочисленні.</p>
          <button className="btn primary" onClick={() => addEvent(sid, null, null)}>Додати першу подію</button>
        </Empty>
      ) : (
        <div className={`road ${events.length > 150 ? 'calm ' : ''}${dir} ${z <= 0.6 ? 'compact' : ''} ${z >= 1.2 ? 'detail' : ''}`} style={{ '--z': z }} {...pan}>
          <div className="track">
            {ins.filter((l) => !onTimeline(l)).length > 0 && <Fork dir="in" links={ins.filter((l) => !onTimeline(l))} />}
            {showFounding ? (
              <button className="node founding" onClick={() => go(`s-${sid}-info`)} title="Заснування (з відомостей про державу)">
                <span className="date">{state.fDate || 'без дати'}</span>
                <span className="dot" />
                <span className="body"><span className="title">Заснування</span><span className="type">з відомостей держави</span></span>
              </button>
            ) : null}
            {insert(0)}
            {events.map((e, i) => {
              const forks = outs.filter((l) => l.eventId === e.id);
              const origins = ins.filter((l) => l.eventId === e.id);
              return (
                <React.Fragment key={e.id}>
                  <div className="step">
                    {origins.length > 0 && <Fork dir="in" links={origins} />}
                    <div className="node-wrap">
                      <button id={`node-${e.id}`} className={`node ${toneOf(e.type)} ${e.id === eventId ? 'selected' : ''} ${e.stateId !== sid ? 'foreign' : ''}`}
                        onClick={() => go(`s-${sid}-road-${e.id}`)} title={nameOf(e)} data-tip={nameOf(e)}>
                        <span className="date">{dateLabel(e) || 'без дати'}</span>
                        <span className="dot" />
                        <span className="body">
                          <span className="title">{nameOf(e)}</span>
                          <span className="type">{[e.type, e.period, e.stateId !== sid && `подія держави «${nameOf(get(e.stateId))}»`].filter(Boolean).join(' · ')}</span>
                          {e.desc && <span className="excerpt">{plainText(e.desc).slice(0, 220)}</span>}
                        </span>
                      </button>
                      <span className="movers">
                        <button disabled={i === 0} onClick={() => move(events, e.id, -1)} aria-label="Перемістити раніше" title="Раніше"><Icon name={dir === 'v' ? 'up' : 'left'} size={14} /></button>
                        <button disabled={i === events.length - 1} onClick={() => move(events, e.id, 1)} aria-label="Перемістити пізніше" title="Пізніше"><Icon name={dir === 'v' ? 'down' : 'right'} size={14} /></button>
                      </span>
                    </div>
                    {forks.length > 0 && <Fork dir="out" links={forks} />}
                  </div>
                  {insert(i + 1)}
                </React.Fragment>
              );
            })}
            {outs.filter((l) => !onTimeline(l)).length > 0 && <Fork dir="out" links={outs.filter((l) => !onTimeline(l))} />}
          </div>
        </div>
      )}
    </div>
  );
}

export function EventDrawer({ stateId, event, onClose }) {
  const e = event;
  const set = (k) => (v) => patch(e.id, { [k]: v });
  const events = eventsOf(stateId);
  const i = events.findIndex((x) => x.id === e.id);
  const close = onClose || (() => go(`s-${stateId}-road`));
  useEffect(() => {
    const k = (ev) => { if (ev.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [stateId]);
  return (
    <aside className="drawer" aria-label="Картка події">
      <div className="drawer-head">
        <span className="kicker">Картка події</span>
        <button className="btn small" onClick={close}>Готово</button>
      </div>
      <div className="drawer-body" key={e.id}>
        <div className="form">
          <Field label="Назва події" value={e.title} onChange={set('title')} long rows={1} />
          <Field label="Дата початку" value={e.dateStart} onChange={set('dateStart')} placeholder="у вашому літочисленні" />
          <Field label="Дата завершення" value={e.dateEnd} onChange={set('dateEnd')} placeholder="необов’язково" />
          <Field label="Історичний період" value={e.period} onChange={set('period')} />
          <Field label="Тип події" value={e.type} onChange={set('type')} suggestions={EVENT_TYPES} />
          <Field label="Рік на осі (число)" value={e.sortYear} onChange={set('sortYear')} placeholder="якщо з дати не видно" />
          <Field label="Паралельна лінія" value={e.line} onChange={set('line')} placeholder="порожньо = головна" suggestions={[...new Set(events.map((x) => x.line).filter(Boolean))]} />
          <Picker label="Держава, якій належить подія" kind="state" single ids={e.stateId ? [e.stateId] : []} onChange={(v) => { patch(e.id, { stateId: v[0] || '' }); if (stateId) go(v[0] ? `s-${v[0]}-road-${e.id}` : `events-${e.id}`); }} />
          <Field label="Опис події" value={e.desc} onChange={set('desc')} long rows={6} />
          <Field label="Причини" value={e.causes} onChange={set('causes')} long />
          <Field label="Наслідки" value={e.effects} onChange={set('effects')} long />
          <Field label="Учасники" value={e.participants} onChange={set('participants')} long rows={2} />
          <Picker label="Пов’язані персонажі" kind="character" ids={e.characterIds} onChange={set('characterIds')} />
          <Picker label="Пов’язані держави" kind="state" ids={e.stateIds} exclude={[e.stateId]} onChange={set('stateIds')} />
          <Picker label="Пов’язані династії" kind="dynasty" ids={e.dynastyIds} onChange={set('dynastyIds')} />
          <PlacesField e={e} />
          <Picker label="Війни та конфлікти" kind="conflict" ids={e.conflictIds} onChange={set('conflictIds')} />
          <Picker label="Організації та фракції" kind="org" ids={e.orgIds} onChange={set('orgIds')} />
          <Field label="Додаткові нотатки" value={e.notes} onChange={set('notes')} long />
        </div>

        <h4>Місце на хронології</h4>
        <div className="form">
          <div className="field">
            <label htmlFor="after">Стоїть після</label>
            <Select id="after" value={i > 0 ? events[i - 1].id : ''} onChange={(ev) => placeAfter(events, e.id, ev.target.value)}>
              <option value="">(на самому початку)</option>
              {events.filter((x) => x.id !== e.id).map((x) => <option key={x.id} value={x.id}>{[dateLabel(x), nameOf(x)].filter(Boolean).join(' — ')}</option>)}
            </Select>
          </div>
        </div>
        <div className="row">
          <button className="btn ghost" disabled={i <= 0} onClick={() => move(events, e.id, -1)}>Раніше</button>
          <button className="btn ghost" disabled={i < 0 || i === events.length - 1} onClick={() => move(events, e.id, 1)}>Пізніше</button>
          <span className="spacer" />
          <button className="btn danger ghost" onClick={async () => { if (await deleteEvent(e)) close(); }}>Видалити подію</button>
        </div>
        <Related e={e} />
        <Extras entity={e} />
      </div>
    </aside>
  );
}
