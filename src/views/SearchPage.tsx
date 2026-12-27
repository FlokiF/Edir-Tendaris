// Глобальний пошук за назвами, альтернативними назвами, датами й текстом.
import React, { useState } from 'react';
import { list, get, nameOf, KIND_LABEL, type Kind } from '../lib/store';
import { search, yearsOf, type Filters } from '../lib/refs';
import { go, hrefFor } from '../ui';
import Select from './Select';

const KINDS: Kind[] = ['state', 'character', 'dynasty', 'event', 'religion', 'people', 'period', 'place', 'conflict', 'org', 'record'];
const blank: Filters = { q: '', kinds: [], stateId: '', dynastyId: '', periodId: '', from: '', to: '' };
let kept: Filters = blank;

export default function SearchPage() {
  const [f, setF] = useState<Filters>(kept);
  const set = (c: Partial<Filters>) => { kept = { ...f, ...c }; setF(kept); };
  const results = search(f);
  const active = results.length > 0 || f.q.trim() || f.kinds.length || f.stateId || f.dynastyId || f.periodId || f.from || f.to;
  const pick = (label: string, key: 'stateId' | 'dynastyId' | 'periodId', kind: Kind) => (
    <Select aria-label={label} value={f[key]} onChange={(e) => set({ [key]: e.target.value })}>
      <option value="">{label}: усі</option>
      {list(kind).map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}
    </Select>
  );
  return (
    <div className="page narrow">
      <h1>Пошук</h1>
      <input id="global-search" type="search" className="search-big" autoFocus value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Назва, інше ім’я, дата або слово з тексту" aria-label="Пошук по всьому всесвіту" />
      <div className="chips">
        {KINDS.map((k) => (
          <button key={k} className="chip toggle" aria-pressed={f.kinds.includes(k)} onClick={() => set({ kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] })}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <div className="row">
        {pick('Держава', 'stateId', 'state')}
        {pick('Династія', 'dynastyId', 'dynasty')}
        {pick('Період', 'periodId', 'period')}
        <input className="year-input" inputMode="numeric" value={f.from} onChange={(e) => set({ from: e.target.value.replace(/[^\d-]/g, '') })} placeholder="з року" aria-label="Від року" />
        <input className="year-input" inputMode="numeric" value={f.to} onChange={(e) => set({ to: e.target.value.replace(/[^\d-]/g, '') })} placeholder="по рік" aria-label="До року" />
        {active ? <button className="btn small ghost" onClick={() => set(blank)}>Скинути</button> : null}
      </div>
      {active ? <p className="muted">Знайдено: {results.length}</p> : <p className="hint">Почніть вводити або оберіть фільтр.</p>}
      <div className="list">
        {results.slice(0, 200).map((e) => {
          const y = yearsOf(e);
          return (
            <button key={e.id} onClick={() => go(hrefFor(e))}>
              <span className="date">{KIND_LABEL[e.kind]}</span><span>{nameOf(e)}</span>
              <span className="muted">{y ? (y[0] === y[1] ? y[0] : `${y[0]} … ${y[1]}`) : ''}{e.kind === 'event' && get(e.stateId) ? ` · ${nameOf(get(e.stateId))}` : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
