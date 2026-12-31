// Атлас часу: інтерактивна карта історії. Паралельні лінії держав, гілки, періоди та події
// на спільній шкалі років; горизонтально або вертикально. Окремі хронології держав не чіпає.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { list, get, create, nameOf, project, useStore } from '../lib/store';
import { ticks, eraAt, type Era } from '../lib/dates';
import { buildModel, placeLane, shorten, categoryOf, WORLD, type AtlasEvent, type Category, type Model, type Placed } from '../lib/atlas';
import { Empty, go, usePref } from '../ui';
import { EventDrawer } from '../timeline';
import Select from './Select';
import Fold from './Fold';
import Icon from './Icon';
import { animate } from '../lib/motion';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Filter { types: string[]; world: boolean; periods: boolean }
interface View { z: number; year: number | null; c: number }
type Tip = { x: number; y: number; events: AtlasEvent[]; lane: string } | null;

/** Форма вузла залежить від виду події, тож види розрізняються не лише кольором. */
function Glyph({ cat, r }: { cat: Category; r: number }) {
  switch (cat) {
    case 'war': return <path className="shape" d={`M0 ${-r - 1.5}L${r + 1.5} 0L0 ${r + 1.5}L${-r - 1.5} 0Z`} />;
    case 'fall': return <React.Fragment><rect className="shape" x={-r + 0.5} y={-r + 0.5} width={2 * r - 1} height={2 * r - 1} rx="1" /><path className="mark" d={`M${-r / 2} ${-r / 2}L${r / 2} ${r / 2}M${r / 2} ${-r / 2}L${-r / 2} ${r / 2}`} /></React.Fragment>;
    case 'found': return <React.Fragment><circle className="shape" r={r + 1} /><circle className="core" r={r - 3.5} /></React.Fragment>;
    case 'dynasty': return <path className="shape" d={`M${-r - 1} ${r - 1}L${-r - 1} ${-r + 1}L${-r / 2.4} 0L0 ${-r - 1}L${r / 2.4} 0L${r + 1} ${-r + 1}L${r + 1} ${r - 1}Z`} />;
    case 'faith': return <path className="shape" d={`M0 ${-r - 2}L${r + 1} ${r - 1}L${-r - 1} ${r - 1}Z`} />;
    case 'discovery': return <path className="shape" d={Array.from({ length: 10 }, (_, i) => { const a = (Math.PI * i) / 5 - Math.PI / 2, q = i % 2 ? r / 2.2 : r + 2; return `${i ? 'L' : 'M'}${(Math.cos(a) * q).toFixed(1)} ${(Math.sin(a) * q).toFixed(1)}`; }).join('') + 'Z'} />;
    case 'pact': return <path className="shape" d={`M${-r} ${-r / 1.6}L0 ${-r - 1}L${r} ${-r / 1.6}L${r} ${r / 1.6}L0 ${r + 1}L${-r} ${r / 1.6}Z`} />;
    default: return <circle className="shape" r={r} />;
  }
}
const Legend = ({ type }: { type: string }) => <svg width="16" height="16" viewBox="-10 -10 20 20" aria-hidden="true" className={`cat-${categoryOf(type)} legend-glyph`}><Glyph cat={categoryOf(type)} r={6} /></svg>;

function Layers({ filter, setFilter, hidden, setHidden, only }: { filter: Filter; setFilter: (f: Filter) => void; hidden: string[]; setHidden: (h: string[]) => void; only?: string }) {
  const states = list('state');
  const types = [...new Set(list('event').map((e) => String(e.type || '').trim()))].sort((a, b) => a.localeCompare(b, 'uk'));
  const toggle = (list: string[], v: string, on: boolean) => (on ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <div className="atlas-layers" role="dialog" aria-label="Шари та фільтри">
      {!only && (
        <fieldset>
          <legend>Держави</legend>
          <div className="row"><button className="btn small ghost" onClick={() => setHidden([])}>усі</button><button className="btn small ghost" onClick={() => setHidden(states.map((s) => s.id))}>жодна</button></div>
          {states.map((s) => <label className="check" key={s.id}><input type="checkbox" checked={!hidden.includes(s.id)} onChange={(e) => setHidden(toggle(hidden, s.id, e.target.checked))} /> {nameOf(s)}</label>)}
          {!states.length && <span className="muted">Держав ще немає.</span>}
        </fieldset>
      )}
      <fieldset>
        <legend>Шари</legend>
        {!only && <label className="check"><input type="checkbox" checked={filter.world} onChange={(e) => setFilter({ ...filter, world: e.target.checked })} /> світові події</label>}
        <label className="check"><input type="checkbox" checked={filter.periods} onChange={(e) => setFilter({ ...filter, periods: e.target.checked })} /> історичні періоди</label>
      </fieldset>
      <fieldset>
        <legend>Типи подій</legend>
        {types.map((t) => <label className="check" key={t || '-'}><input type="checkbox" checked={!filter.types.includes(t)} onChange={(e) => setFilter({ ...filter, types: toggle(filter.types, t, e.target.checked) })} /> <Legend type={t} /> {t || 'без типу'}</label>)}
        {!types.length && <span className="muted">Подій ще немає.</span>}
      </fieldset>
    </div>
  );
}

export default function Atlas({ only, onClose }: { only?: string; onClose?: () => void }) {
  useStore();
  const [dir, setDir] = usePref<'h' | 'v'>('atlas-dir', 'h');
  const [light, setLight] = usePref('atlas-light', true);
  // Аметистова тема має власне полотно, тож вибір між пергаментом і темним у ній нічого не міняв би.
  const glass = usePref('theme', 'dark')[0] === 'amethyst';
  const [hidden, setHidden] = usePref<string[]>('atlas-hidden', []);
  const [filter, setFilter] = usePref<Filter>('atlas-filter', { types: [], world: true, periods: true });
  const [full, setFull] = useState(!only);
  const [view, setView] = useState<View>({ z: 1, year: null, c: 0 });
  const [size, setSize] = useState({ w: 1000, h: 640 });
  const [tip, setTip] = useState<Tip>(null);
  const [sel, setSel] = useState('');
  const [layers, setLayers] = useState(false);
  const [q, setQ] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const vertical = dir === 'v';
  const eras: Era[] = project()?.eras || [];

  const model: Model = buildModel({
    states: list('state'), events: list('event'), links: list('link'), periods: list('period'), eras, only,
    hiddenStates: new Set(hidden), hiddenTypes: new Set(filter.types), world: filter.world, showPeriods: filter.periods,
  });

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.max(320, el.clientWidth), h: Math.max(240, el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [full]);

  /* ---------- Геометрія: «вздовж» — час, «поперек» — доріжки ---------- */
  const rows = model.periodRows;
  const span = model.max - model.min;
  const alongSize = vertical ? size.h : size.w;
  const crossSize = vertical ? size.w : size.h;
  const A0 = vertical ? 66 : 190; // місце під назви держав
  const C0 = vertical ? 62 + rows * 92 : 34 + rows * 20; // шкала років і назви періодів
  const L = Math.max(120, alongSize - A0 - (vertical ? 40 : 110));
  const count = Math.max(1, model.lanes.length);
  const lane = vertical ? clamp((crossSize - C0 - 10) / count, 180, 300) : clamp((crossSize - C0 - 10) / count, 86, 130);
  const fitK = L / span;
  const maxZ = Math.max(8, 90 / fitK);
  const z = clamp(view.z, 1, maxZ);
  const k = fitK * z;
  const centre = view.year ?? (model.min + model.max) / 2;
  const panA = z === 1 && view.year === null ? 0 : L / 2 - (centre - model.min) * k;
  const crossRoom = crossSize - C0 - 10;
  const panC = clamp(view.c, Math.min(0, crossRoom - count * lane), 0);
  const along = (year: number) => A0 + 20 + panA + (year - model.min) * k;
  const cross = (i: number) => C0 + panC + i * lane + lane / 2;
  const xy = (a: number, c: number): [number, number] => (vertical ? [c, a] : [a, c]);
  const pt = (a: number, c: number) => xy(a, c).map((v) => v.toFixed(1)).join(' ');
  const yearAt = (a: number) => model.min + (a - A0 - 20 - panA) / k;

  /* ---------- Переміщення та масштаб ---------- */
  const geo = useRef({ k, z, maxZ, panC, centre, fitK, A0, L, vertical, min: model.min, max: model.max, lanes: count * lane, crossRoom });
  geo.current = { k, z, maxZ, panC, centre: model.min + (L / 2 - panA) / k, fitK, A0, L, vertical, min: model.min, max: model.max, lanes: count * lane, crossRoom };

  /** da, dc — зсув у пікселях уздовж і поперек осі. */
  const panBy = (da: number, dc: number) => {
    const g = geo.current;
    const year = clamp(g.centre - da / g.k, g.min, g.max);
    const c = clamp(g.panC + dc, Math.min(0, g.crossRoom - g.lanes), 0);
    geo.current = { ...g, centre: year, panC: c };
    setView({ z: g.z, year, c });
  };
  /** Масштаб навколо точки (позиція вздовж осі в пікселях від краю). */
  const zoomTo = (next: number, at?: number) => {
    const g = geo.current;
    const nz = clamp(next, 1, g.maxZ);
    const offset = (at ?? g.A0 + 20 + g.L / 2) - (g.A0 + 20 + g.L / 2);
    const under = g.centre + offset / g.k;
    const year = nz === 1 ? null : clamp(under - offset / (g.fitK * nz), g.min, g.max);
    geo.current = { ...g, z: nz, k: g.fitK * nz, centre: year ?? (g.min + g.max) / 2 };
    setView({ z: nz, year, c: g.panC });
  };
  const fit = () => setView({ z: 1, year: null, c: 0 });
  const centreOn = (year: number, laneIndex: number, zoom?: number) => {
    const nz = clamp(zoom ?? Math.max(geo.current.z, 2), 1, maxZ);
    setView({ z: nz, year, c: clamp(crossRoom / 2 - laneIndex * lane - lane / 2, Math.min(0, crossRoom - count * lane), 0) });
  };

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.atlas-layers')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const g = geo.current;
      if (e.ctrlKey || e.metaKey) return zoomTo(g.z * Math.exp(-e.deltaY * 0.0022), g.vertical ? e.clientY - r.top : e.clientX - r.left);
      // Звичайне коліщатко гортає; якщо поперек гортати нічого — рухає час.
      const scrollable = g.lanes > g.crossRoom;
      let da = -(g.vertical ? e.deltaY : e.deltaX), dc = -(g.vertical ? e.deltaX : e.deltaY);
      if (e.shiftKey || !scrollable) { da = -(e.deltaY + e.deltaX); dc = 0; }
      panBy(da, dc);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [full]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const down = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('.atlas-layers')) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) moved.current = 0;
  };
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    pointers.current.set(e.pointerId, next);
    const dx = next.x - prev.x, dy = next.y - prev.y;
    if (others.length) { // щипок двома пальцями
      const was = Math.hypot(prev.x - others[0].x, prev.y - others[0].y), now = Math.hypot(next.x - others[0].x, next.y - others[0].y);
      moved.current = 99;
      if (was > 10) zoomTo(geo.current.z * (now / was));
      return;
    }
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (moved.current > 4) {
      if (!stage.current!.hasPointerCapture(e.pointerId)) stage.current!.setPointerCapture(e.pointerId);
      setTip(null);
      panBy(vertical ? dy : dx, vertical ? dx : dy);
    }
  };
  const up = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); };
  const clicked = () => moved.current <= 4;

  // Фільтр чи напрям змінює багато ліній одразу: м’який перехід усього малюнка, а не кожної лінії.
  const drawing = useRef<SVGSVGElement>(null);
  useEffect(() => animate(drawing.current, [{ opacity: 0.25 }, { opacity: 1 }], 260), [JSON.stringify([filter, hidden]), dir]);

  const close = () => { if (onClose) onClose(); else setFull(false); };
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element).closest?.('input,textarea,select,[role="combobox"],[contenteditable="true"]');
      if (document.querySelector('.dialog-scrim,.pick-scrim,.portrait-scrim')) return;
      if (e.key === 'Escape') {
        if (layers) setLayers(false);
        else if (!sel) close();
        return;
      }
      if (typing || sel) return;
      if (e.key === '+' || e.key === '=') zoomTo(geo.current.z * 1.5);
      else if (e.key === '-') zoomTo(geo.current.z / 1.5);
      else if (e.key === '0') fit();
      else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? 80 : e.key === 'ArrowRight' ? -80 : 0, dy = e.key === 'ArrowUp' ? 80 : e.key === 'ArrowDown' ? -80 : 0;
        panBy(vertical ? dy : dx, vertical ? dx : dy);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [full, sel, layers, vertical, onClose]);

  /* ---------- Пошук і перехід ---------- */
  const hits = q.trim() ? model.lanes.flatMap((l, i) => l.events.filter((e) => `${e.title} ${e.date}`.toLocaleLowerCase('uk').includes(q.trim().toLocaleLowerCase('uk'))).map((e) => ({ e, i, lane: l })))
    .filter((x, n, all) => all.findIndex((y) => y.e.id === x.e.id) === n).slice(0, 30) : [];
  const jumpTo = (stateId: string) => {
    const i = model.lanes.findIndex((l) => l.stateId === stateId && !l.thread);
    if (i < 0) return;
    const l = model.lanes[i];
    if (l.start === null) return centreOn(centre, i, z);
    const length = Math.max(1, (l.endedAt ?? l.last!) - l.start);
    centreOn(l.start + length / 2, i, clamp((L * 0.8) / length / fitK, 1, maxZ));
  };
  const selected = sel ? get(sel) : null;
  useEffect(() => { if (sel && !get(sel)) setSel(''); });

  /* ---------- Малювання ---------- */
  const from = yearAt(0) - 1, to = yearAt(alongSize) + 1;
  const marks = ticks(Math.floor(from), Math.ceil(to), Math.max(2, Math.round(alongSize / (vertical ? 70 : 110))));
  const labelChars = vertical ? Math.floor((lane - 50) / 7.3) : 26;
  const W = size.w, H = size.h;
  const bend = 34;

  const lifelines = model.lanes.map((l, i) => {
    if (l.start === null) return null;
    const c = cross(i);
    const a = along(l.start);
    const lastA = along(Math.max(l.last!, l.endedAt ?? l.last!));
    const endless = l.key !== WORLD && !l.thread && l.endedAt === null;
    const mainIndex = l.thread ? model.lanes.findIndex((x) => x.stateId === l.stateId && !x.thread) : -1;
    return (
      <g key={l.key} className={`life ${l.key === WORLD ? 'world' : ''} ${l.thread ? 'thread' : ''}`}>
        {l.thread && mainIndex >= 0 && (
          // Паралельна лінія відгалужується від головної й повертається до неї.
          <React.Fragment>
            <path d={`M${pt(a - bend, cross(mainIndex))}C${pt(a - bend / 2, cross(mainIndex))} ${pt(a - bend / 2, c)} ${pt(a, c)}`} />
            <path d={`M${pt(lastA, c)}C${pt(lastA + bend / 2, c)} ${pt(lastA + bend / 2, cross(mainIndex))} ${pt(lastA + bend, cross(mainIndex))}`} />
          </React.Fragment>
        )}
        <path className={l.key === WORLD ? 'faint' : ''} d={`M${pt(a, c)}L${pt(Math.max(a, lastA), c)}`} />
        {endless && lastA < along(model.max) + 20 && <path className="ongoing" d={`M${pt(lastA, c)}L${pt(along(model.max) + 20, c)}`} />}
        {!l.thread && l.key !== WORLD && <circle className="origin" cx={xy(a, c)[0]} cy={xy(a, c)[1]} r="4" />}
        {l.endedAt !== null && <path className="end-mark" d={`M${pt(along(l.endedAt) - 5, c - 6)}L${pt(along(l.endedAt) + 5, c + 6)}M${pt(along(l.endedAt) + 5, c - 6)}L${pt(along(l.endedAt) - 5, c + 6)}`} />}
      </g>
    );
  });

  const branches = model.links.map((l) => {
    const a = along(l.year), c1 = cross(l.from), c2 = cross(l.to);
    const [tx, ty] = xy(a - bend - 6, (c1 + c2) / 2);
    return (
      <g key={l.id} className={`branch ${categoryOf(l.type) === 'war' || l.type === 'Поглинання' ? 'force' : ''}`}>
        <title>{`${l.type}: ${model.lanes[l.from].label} → ${model.lanes[l.to].label}`}</title>
        <path d={`M${pt(a - bend * 1.6, c1)}C${pt(a - bend * 0.5, c1)} ${pt(a - bend, c2)} ${pt(a, c2)}`} />
        <circle cx={xy(a, c2)[0]} cy={xy(a, c2)[1]} r="3.5" />
        <text x={vertical ? tx : tx + 2} y={ty + 4} textAnchor={vertical ? 'middle' : 'end'}>{l.type}</text>
      </g>
    );
  });

  const node = (p: Placed, l: number) => {
    const first = p.events[0];
    const c = cross(l) + p.off;
    const a = A0 + 20 + panA + p.t;
    const [x, y] = xy(a, c);
    const many = p.events.length > 1;
    const active = p.events.some((e) => e.id === sel);
    const show = () => setTip({ x, y, events: p.events, lane: model.lanes[l].sub || model.lanes[l].label });
    const open = () => {
      if (!clicked()) return;
      setTip(null);
      if (many) centreOn(p.events.reduce((s, e) => s + e.year, 0) / p.events.length, l, z * 4);
      else setSel(first.id);
    };
    // Підписи: горизонтально — над чи під лінією, вертикально — праворуч.
    const lx = vertical ? cross(l) + 26 : A0 + 20 + panA + p.labelAt;
    const ly = vertical ? y + 4.5 : cross(l) + (p.side < 0 ? -(p.lift + 14) : p.lift + 23);
    return (
      <React.Fragment key={first.id}>
        {!many && p.side !== 0 && <text className={`label ${active ? 'on' : ''}`} x={lx} y={ly} textAnchor={vertical ? 'start' : 'middle'}>{shorten(first.title, active ? 48 : labelChars)}</text>}
        <g className={`node cat-${first.cat} ${active ? 'selected' : ''}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} tabIndex={0} role="button"
          aria-label={many ? `Подій: ${p.events.length}` : first.title} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') { moved.current = 0; open(); } }}
          onPointerEnter={show} onPointerLeave={() => setTip(null)} onFocus={show} onBlur={() => setTip(null)}>
          <circle className="hit" r="14" />
          {active && <circle className="halo" r="14" />}
          {many ? <React.Fragment><circle className="cluster" r="11" /><text className="count-label" y="4">{p.events.length}</text></React.Fragment> : <Glyph cat={first.cat} r={6.5} />}
        </g>
      </React.Fragment>
    );
  };

  const events = model.lanes.map((l, i) => {
    const placed = placeLane(l.events, k, model.min, { vertical, labelChars, selected: sel, length: span * k });
    const seen = placed.filter((p) => { const a = A0 + 20 + panA + p.t; return a > -60 && a < alongSize + 60; });
    return (
      <g key={l.key}>
        {l.events.filter((e) => e.end !== null).map((e) => <path key={e.id} className={`duration cat-${e.cat}`} d={`M${pt(along(e.year), cross(i))}L${pt(along(e.end!), cross(i))}`} />)}
        {seen.map((p) => node(p, i))}
      </g>
    );
  });

  const empty = model.empty;
  const body = (
    <div className={`atlas-view ${full ? 'full' : 'embedded'}`} role="region" aria-label="Атлас часу">
      <div className="atlas-bar">
        {full && <button className="btn small" onClick={close} title="Esc"><Icon name="close" size={15} /> Закрити</button>}
        <strong className="atlas-title">Атлас часу</strong>
        <div className="seg" role="group" aria-label="Напрямок">
          <button aria-pressed={!vertical} onClick={() => setDir('h')}>Горизонтально</button>
          <button aria-pressed={vertical} onClick={() => setDir('v')}>Вертикально</button>
        </div>
        <div className="seg" role="group" aria-label="Масштаб">
          <button onClick={() => zoomTo(z / 1.5)} disabled={z <= 1} aria-label="Зменшити">−</button>
          <button className="num" onClick={() => zoomTo(1)} title="Скинути масштаб">{Math.round(z * 100)}%</button>
          <button onClick={() => zoomTo(z * 1.5)} disabled={z >= maxZ} aria-label="Збільшити">+</button>
        </div>
        <button className="btn small" onClick={fit}>Вмістити все</button>
        <button className="btn small" aria-expanded={layers} onClick={() => setLayers(!layers)}>Фільтри{(hidden.length && !only) || filter.types.length || !filter.world || !filter.periods ? ' •' : ''}</button>
        <div className="atlas-search">
          <input type="search" placeholder="Пошук події" aria-label="Пошук події на атласі" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { centreOn(hits[0].e.year, hits[0].i); setSel(hits[0].e.id); setQ(''); } }} />
          {q.trim() && (
            <div className="atlas-hits">
              {!hits.length && <span className="muted">Нічого не знайдено на атласі.</span>}
              {hits.map(({ e, i, lane: l }) => <button key={e.id} onClick={() => { centreOn(e.year, i); setSel(e.id); setQ(''); }}><span className="date">{e.date || e.year}</span> {e.title} <span className="muted">{l.sub || l.label}</span></button>)}
            </div>
          )}
        </div>
        {!only && (
          <Select className="atlas-jump" aria-label="Перейти до держави" value="" onChange={(e) => jumpTo(e.target.value)}>
            <option value="">До держави…</option>
            {model.lanes.filter((l) => l.stateId && !l.thread).map((l) => <option key={l.key} value={l.stateId}>{l.label}</option>)}
          </Select>
        )}
        <span className="spacer" />
        {!glass && <button className="btn small ghost" onClick={() => setLight(!light)}>{light ? 'Темний фон' : 'Пергамент'}</button>}
        {full && !only && <React.Fragment>
          <button className="btn small ghost" onClick={() => go('periods')}>Періоди</button>
        </React.Fragment>}
        {!full && <button className="btn small primary" onClick={() => setFull(true)}>На весь екран</button>}
      </div>

      <div className={`atlas-body ${selected ? 'with-drawer' : ''}`}>
        <div className={`atlas-stage ${light ? 'parchment' : ''}`} ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {layers && <Layers filter={filter} setFilter={setFilter} hidden={hidden} setHidden={setHidden} only={only} />}
          {empty ? (
            <Empty title="На осі часу поки нічого немає">
              <p>Точки з’являються, коли в події є рік: число в даті («1204 рік», «5 рік Після Великої Війни») або поле «Рік на осі». Початки епох задаються в налаштуваннях.</p>
              {!list('state').length && !only && <button className="btn" onClick={() => go(`s-${create('state')}-info`)}>Створити державу</button>}
              {(hidden.length > 0 || filter.types.length > 0) && <button className="btn" onClick={() => { setHidden([]); setFilter({ types: [], world: true, periods: true }); }}>Зняти фільтри</button>}
            </Empty>
          ) : (
            <svg ref={drawing} width={W} height={H} className="atlas-svg" data-dir={dir}>
              {model.lanes.map((l, i) => (i % 2 ? <rect key={l.key} className="lane-bg" {...(vertical ? { x: cross(i) - lane / 2, y: 0, width: lane, height: H } : { x: 0, y: cross(i) - lane / 2, width: W, height: lane })} /> : null))}
              {model.periods.map((p, n) => {
                const a = along(p.a), b = Math.max(a + 3, along(p.b));
                if (b < 0 || a > alongSize) return null;
                const strips = p.lanes ? p.lanes.map((i) => [cross(i) - lane / 2, lane] as const) : [[C0 - 4, crossSize - C0 + 4] as const];
                return (
                  <g key={p.id} className={`band tone-${n % 3}`} onClick={() => clicked() && go(`periods-${p.id}`)}>
                    {strips.map(([c, h], s) => <rect key={s} {...(vertical ? { x: c, y: a, width: h, height: b - a } : { x: a, y: c, width: b - a, height: h })} />)}
                    <path d={`M${pt(a, C0 - 4)}L${pt(a, crossSize)}`} />
                  </g>
                );
              })}
              {marks.map((t) => (
                <g key={t} className="tick"><path d={`M${pt(along(t), C0 - 8)}L${pt(along(t), crossSize)}`} /></g>
              ))}
              {lifelines}
              {branches}
              {events}

              {/* Шкала та назви лишаються на місці під час гортання. */}
              <rect className="head" {...(vertical ? { x: 0, y: 0, width: C0 - 6, height: H } : { x: 0, y: 0, width: W, height: C0 - 6 })} />
              {model.periods.map((p, n) => {
                const a = along(p.a), b = Math.max(a + 3, along(p.b));
                if (b < 0 || a > alongSize) return null;
                const c = vertical ? 58 + p.row * 92 : 30 + p.row * 20;
                const start = clamp(a, A0 - 40, Math.max(A0 - 40, b - 60));
                const room = Math.max(2, Math.floor((vertical ? 88 : b - start - 8) / 7.5));
                const [x, y] = xy(vertical ? start + 2 : start + 4, vertical ? c : c);
                return (
                  <g key={p.id} className={`period-name tone-${n % 3}`} onClick={() => clicked() && go(`periods-${p.id}`)}>
                    <title>{p.name}</title>
                    <rect {...(vertical ? { x: c, y: a, width: 88, height: b - a } : { x: a, y: c, width: b - a, height: 18 })} />
                    <text x={vertical ? x + 4 : x} y={vertical ? y + 14 : y + 13}>{shorten(p.name, room)}</text>
                  </g>
                );
              })}
              {marks.map((t) => {
                const [x, y] = xy(along(t), vertical ? 8 : 16);
                const era = eraAt(t, eras);
                return (
                  <g key={t} className="tick-label">
                    <text x={x} y={vertical ? y + 4 : y} textAnchor={vertical ? 'start' : 'middle'}>{t}</text>
                    {era && <title>{era}</title>}
                  </g>
                );
              })}
              <rect className="head" {...(vertical ? { x: 0, y: 0, width: W, height: A0 - 12 } : { x: 0, y: 0, width: A0 - 12, height: H })} />
              {model.lanes.map((l, i) => {
                const c = cross(i);
                if (c < C0 - 6 || c > crossSize + lane / 2) return null;
                const [x, y] = vertical ? [c, 8] : [8, c - 20];
                const width = vertical ? lane - 10 : A0 - 28;
                return (
                  <foreignObject key={l.key} x={vertical ? x - width / 2 : x} y={y} width={width} height={vertical ? A0 - 24 : 40}>
                    <button className={`lane-name ${l.thread ? 'thread' : ''}`} disabled={!l.stateId} onClick={() => go(`s-${l.stateId}-road`)} title={l.sub ? `${l.sub}: ${l.label}` : l.label}>
                      <span>{l.label}</span>{l.sub && <small>{l.sub}</small>}
                    </button>
                  </foreignObject>
                );
              })}
              <rect className="head corner" x="0" y="0" width={vertical ? C0 - 6 : A0 - 12} height={vertical ? A0 - 12 : C0 - 6} />
            </svg>
          )}
          {tip && (
            <div className="atlas-tip" style={{ left: clamp(tip.x + 14, 8, W - 328), ...(tip.y > H * 0.6 ? { bottom: H - tip.y + 14 } : { top: tip.y + 14 }) }} role="tooltip">
              {tip.events.length === 1 ? (
                <React.Fragment>
                  <strong>{tip.events[0].title}</strong>
                  <span>{tip.events[0].date || `рік ${tip.events[0].year}`}</span>
                  <span className="muted">{[tip.events[0].type || 'тип не вказано', tip.events[0].ownerId ? nameOf(get(tip.events[0].ownerId)) : 'світова подія'].join(' · ')}</span>
                  {tip.events[0].desc && <p>{shorten(tip.events[0].desc, 180)}</p>}
                </React.Fragment>
              ) : (
                <React.Fragment>
                  <strong>Подій поруч: {tip.events.length}</strong>
                  {tip.events.slice(0, 8).map((e) => <span key={e.id}>{e.year} — {shorten(e.title, 40)}</span>)}
                  <span className="muted">Натисніть, щоб наблизити.</span>
                </React.Fragment>
              )}
            </div>
          )}
        </div>
        {selected && (
          <div className="atlas-side">
            {get(selected.stateId) && <button className="btn small atlas-open" onClick={() => go(`s-${selected.stateId}-road-${selected.id}`)}>Відкрити в хронології держави</button>}
            <EventDrawer key={selected.id} stateId="" event={selected} onClose={() => setSel('')} />
          </div>
        )}
      </div>

      {model.undated.length > 0 && (
        <Fold id="atlas.undated" className="atlas-undated" summary={`Без року на осі: ${model.undated.length}`}>
          <div className="chips">{model.undated.slice(0, 200).map((e) => <button key={e.id} className="chip solo" onClick={() => setSel(e.id)}>{e.title}</button>)}</div>
        </Fold>
      )}
    </div>
  );
  return body;
}
