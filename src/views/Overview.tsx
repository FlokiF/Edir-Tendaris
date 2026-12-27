// Огляд всесвіту: лише найпотрібніше.
import React from 'react';
import { list, projectName, create, KIND_LABEL, nameOf, project, type Entity } from '../lib/store';
import { cards, yearsOf } from '../lib/refs';
import { go, hrefFor } from '../ui';
import { createState } from '../state';
import { dateLabel, allEvents } from '../timeline';
import MigrationNotice from './MigrationNotice';
import { when } from './Extras';

export default function Overview() {
  const recent = [...cards()].sort((a, b) => b.u - a.u).slice(0, 8);
  const events = allEvents()
    .map((e, i) => ({ e, y: yearsOf(e)?.[1] ?? null, i }))
    .sort((a, b) => (b.y ?? -Infinity) - (a.y ?? -Infinity) || b.i - a.i)
    .slice(0, 6).map((x) => x.e);
  const counts: [string, string, number][] = [
    ['states', 'Держави', list('state').length],
    ['chars', 'Персонажі', list('character').length],
    ['dyns', 'Династії', list('dynasty').length],
  ];
  const row = (e: Entity, meta: string) => (
    <button key={e.id} onClick={() => go(hrefFor(e))}><span className="date">{meta}</span><span>{nameOf(e)}</span><span className="muted">{KIND_LABEL[e.kind]}</span></button>
  );
  const empty = !cards().length;
  return (
    <div className="page">
      <h1>{projectName() || 'Огляд всесвіту'}</h1>
      <MigrationNotice />
      <div className="stats">
        {counts.map(([route, label, n]) => <button key={route} className="stat" onClick={() => go(route)}><strong>{n}</strong><span>{label}</span></button>)}
      </div>
      <div className="row">
        <button className="btn primary" onClick={createState}>Нова держава</button>
        <button className="btn" onClick={() => go(`chars-${create('character')}`)}>Новий персонаж</button>
        <button className="btn" onClick={() => go(`dyns-${create('dynasty')}`)}>Нова династія</button>
        <button className="btn ghost" onClick={() => go('tree')}>Сімейні дерева</button>
        <button className="btn ghost" onClick={() => go('history')}>Атлас часу</button>
      </div>
      {empty ? (
        <div className="card">
          <h4>Архів порожній</h4>
          <p>Тут буде лише те, що напишете ви. Якщо у вас є записи в Kingdom Chronicle, перенесіть їх: там «Налаштування → Експортувати проєкт у JSON», тут «Резервні копії → Відновити з файлу».</p>
          <div className="row"><button className="btn" onClick={() => go('backups')}>Відкрити резервні копії</button></div>
        </div>
      ) : (
        <div className="columns">
          <section><h3>Нещодавно змінені</h3><div className="list">{recent.map((e) => row(e, when(e.u)))}</div></section>
          <section>
            <h3>Останні події хронології</h3>
            {events.length ? <div className="list">{events.map((e) => row(e, dateLabel(e) || 'без дати'))}</div> : <p className="hint">Подій ще немає.</p>}
          </section>
        </div>
      )}
      {!project()?.name && !empty && <p className="hint">Назву всесвіту можна задати в налаштуваннях.</p>}
    </div>
  );
}
