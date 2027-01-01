// Глобальний пошук за назвами, альтернативними назвами, датами й текстом.
import React, { useState } from 'react';
import { list, get, canEdit, nameOf, KIND_LABEL, CARD_KINDS, type Kind } from '../lib/store';
import { search, yearsOf, type Filters } from '../lib/refs';
import { findInModules } from '../lib/modules/find';
import { iconOf } from '../lib/sections';
import { go, hrefFor, createNamed } from '../ui';
import Icon, { iconOr, type IconName } from './Icon';
import Select from './Select';

const KINDS = CARD_KINDS;
const blank: Filters = { q: '', kinds: [], stateId: '', dynastyId: '', periodId: '', from: '', to: '' };
let kept: Filters = blank;

export default function SearchPage() {
  const [f, setF] = useState<Filters>(kept);
  const [make, setMake] = useState<Kind>(f.kinds.length === 1 && f.kinds[0] !== 'record' ? f.kinds[0] : 'character');
  const set = (c: Partial<Filters>) => { kept = { ...f, ...c }; setF(kept); };
  const results = search(f);
  // Записи доповнень не мають ні держави, ні років, ні виду бібліотеки: з такими фільтрами їх не показуємо.
  const plain = !f.kinds.length && !f.stateId && !f.dynastyId && !f.periodId && !f.from && !f.to, extra = plain ? findInModules(f.q) : [];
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
          <button key={k} className="chip toggle" aria-pressed={f.kinds.includes(k)} onClick={() => set({ kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] })}><Icon name={iconOf(k) as IconName} size={14} /> {KIND_LABEL[k]}</button>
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
      {active ? <p className="muted">Знайдено: {results.length + extra.length}</p> : <p className="hint">Почніть вводити або оберіть фільтр.</p>}
      {canEdit() && f.q.trim() && (
        <div className="row create-as">
          <span className="muted">Створити «{f.q.trim()}» як</span>
          <Select aria-label="Вид нового запису" value={make} onChange={(e) => setMake(e.target.value as Kind)}>{KINDS.filter((k) => k !== 'record').map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select>
          <button className="btn small" onClick={async () => { const id = await createNamed(make, f.q); if (id) go(hrefFor(get(id)!)); }}><Icon name="add" size={14} /> Створити</button>
        </div>
      )}
      <div className="list">
        {extra.map((x) => <button key={x.doc.id} data-module-hit onClick={() => go(x.route)}><Icon name={iconOr(x.icon)} size={16} /><span className="date">{x.label}</span><span>{nameOf(x.doc)}</span><span className="muted">{x.module}</span></button>)}
        {results.slice(0, 200).map((e) => {
          const y = yearsOf(e);
          return (
            <button key={e.id} onClick={() => go(hrefFor(e))}>
              <Icon name={iconOf(e.kind) as IconName} size={16} /><span className="date">{KIND_LABEL[e.kind]}</span><span>{nameOf(e)}</span>
              <span className="muted">{y ? (y[0] === y[1] ? y[0] : `${y[0]} … ${y[1]}`) : ''}{e.kind === 'event' && get(e.stateId) ? ` · ${nameOf(get(e.stateId))}` : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
