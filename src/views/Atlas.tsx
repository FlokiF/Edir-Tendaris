// Атлас часу: паралельні лінії держав на спільній шкалі років, періоди та розгалуження.
import React, { useState, useEffect, useRef } from 'react';
import { list, get, create, nameOf, project } from '../lib/store';
import { parseYear, ticks, type Era } from '../lib/dates';
import { Empty, go, usePan, usePref, Zoom } from '../ui';
import { allEvents, dateLabel } from '../timeline';
import type { Entity } from '../lib/model';

const LEFT = 190, LANE = 92, TOP = 56;
const eventYear = (e: Entity, eras: Era[]) => parseYear(e.dateStart, eras, e.sortYear);

export default function Atlas({ only }: { only?: string }) {
  const [zoom, setZoom] = usePref('atlas-zoom', 1);
  const [hiddenLanes, setHidden] = usePref<string[]>('atlas-hidden', []);
  const [hover, setHover] = useState<{ x: number; y: number; lines: string[] } | null>(null);
  const pan = usePan();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(1000);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const eras: Era[] = project()?.eras || [];
  const links = list('link').filter((l) => get(l.from) && get(l.to));
  const family = new Set<string>(only ? [only] : []);
  if (only) {
    for (let grew = true; grew;) { grew = false; links.forEach((l) => { if (family.has(l.from) !== family.has(l.to)) { family.add(l.from); family.add(l.to); grew = true; } }); }
  }
  const states = list('state').filter((s) => (only ? family.has(s.id) : !hiddenLanes.includes(s.id)));
  const events = allEvents();

  // Кожна держава — доріжка; іменовані лінії всередині держави — окремі паралельні доріжки.
  const lanes: { key: string; stateId: string; label: string; sub: string; events: Entity[] }[] = [];
  for (const s of states) {
    const own = events.filter((e) => e.stateId === s.id || e.stateIds.includes(s.id));
    const threads = ['', ...new Set(own.map((e) => e.line.trim()).filter(Boolean))];
    for (const t of threads) lanes.push({ key: `${s.id}|${t}`, stateId: s.id, label: t || nameOf(s), sub: t ? nameOf(s) : '', events: own.filter((e) => e.line.trim() === t) });
  }
  const loose = only ? [] : events.filter((e) => !get(e.stateId) && !e.stateIds.some((i: string) => get(i)));
  if (loose.length) lanes.push({ key: 'world', stateId: '', label: 'Світові події', sub: '', events: loose });

  const periods = list('period').map((p) => ({ p, a: parseYear(p.start, eras, p.startYear), b: parseYear(p.end, eras, p.endYear) }))
    .filter((x) => x.a !== null && (!only || !x.p.stateIds.length || x.p.stateIds.some((i: string) => family.has(i))));
  const years = [
    ...lanes.flatMap((l) => l.events.map((e) => eventYear(e, eras))), ...states.map((s) => parseYear(s.fDate, eras)),
    ...periods.flatMap((x) => [x.a, x.b]), ...links.map((l) => parseYear(l.date, eras)),
  ].filter((y): y is number => y !== null);

  const undated = lanes.flatMap((l) => l.events.filter((e) => eventYear(e, eras) === null));
  const min = years.length ? Math.min(...years) : 0, max = years.length ? Math.max(...years) : 1;
  const span = Math.max(1, max - min);
  // Без масштабу вся шкала вміщується у вікно.
  const inner = Math.max(600, room - LEFT - 112) * zoom;
  const X = (y: number) => LEFT + 30 + ((y - min) / span) * inner;
  const width = LEFT + inner + 80;
  const height = TOP + Math.max(1, lanes.length) * LANE + 20;
  const laneY = (i: number) => TOP + i * LANE + LANE / 2;
  const mainLane = (sid: string) => lanes.findIndex((l) => l.stateId === sid);

  return (
    <div className="atlas" ref={box}>
      <div className="toolbar">
        <Zoom z={zoom} setZ={setZoom} min={0.3} max={4} />
        <button className="btn ghost" onClick={() => go('periods')}>Періоди</button>
        {!only && list('state').map((s) => (
          <label className="check" key={s.id}><input type="checkbox" checked={!hiddenLanes.includes(s.id)}
            onChange={(e) => setHidden(e.target.checked ? hiddenLanes.filter((x) => x !== s.id) : [...hiddenLanes, s.id])} /> {nameOf(s)}</label>
        ))}
      </div>
      {!years.length ? (
        <Empty title="На осі часу поки нічого немає"><p>Точки з’являються, коли в події є рік: число в даті («1204 рік», «5 рік Після Великої Війни») або поле «Рік на осі». Початки епох задаються в налаштуваннях.</p></Empty>
      ) : (
        <div className="atlas-scroll" {...pan}>
          <svg width={width} height={height} role="group" aria-label="Атлас часу">
            {periods.map((x, i) => {
              const a = X(x.a!), b = X(x.b ?? max);
              return (
                <g key={x.p.id} className="band" data-click onClick={() => go(`periods-${x.p.id}`)}>
                  <rect x={a} y={20 + (i % 2) * 14} width={Math.max(3, b - a)} height={height - 20 - (i % 2) * 14} />
                  <text x={a + 6} y={32 + (i % 2) * 14}>{nameOf(x.p)}</text>
                </g>
              );
            })}
            {ticks(min, max, Math.max(4, Math.round(inner / 120))).map((t) => (
              <g key={t} className="tick"><line x1={X(t)} x2={X(t)} y1={TOP - 6} y2={height} /><text x={X(t)} y="14" textAnchor="middle">{t}</text></g>
            ))}
            {lanes.map((l, i) => {
              const s = get(l.stateId);
              const ys = [...l.events.map((e) => eventYear(e, eras)), l.key.endsWith('|') && s ? parseYear(s.fDate, eras) : null].filter((v): v is number => v !== null);
              const linkYears = l.key.endsWith('|') ? links.filter((k) => k.from === l.stateId || k.to === l.stateId).map((k) => parseYear(k.date, eras)).filter((v): v is number => v !== null) : [];
              const all = [...ys, ...linkYears];
              return (
                <g key={l.key}>
                  {all.length > 0 && <line className="road-line" x1={X(Math.min(...all))} x2={X(Math.max(...all)) + 18} y1={laneY(i)} y2={laneY(i)} />}
                </g>
              );
            })}
            {links.map((l) => {
              const a = mainLane(l.from), b = mainLane(l.to), y = parseYear(l.date, eras);
              if (a < 0 || b < 0 || y === null) return null;
              const x = X(y);
              return (
                <g key={l.id} className="branch">
                  <title>{[l.type, nameOf(get(l.from)), '→', nameOf(get(l.to)), l.date].join(' ')}</title>
                  <path d={`M${x - 46} ${laneY(a)}C${x - 6} ${laneY(a)} ${x - 40} ${laneY(b)} ${x} ${laneY(b)}`} />
                  <text x={x + 4} y={laneY(b) + (b > a ? -9 : 18)}>{l.type}</text>
                </g>
              );
            })}
            {lanes.map((l, i) => {
              const placed: number[] = [];
              return (
                <g key={l.key}>
                  {l.events.map((e) => ({ e, y: eventYear(e, eras) })).filter((v) => v.y !== null).sort((a, b) => a.y! - b.y!).map(({ e, y }) => {
                    const x = X(y!);
                    // Близькі точки розводяться по висоті, щоб не накладатися.
                    let level = 0;
                    while (placed[level] !== undefined && x - placed[level] < 18) level++;
                    placed[level] = x;
                    const dy = level ? (level % 2 ? -1 : 1) * Math.ceil(level / 2) * 17 : 0;
                    const open = () => { const sid = l.stateId || ''; go(sid ? `s-${sid}-road-${e.id}` : `events-${e.id}`); };
                    const end = parseYear(e.dateEnd, eras);
                    return (
                      <g key={e.id} className="dotg" data-click tabIndex={0} role="button" aria-label={nameOf(e)} onClick={open} onKeyDown={(k) => { if (k.key === 'Enter') open(); }}
                        onMouseEnter={() => setHover({ x, y: laneY(i) + dy, lines: [nameOf(e), dateLabel(e)].filter(Boolean) })} onMouseLeave={() => setHover(null)}>
                        {end !== null && end > y! && <line className="duration" x1={x} x2={X(end)} y1={laneY(i) + dy} y2={laneY(i) + dy} />}
                        <circle cx={x} cy={laneY(i) + dy} r="7" />
                        {level === 0 && (placed.length < 2) && <text x={x} y={laneY(i) + 24} textAnchor="middle" className="year">{y}</text>}
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {hover && (
              <g className="tip" transform={`translate(${Math.min(width - 260, hover.x + 10)} ${Math.max(20, hover.y - 46)})`} pointerEvents="none">
                <rect width={Math.max(...hover.lines.map((t) => t.length)) * 8.4 + 20} height={hover.lines.length * 18 + 8} rx="4" />
                {hover.lines.map((t, i) => <text key={i} x="10" y={18 + i * 18}>{t}</text>)}
              </g>
            )}
          </svg>
          <div className="lane-labels" style={{ height, marginTop: -height - 4 }}>
            {lanes.map((l, i) => (
              <button key={l.key} style={{ top: laneY(i) - 20 }} onClick={() => l.stateId && go(`s-${l.stateId}-road`)}>
                <span>{l.label}</span>{l.sub && <small>{l.sub}</small>}
              </button>
            ))}
          </div>
        </div>
      )}
      {undated.length > 0 && (
        <div className="others"><span className="muted">Без року на осі:</span>
          {undated.slice(0, 40).map((e) => <button key={e.id} className="chip solo" onClick={() => go(get(e.stateId) ? `s-${e.stateId}-road-${e.id}` : `events-${e.id}`)}>{nameOf(e)}</button>)}
        </div>
      )}
      {!list('state').length && !only && <div className="row"><button className="btn" onClick={() => go(`s-${create('state')}-info`)}>Створити державу</button></div>}
    </div>
  );
}
