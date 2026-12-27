// Генеалогія держав: пошарова схема зв'язків (окрема від хронології).
import React, { useState } from 'react';
import { get, list, create, patch, trash, restore, nameOf, LINK_TYPES } from './lib/store';
import { Field, Zoom, usePan, confirmBox, toast, go, createNamed } from './ui.jsx';
import { eventsOf, dateLabel } from './timeline.jsx';
import Select from './views/Select';

export const liveLinks = () => list('link').filter((l) => get(l.from) && get(l.to));

const W = 180, H = 58, GX = 36, GY = 120;

export function layout(nodes, edges) {
  const ids = nodes.map((n) => n.id);
  const out = Object.fromEntries(ids.map((i) => [i, []]));
  edges.forEach((e) => out[e.from]?.push(e.to));
  // Цикли (напр. відновлення) не враховуються при визначенні рівнів.
  const color = {}, dag = [], order = [];
  const visit = (u) => {
    color[u] = 1;
    out[u].forEach((v) => {
      if (color[v] === 1) return;
      dag.push([u, v]);
      if (!color[v]) visit(v);
    });
    color[u] = 2;
    order.unshift(u);
  };
  const hasIn = new Set(edges.map((e) => e.to));
  [...ids.filter((i) => !hasIn.has(i)), ...ids].forEach((i) => { if (!color[i]) visit(i); });
  const level = Object.fromEntries(ids.map((i) => [i, 0]));
  order.forEach((u) => dag.filter(([a]) => a === u).forEach(([a, b]) => { level[b] = Math.max(level[b], level[a] + 1); }));
  const linked = new Set(edges.flatMap((e) => [e.from, e.to]));
  const layers = [];
  ids.filter((i) => linked.has(i)).forEach((i) => { (layers[level[i]] ||= []).push(i); });
  const pos = {};
  const step = W + GX;
  layers.forEach((layer, L) => {
    const want = layer.map((i, k) => {
      const parents = dag.filter(([, b]) => b === i).map(([a]) => pos[a]?.x).filter((x) => x !== undefined);
      return { i, x: parents.length ? parents.reduce((s, x) => s + x, 0) / parents.length : k * step };
    }).sort((a, b) => a.x - b.x);
    // Розсуваємо вузли, зберігаючи центр групи.
    const placed = [];
    want.forEach((w, k) => placed.push(k ? Math.max(w.x, placed[k - 1] + step) : w.x));
    const shift = placed.length ? (want.reduce((s, w) => s + w.x, 0) - placed.reduce((s, x) => s + x, 0)) / placed.length : 0;
    want.forEach((w, k) => { pos[w.i] = { x: placed[k] + shift, y: L * (H + GY) }; });
  });
  // Держави без зв'язків — окремим рядом унизу.
  const lone = ids.filter((i) => !linked.has(i));
  const base = layers.length * (H + GY);
  lone.forEach((i, k) => { pos[i] = { x: (k % 4) * step, y: base + Math.floor(k / 4) * (H + 24) }; });
  const xs = Object.values(pos).map((p) => p.x), ys = Object.values(pos).map((p) => p.y);
  const minX = Math.min(0, ...xs) - 90;
  Object.values(pos).forEach((p) => { p.x -= minX; p.y += 16; });
  return { pos, width: Math.max(0, ...Object.values(pos).map((p) => p.x)) + W + 90, height: Math.max(0, ...ys) + H + 56 };
}

const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function Graph({ nodes, edges, current, selected, onSelect }) {
  const [z, setZ] = useState(1);
  const pan = usePan();
  const { pos, width, height } = layout(nodes, edges);
  const outN = (id) => edges.filter((e) => e.from === id).length;
  const inN = (id) => edges.filter((e) => e.to === id).length;
  const seen = {};
  return (
    <div className="graph">
      <div className="graph-tools"><Zoom z={z} setZ={setZ} /></div>
      <div className="graph-scroll" {...pan}>
        <svg width={width * z} height={height * z} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Схема зв’язків між державами">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--gold)" /></marker>
          </defs>
          {edges.map((e) => {
            const a = pos[e.from], b = pos[e.to];
            if (!a || !b) return null;
            const key = [e.from, e.to].sort().join();
            const nth = (seen[key] = (seen[key] ?? -1) + 1);
            const down = b.y > a.y;
            const x1 = a.x + W / 2, y1 = a.y + (down ? H : H / 2), x2 = b.x + W / 2, y2 = b.y + (down ? 0 : H / 2);
            let d, lx, ly;
            if (down) {
              const c1 = [x1, y1 + 60], c2 = [x2, y2 - 60];
              d = `M${x1} ${y1}C${c1} ${c2} ${x2} ${y2 - 2}`;
              const t = outN(e.from) >= inN(e.to) ? 0.68 : 0.32;
              const bz = (p0, p1, p2, p3) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3;
              lx = bz(x1, c1[0], c2[0], x2); ly = bz(y1, c1[1], c2[1], y2) + nth * 32;
            } else {
              const side = Math.max(a.x, b.x) + W + 60 + nth * 20;
              d = `M${a.x + W} ${y1}C${side} ${y1} ${side} ${y2} ${b.x + W + 2} ${y2}`;
              lx = side - 24; ly = (y1 + y2) / 2 + nth * 32;
            }
            return (
              <g key={e.id} className={`edge ${selected === e.id ? 'selected' : ''}`} data-click tabIndex="0" role="button" aria-label={`${e.type}: ${nameOf(get(e.from))} → ${nameOf(get(e.to))}`}
                onClick={() => onSelect(e.id)} onKeyDown={(ev) => { if (ev.key === 'Enter') onSelect(e.id); }}>
                <title>{[e.type, e.date, e.reason].filter(Boolean).join(' · ')}</title>
                <path className="hit" d={d} />
                <path className="line" d={d} markerEnd="url(#arrow)" />
                <text x={lx} y={ly} textAnchor="middle">{e.type}</text>
                {e.date && <text className="sub" x={lx} y={ly + 14} textAnchor="middle">{cut(e.date, 24)}</text>}
              </g>
            );
          })}
          {nodes.map((n) => {
            const p = pos[n.id];
            return (
              <g key={n.id} className={`gnode ${n.id === current ? 'current' : ''}`} transform={`translate(${p.x} ${p.y})`} data-click tabIndex="0" role="button" aria-label={nameOf(n)}
                onClick={() => go(`s-${n.id}-road`)} onKeyDown={(ev) => { if (ev.key === 'Enter') go(`s-${n.id}-road`); }}>
                <title>{nameOf(n)}</title>
                <rect width={W} height={H} rx="4" />
                <circle cx={W / 2} cy="0" r="6" />
                <text x={W / 2} y="27" textAnchor="middle">{cut(nameOf(n), 21)}</text>
                <text className="sub" x={W / 2} y="45" textAnchor="middle">{cut([n.type, n.status].filter(Boolean).join(' · '), 28)}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export async function deleteLink(l) {
  if (!(await confirmBox({ title: 'Видалити зв’язок?', text: `${l.type}: ${nameOf(get(l.from))} → ${nameOf(get(l.to))}. Самі держави залишаться.` }))) return false;
  trash(l.id);
  toast('Зв’язок перенесено в кошик', { label: 'Повернути', run: () => restore(l.id) });
  return true;
}

export function LinkEditor({ link }) {
  const l = link;
  const set = (k) => (v) => patch(l.id, { [k]: v });
  const states = list('state');
  const events = eventsOf(l.from);
  return (
    <div className="card link-card">
      <div className="form">
        <div className="field">
          <label htmlFor={`${l.id}f`}>Попередник</label>
          <Select id={`${l.id}f`} value={l.from} onChange={(e) => patch(l.id, { from: e.target.value, eventId: '' })}>
            {states.filter((s) => s.id !== l.to).map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}
          </Select>
        </div>
        <div className="field">
          <label htmlFor={`${l.id}t`}>Наступник</label>
          <Select id={`${l.id}t`} value={l.to} onChange={(e) => set('to')(e.target.value)}>
            {states.filter((s) => s.id !== l.from).map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}
          </Select>
        </div>
        <div className="field">
          <label htmlFor={`${l.id}k`}>Тип зв’язку</label>
          <Select id={`${l.id}k`} value={l.type} onChange={(e) => set('type')(e.target.value)}>
            {LINK_TYPES.map((t) => <option key={t}>{t}</option>)}
          </Select>
        </div>
        <Field label="Дата" value={l.date} onChange={set('date')} />
        <Field label="Причина" value={l.reason} onChange={set('reason')} long rows={2} />
        <Field label="Територіальне походження" value={l.territory} onChange={set('territory')} long rows={2} />
        <Field label="Нотатки" value={l.notes} onChange={set('notes')} long rows={2} />
        <div className="field wide">
          <label htmlFor={`${l.id}e`}>Показати розгалуження біля події попередника</label>
          <Select id={`${l.id}e`} value={l.eventId} onChange={(e) => set('eventId')(e.target.value)}>
            <option value="">(в кінці хронології)</option>
            {events.map((e) => <option key={e.id} value={e.id}>{[dateLabel(e), nameOf(e)].filter(Boolean).join(' — ')}</option>)}
          </Select>
        </div>
      </div>
      <div className="row">
        <button className="btn ghost" onClick={() => go(`s-${l.from}-road`)}>До попередника</button>
        <button className="btn ghost" onClick={() => go(`s-${l.to}-road`)}>До наступника</button>
        <span className="spacer" />
        <button className="btn danger ghost" onClick={() => deleteLink(l)}>Видалити зв’язок</button>
      </div>
    </div>
  );
}

// Форма нового зв'язку: з наявною державою або зі створенням нащадка.
export function NewLink({ state }) {
  const states = list('state');
  const [mode, setMode] = useState(null); // 'child' | 'existing'
  const [name, setName] = useState('');
  const [other, setOther] = useState('');
  const [dirn, setDirn] = useState('out');
  const [type, setType] = useState('Розпад');
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [territory, setTerritory] = useState('');
  const others = states.filter((s) => s.id !== state?.id);
  const open = (m) => { setMode(m); setName(''); setOther(''); setDate(''); setReason(''); setTerritory(''); };
  const [from, setFrom] = useState('');
  const source = state?.id || from;
  const canSave = mode === 'child' ? !!source : !!source && !!other && source !== other;
  const save = async () => {
    const target = mode === 'child' ? await createNamed('state', name) : other;
    if (!target) return;
    if (target === source) return toast('Держава не може бути власним нащадком.');
    const forward = mode === 'child' || dirn === 'out';
    create('link', { from: forward ? source : target, to: forward ? target : source, type, date, reason, territory });
    toast(mode === 'child' ? 'Державу-нащадка додано' : 'Зв’язок додано', mode === 'child' ? { label: 'Відкрити', run: () => go(`s-${target}-info`) } : null);
    setMode(null);
  };
  if (!mode) {
    return (
      <div className="row">
        <button className="btn primary" onClick={() => open('child')}>{state ? 'Створити нащадка' : 'Нова держава-нащадок'}</button>
        <button className="btn" onClick={() => open('existing')} disabled={states.length < 2}>Пов’язати наявні держави</button>
      </div>
    );
  }
  return (
    <div className="card">
      <h4>{mode === 'child' ? 'Нова держава-нащадок' : 'Новий зв’язок'}</h4>
      <div className="form">
        {!state && (
          <div className="field">
            <label htmlFor="nl-from">Попередник</label>
            <Select id="nl-from" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Оберіть державу</option>
              {states.map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}
            </Select>
          </div>
        )}
        {mode === 'child' ? <Field label="Назва нащадка" value={name} onChange={setName} placeholder="можна додати пізніше" /> : (
          <React.Fragment>
            {state && (
              <div className="field">
                <label htmlFor="nl-dir">Інша держава є</label>
                <Select id="nl-dir" value={dirn} onChange={(e) => setDirn(e.target.value)}>
                  <option value="out">наступником цієї</option>
                  <option value="in">попередником цієї</option>
                </Select>
              </div>
            )}
            <div className="field">
              <label htmlFor="nl-other">{state ? 'Держава' : 'Наступник'}</label>
              <Select id="nl-other" value={other} onChange={(e) => setOther(e.target.value)}>
                <option value="">Оберіть державу</option>
                {others.filter((s) => s.id !== source).map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}
              </Select>
            </div>
          </React.Fragment>
        )}
        <div className="field">
          <label htmlFor="nl-type">Тип зв’язку</label>
          <Select id="nl-type" value={type} onChange={(e) => setType(e.target.value)}>{LINK_TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
        </div>
        <Field label="Дата" value={date} onChange={setDate} />
        <Field label="Причина" value={reason} onChange={setReason} long rows={2} />
        <Field label="Територіальне походження" value={territory} onChange={setTerritory} long rows={2} />
      </div>
      <div className="row end">
        <button className="btn ghost" onClick={() => setMode(null)}>Скасувати</button>
        <button className="btn primary" disabled={!canSave} onClick={save}>{mode === 'child' ? 'Створити' : 'Пов’язати'}</button>
      </div>
    </div>
  );
}
