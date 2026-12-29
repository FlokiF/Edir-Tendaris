// «Ієрархія пантеону»: інтерактивна схема богів. Дані й дії — src/lib/pantheon.ts, тло — Scenery.tsx.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addAttachment, attachmentUrl, canEdit, get, list, loadAttachment, nameOf, patch, restore, trash, type Entity } from '../lib/store';
import { addBond, addLevel, addSeat, BOND_TYPES, bondsOf, bondType, byLevel, copyPantheon, createPantheon, dropAt, FORMS, formOf, generations, layout, moveLevel, moveSeat, pantheons, PLATE, removeLevel, removeSeat, renameLevel, ROUND, seatGod, seatLabel, seatsOf, setCount, stepSeat, swap, SYMBOLS, unseated, type Form, type FormDef, type Layout, type Level, type Spot } from '../lib/pantheon';
import { familyOf, kinList } from '../lib/kin';
import { plainText } from '../lib/richtext';
import { ACCEPTED, prepareInline } from '../lib/image';
import { play } from '../lib/sounds';
import { confirmBox, createNamed, Empty, Field, go, oops, toast, usePref, useWindow } from '../ui';
import Board, { type BoardHandle } from './Board';
import { Scenery } from './Scenery';
import Fold from './Fold';
import Icon, { type IconName } from './Icon';
import PickModal from './PickModal';
import Select from './Select';

type Panel = { seat: string } | 'levels' | 'look' | null;
const undoToast = (text: string, undo: (() => void) | null | undefined) => { if (undo) { play('move'); toast(text, { label: 'Скасувати', run: undo }); } };
const firstLine = (t: unknown) => String(t || '').split('\n')[0].trim();
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toLocaleUpperCase('uk') || '?';

/* ---------- Нова ієрархія ---------- */
function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <span className="seg stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: менше`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
      <input aria-label={label} inputMode="numeric" value={value} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n))); }} />
      <button type="button" aria-label={`${label}: більше`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="add" size={14} /></button>
    </span>
  );
}
function NewPantheon({ onClose }: { onClose: () => void }) {
  const scrim = useRef<HTMLDivElement>(null);
  useWindow(scrim);
  const gods = list('god').length;
  const [form, setForm] = useState<FormDef>(FORMS[0]);
  const [name, setName] = useState('');
  const [levels, setLevels] = useState<[string, number][]>(FORMS[0].levels);
  const [fill, setFill] = useState<'none' | 'order' | 'kin'>(gods ? 'order' : 'none');
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.select-pop')) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const pickForm = (f: FormDef) => { setForm(f); setLevels(f.levels); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const rows = fill === 'kin' ? generations() : [];
    const id = rows.length ? createPantheon(name.trim(), form.id, rows.map((r, i): [string, number] => [levels[i]?.[0] || `${form.next} ${i + 1}`, r.length]), rows.flat())
      : createPantheon(name.trim(), form.id, levels, fill === 'order' ? list('god').map((g) => g.id) : []);
    onClose();
    if (id) go(`pantheon-${id}`);
  };
  return createPortal(
    <div className="scrim pick-scrim" ref={scrim} onClick={onClose}>
      <form className="dialog wide-dialog" role="dialog" aria-modal="true" aria-label="Нова ієрархія" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h3>Нова ієрархія пантеону</h3>
        <div className="field"><label htmlFor="pan-name">Назва</label><input id="pan-name" autoFocus value={name} placeholder="необов’язково" onChange={(e) => setName(e.target.value)} /></div>
        <div className="form-cards" role="radiogroup" aria-label="Форма">
          {FORMS.map((f) => <button type="button" key={f.id} role="radio" aria-checked={form.id === f.id} className={form.id === f.id ? 'on' : ''} onClick={() => pickForm(f)}><Icon name={f.icon as IconName} size={24} /><strong>{f.name}</strong><small>{f.about}</small></button>)}
        </div>
        {gods > 0 && (
          <div className="row"><span className="muted">Боги, які вже є ({gods}):</span>
            <Select aria-label="Розставити наявних богів" value={fill} onChange={(e) => setFill(e.target.value as typeof fill)}>
              <option value="order">розставити по порядку</option><option value="kin">розставити за родоводом</option><option value="none">розставлю сам</option>
            </Select></div>
        )}
        {fill !== 'kin' ? (
          <div className="level-rows">
            {levels.map(([n, count], i) => (
              <div className="row nowrap" key={i}>
                <input className="grow-x" aria-label={`Назва рівня ${i + 1}`} value={n} onChange={(e) => setLevels(levels.map((l, k) => (k === i ? [e.target.value, l[1]] : l)))} />
                <span className="muted">місць</span><Stepper label={`Місць на рівні ${i + 1}`} value={count} min={1} max={60} onChange={(v) => setLevels(levels.map((l, k) => (k === i ? [l[0], v] : l)))} />
                <button type="button" className="icon-btn" aria-label={`Прибрати рівень ${i + 1}`} disabled={levels.length < 2} onClick={() => setLevels(levels.filter((_, k) => k !== i))}><Icon name="close" size={14} /></button>
              </div>
            ))}
            <button type="button" className="btn small" disabled={levels.length > 19} onClick={() => setLevels([...levels, [`${form.next} ${levels.length + 1}`, Math.min(60, (levels.at(-1)?.[1] || 1) + 1)]])}><Icon name="add" size={14} /> Додати рівень</button>
          </div>
        ) : <p className="hint">Рівнями стануть покоління з родоводу богів. Кожне місце потім можна пересунути.</p>}
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" type="submit">Створити</button></div>
      </form>
    </div>, document.body);
}

/* ---------- Картка на схемі ---------- */
/** Кадр портрета на цьому місці: масштаб і куди зсунуто. */
const frame = (s: Entity): React.CSSProperties => ({ objectPosition: `${s.px}% ${s.py}%`, transform: s.zoom > 100 ? `scale(${s.zoom / 100})` : undefined, transformOrigin: `${s.px}% ${s.py}%` });
export function GodArt({ god, seat, size }: { god: Entity; seat?: Entity | null; size: number }) {
  const url = god.portraitId ? attachmentUrl(god.portraitId) : '';
  useEffect(() => { void loadAttachment(god.portraitId); }, [god.portraitId]);
  if (url) return <img src={url} alt="" draggable={false} style={seat ? frame(seat) : undefined} />;
  return <span className="emblem" style={{ fontSize: size * 0.3 }} aria-hidden="true"><i>{seat?.symbol ? <Icon name={seat.symbol as IconName} size={Math.round(size * 0.36)} /> : initials(nameOf(god))}</i></span>;
}

const Card = React.memo(function Card({ spot, seat, god, round, selected, target, titles, domain, onDown, onOpen, onHover }: {
  spot: Spot; seat: Entity; god: Entity | null; art: string; round: boolean; selected: boolean; target: boolean; titles: boolean; domain: boolean;
  onDown: (e: React.PointerEvent, id: string) => void; onOpen: (id: string) => void; onHover: (id: string | null, el?: HTMLElement) => void;
}) {
  const under = seat.title.trim() || (titles && god ? firstLine(god.titles) : ''), extra = domain && god ? firstLine(god.domain) : '';
  return (
    <div className={`seat l${Math.min(spot.level, 3)}${round ? ' round' : ''}${god ? '' : ' free'}${selected ? ' selected' : ''}${target ? ' target' : ''}`} data-grab data-seat={seat.id} data-click role="button" tabIndex={0}
      aria-label={god ? `${nameOf(god)}${under ? `, ${under}` : ''}` : `Вільне місце${seat.title ? `: ${seat.title}` : ''}`} style={{ left: spot.x - spot.w / 2, top: spot.y, width: spot.w }}
      onPointerDown={(e) => onDown(e, seat.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(seat.id); } }}
      onPointerEnter={(e) => god && onHover(seat.id, e.currentTarget)} onPointerLeave={() => onHover(null)}>
      <div className="seat-art" style={{ height: spot.ph }}>{god ? <GodArt god={god} seat={seat} size={spot.w} /> : <span className="vacant"><Icon name="add" size={20} /></span>}</div>
      <div className="seat-plate"><strong>{god ? nameOf(god) : seat.title.trim() || 'Вільне місце'}</strong>{god && under && <small>{under}</small>}{extra && <small className="domain">{extra}</small>}</div>
    </div>
  );
});

/* ---------- Лінії ---------- */
const middle = (s: Spot) => ({ x: s.x, y: s.y + (s.ph + PLATE) / 2 });
/** Точка на краю картки в бік цілі, щоб стрілка не ховалася під нею. */
function edge(s: Spot, to: { x: number; y: number }) {
  const m = middle(s), dx = to.x - m.x, dy = to.y - m.y, k = Math.min(1, (s.w / 2 + 7) / (Math.abs(dx) || 1e-6), ((s.ph + PLATE) / 2 + 7) / (Math.abs(dy) || 1e-6));
  return { x: m.x + dx * k, y: m.y + dy * k };
}
function curve(a: Spot, b: Spot, bend = 0.08) {
  const p = edge(a, middle(b)), q = edge(b, middle(a)), dx = q.x - p.x, dy = q.y - p.y;
  const mid = { x: (p.x + q.x) / 2 - dy * bend, y: (p.y + q.y) / 2 + dx * bend };
  return { d: `M${p.x} ${p.y}Q${mid.x} ${mid.y} ${q.x} ${q.y}`, x: (p.x + q.x) / 4 + mid.x / 2, y: (p.y + q.y) / 4 + mid.y / 2 };
}
const down = (a: Spot, b: Spot) => { const y1 = a.y + a.ph + PLATE, y2 = b.y, m = (y1 + y2) / 2; return `M${a.x} ${y1}C${a.x} ${m} ${b.x} ${m} ${b.x} ${y2}`; };

const Decor = React.memo(function Decor({ form, l }: { form: Form; l: Layout }) {
  return (
    <g className="decor">
      {form === 'pyramid' && l.steps.map((s, i) => {
        const cut = 26, joints = Array.from({ length: Math.max(0, Math.floor(s.w / 150)) }, (_, k) => s.x + 80 + k * 150 + (i % 2) * 60).filter((x) => x < s.x + s.w - 40);
        return <g key={i}><path className="stone" d={`M${s.x + cut} ${s.y}H${s.x + s.w - cut}L${s.x + s.w} ${s.y + s.h}H${s.x}Z`} /><path className="joint" d={`${joints.map((x) => `M${x} ${s.y + s.h - 12}v12M${x + 70} ${s.y}v10`).join('')}M${s.x + 6} ${s.y + s.h - 12}H${s.x + s.w - 6}`} /></g>;
      })}
      {form === 'polygon' && (
        <React.Fragment>
          {/* Огранований камінь: зовнішні ребра між богами, внутрішня грань і промені від осердя. */}
          <polygon className="facet" points={l.poly.map(([x, y]) => `${l.cx + (x - l.cx) * 0.56},${l.cy + (y - l.cy) * 0.56}`).join(' ')} />
          <path className="faint" d={l.poly.map(([x, y], i) => { const [a, b] = l.poly[(i + 1) % l.poly.length]; return `M${l.cx + (x - l.cx) * 0.56} ${l.cy + (y - l.cy) * 0.56}L${(x + a) / 2} ${(y + b) / 2}L${l.cx + (a - l.cx) * 0.56} ${l.cy + (b - l.cy) * 0.56}`; }).join('')} />
          <path className="ray" d={l.poly.map(([x, y]) => `M${l.cx} ${l.cy}L${x} ${y}`).join('')} />
          <polygon className="edge" points={l.poly.map((p) => p.join()).join(' ')} /><circle className="core" cx={l.cx} cy={l.cy} r="40" /><circle className="edge" cx={l.cx} cy={l.cy} r="12" />
        </React.Fragment>
      )}
      {(form === 'circles' || form === 'orbits') && l.rings.map((r, i) => (
        <g key={i}><ellipse className={form === 'orbits' ? 'orbit' : 'ring-line'} cx={l.cx} cy={l.cy} rx={r.rx} ry={r.ry} />
          {form === 'circles' && <ellipse className="faint" cx={l.cx} cy={l.cy} rx={r.rx + 9} ry={r.ry + 9} />}</g>
      ))}
      {form === 'council' && <React.Fragment><ellipse className="table-edge" cx={l.cx} cy={l.cy + 60} rx="215" ry="120" /><ellipse className="edge" cx={l.cx} cy={l.cy + 60} rx="176" ry="94" /><ellipse className="faint" cx={l.cx} cy={l.cy + 60} rx="60" ry="32" />{l.rings.map((r, i) => <path key={i} className="faint" d={`M${l.cx - r.rx} ${l.cy}A${r.rx} ${r.ry} 0 0 0 ${l.cx + r.rx} ${l.cy}`} />)}</React.Fragment>}
    </g>
  );
});
/** Назви рівнів малюються після ліній, щоб жодна їх не перекреслила. */
const Names = React.memo(function Names({ l }: { l: Layout }) {
  return (
    <g className="decor">
      {l.steps.map((s, i) => <text key={i} x={s.x + s.w / 2} y={s.y + 23} textAnchor="middle">{s.name}</text>)}
      {l.rings.map((r, i) => r.name && <text key={i} x={l.cx} y={l.cy - r.ry + 5} textAnchor="middle">{r.name}</text>)}
      {l.labels.map((t, i) => <text key={i} className="level-name" x={t.x} y={t.y} textAnchor={t.anchor}>{t.text}</text>)}
    </g>
  );
});

/* ---------- Бічна панель ---------- */
function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return <div className="drawer-head"><span className="kicker">{title}</span><button className="btn small ghost" aria-label="Закрити панель" onClick={onClose}><Icon name="close" size={15} /></button></div>;
}
const Slide = ({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) => (
  <label className="slide"><span>{label}</span><input type="range" min={min} max={max} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} /><span className="num">{value}%</span></label>
);

function SeatPanel({ p, seat, onClose, open }: { p: Entity; seat: Entity; onClose: () => void; open: (id: string) => void }) {
  const god = get(seat.godId), edit = canEdit();
  const [pick, setPick] = useState(false);
  const [other, setOther] = useState('');
  const [type, setType] = useState(BOND_TYPES[0].name);
  const levels = p.levels as Level[], row = seatsOf(p.id).filter((s) => s.levelId === seat.levelId), at = row.findIndex((s) => s.id === seat.id);
  const bonds = bondsOf(p.id).filter((b) => b.a === seat.id || b.b === seat.id), rest = seatsOf(p.id).filter((s) => s.id !== seat.id);
  const family = god ? familyOf(god.id) : null, names = (xs: { other: Entity | null }[]) => xs.map((x) => x.other).filter(Boolean).map((o) => nameOf(o)).join(', ');
  const facts = god ? ([['Титули', plainText(god.titles)], ['Сфера впливу', god.domain], ['Символи', god.symbols], ['Батьки', names(family!.parents)], ['Партнери', names(family!.partners)], ['Діти', names(family!.children)]] as [string, string][]).filter(([, v]) => v.trim()) : [];
  const about = god ? plainText(god.bio || god.origin).trim() : '';
  return (
    <aside className="drawer" aria-label={god ? nameOf(god) : 'Місце в ієрархії'}>
      <Head title={levels.find((l) => l.id === seat.levelId)?.name || 'Місце'} onClose={onClose} />
      <div className="drawer-body">
        {god ? (
          <React.Fragment>
            <div className="god-hero"><GodArt god={god} size={300} /></div>
            <h2>{nameOf(god)}</h2>
            {facts.length > 0 && <dl className="facts compact">{facts.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>}
            {about && <p className="excerpt-long">{about.length > 420 ? `${about.slice(0, 420).trimEnd()}…` : about}</p>}
            <div className="row"><button className="btn primary" onClick={() => go(`gods-${god.id}`)}><Icon name="library" size={15} /> Повна біографія</button></div>
          </React.Fragment>
        ) : <Empty title={seat.title.trim() || 'Вільне місце'}>{edit && <p>Оберіть божество або перетягніть його сюди знизу.</p>}</Empty>}
        {edit && (
          <React.Fragment>
            <div className="row">
              <button className="btn small" onClick={() => setPick(true)}><Icon name="god" size={14} /> {god ? 'Замінити божество…' : 'Обрати божество…'}</button>
              {god && <button className="btn small ghost" onClick={() => undoToast(`${nameOf(god)}: місце звільнено`, seatGod(seat.id, ''))}>Звільнити місце</button>}
            </div>
            <Fold id="pantheon.seat" initial className="section flat" summary="Місце">
              <div className="form one">
                <Field label="Підпис місця" value={seat.title} placeholder="замість титулу" onChange={(v: string) => patch(seat.id, { title: v })} />
                <div className="field"><label htmlFor={`${seat.id}l`}>Рівень</label><Select id={`${seat.id}l`} value={seat.levelId} onChange={(e) => { moveSeat(seat.id, e.target.value, seatsOf(p.id).filter((s) => s.levelId === e.target.value).at(-1) || null); play('move'); }}>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></div>
                <div className="row"><span className="muted">Порядок на рівні: {at + 1} з {row.length}</span><span className="spacer" />
                  <button className="icon-btn" title="Раніше" aria-label="Місце раніше" disabled={at <= 0} onClick={() => stepSeat(seat.id, -1)}><Icon name="left" size={15} /></button><button className="icon-btn" title="Пізніше" aria-label="Місце пізніше" disabled={at >= row.length - 1} onClick={() => stepSeat(seat.id, 1)}><Icon name="right" size={15} /></button></div>
                {p.form === 'polygon' && seat.levelId !== levels[0]?.id && <div className="field"><label htmlFor={`${seat.id}s`}>Бік</label><Select id={`${seat.id}s`} value={seat.side} onChange={(e) => patch(seat.id, { side: e.target.value })}><option value="">автоматично</option><option value="left">ліворуч</option><option value="right">праворуч</option></Select></div>}
                {god && !god.portraitId && <div className="field"><label htmlFor={`${seat.id}y`}>Символ замість портрета</label><Select id={`${seat.id}y`} value={seat.symbol} onChange={(e) => patch(seat.id, { symbol: e.target.value })}>{SYMBOLS.map(([k, n]) => <option key={n} value={k}>{n}</option>)}</Select></div>}
                {god?.portraitId && <div className="field"><span className="lbl">Кадр на цій схемі</span>
                  <Slide label="Масштаб" value={seat.zoom} min={100} max={300} onChange={(v) => patch(seat.id, { zoom: v })} />
                  <Slide label="Ліворуч — праворуч" value={seat.px} min={0} max={100} onChange={(v) => patch(seat.id, { px: v })} />
                  <Slide label="Вгору — вниз" value={seat.py} min={0} max={100} onChange={(v) => patch(seat.id, { py: v })} />
                  <div className="row"><button className="btn small ghost" onClick={() => patch(seat.id, { zoom: 100, px: 50, py: 50 })}><Icon name="reset" size={13} /> Скинути кадр</button></div></div>}
              </div>
            </Fold>
            <Fold id="pantheon.bonds" initial={bonds.length > 0} className="section flat" summary={`Зв’язки на схемі${bonds.length ? ` (${bonds.length})` : ''}`}>
              {bonds.map((b) => { const o = get(b.a === seat.id ? b.b : b.a)!; return (
                <div className="bond-row" key={b.id}>
                  <button className="linklike" onClick={() => open(o.id)}>{seatLabel(o)}</button>
                  <Select aria-label="Вид зв’язку" value={bondType(b.type).name} onChange={(e) => patch(b.id, { type: e.target.value })}>{BOND_TYPES.map((t) => <option key={t.name}>{t.name}</option>)}</Select>
                  {bondType(b.type).arrow && <button className="icon-btn" title={b.a === seat.id ? 'Стрілка звідси. Перевернути' : 'Стрілка сюди. Перевернути'} aria-label="Перевернути стрілку" onClick={() => patch(b.id, { a: b.b, b: b.a })}><Icon name="swap" size={15} /></button>}
                  <button className="icon-btn" title="Прибрати зв’язок" aria-label={`Прибрати зв’язок: ${seatLabel(o)}`} onClick={() => { trash(b.id); }}><Icon name="unlink" size={15} /></button>
                  <input aria-label="Підпис зв’язку" placeholder="підпис на лінії, необов’язково" value={b.label} onChange={(e) => patch(b.id, { label: e.target.value })} />
                </div>); })}
              {rest.length > 0 && (
                <div className="row">
                  <Select aria-label="З ким пов’язати" value={other} onChange={(e) => setOther(e.target.value)}><option value="">З ким пов’язати…</option>{rest.map((s, i) => <option key={s.id} value={s.id}>{get(s.godId) ? seatLabel(s) : `${seatLabel(s)} ${i + 1}`}</option>)}</Select>
                  <Select aria-label="Вид нового зв’язку" value={type} onChange={(e) => setType(e.target.value)}>{BOND_TYPES.map((t) => <option key={t.name}>{t.name}</option>)}</Select>
                  <button className="btn small" disabled={!other} onClick={() => { if (addBond(p, seat.id, other, type)) play('confirm'); else toast('Такий зв’язок уже є.'); setOther(''); }}><Icon name="link" size={14} /> Пов’язати</button>
                </div>
              )}
              <p className="hint">Родинні зв’язки беруться з карток богів і показуються самі.</p>
            </Fold>
            <div className="row"><button className="btn small danger ghost" onClick={() => { const undo = removeSeat(seat.id); onClose(); undoToast(god ? `Місце прибрано. ${nameOf(god)} лишається в пантеоні.` : 'Місце прибрано', undo); }}><Icon name="remove" size={14} /> Прибрати місце</button></div>
          </React.Fragment>
        )}
      </div>
      {pick && <PickModal kind="god" single replaces title="Божество на цьому місці" selected={god ? [god.id] : []} onAdd={(id) => { seatGod(seat.id, id); }} onRemove={() => { seatGod(seat.id, ''); }} onClose={() => setPick(false)} />}
    </aside>
  );
}

function LevelsPanel({ p, onClose }: { p: Entity; onClose: () => void }) {
  const levels = p.levels as Level[], rows = byLevel(p);
  return (
    <aside className="drawer" aria-label="Рівні та місця">
      <Head title="Рівні та місця" onClose={onClose} />
      <div className="drawer-body">
        <p className="hint">Боги з прибраних місць нікуди не зникають: вони внизу, серед нерозставлених.</p>
        {levels.map((l, i) => (
          <div className="card level-card" key={l.id}>
            <div className="row nowrap"><input className="grow-x" aria-label={`Назва рівня ${i + 1}`} value={l.name} onChange={(e) => renameLevel(p, l.id, e.target.value)} />
              <button className="icon-btn" aria-label={`Рівень вище: ${l.name}`} title="Вище" disabled={!i} onClick={() => { moveLevel(p, l.id, -1); play('move'); }}><Icon name="up" size={15} /></button><button className="icon-btn" aria-label={`Рівень нижче: ${l.name}`} title="Нижче" disabled={i === levels.length - 1} onClick={() => { moveLevel(p, l.id, 1); play('move'); }}><Icon name="down" size={15} /></button>
              <button className="icon-btn" aria-label={`Прибрати рівень: ${l.name}`} title="Прибрати рівень: боги перейдуть на сусідній" disabled={levels.length < 2} onClick={() => undoToast(`Рівень «${l.name}» прибрано`, removeLevel(p, l.id))}><Icon name="remove" size={15} /></button></div>
            <div className="row"><span className="muted">Місць</span><Stepper label={`Місць: ${l.name}`} value={rows[i].length} min={0} max={60} onChange={(n) => { const undo = setCount(p, l.id, n); if (n < rows[i].length) undoToast('Місць стало менше', undo); }} /><span className="muted">зайнято {rows[i].filter((s) => get(s.godId)).length}</span></div>
          </div>
        ))}
        <button className="btn" disabled={levels.length > 19} onClick={() => addLevel(p)}><Icon name="add" size={15} /> Додати рівень</button>
      </div>
    </aside>
  );
}

function LookPanel({ p, onClose }: { p: Entity; onClose: () => void }) {
  const url = p.bgImageId ? attachmentUrl(p.bgImageId) : '';
  const set = (k: string) => (v: unknown) => patch(p.id, { [k]: v });
  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) return toast('Підтримуються зображення JPEG, PNG та WebP.');
    try { const id = await addAttachment(await prepareInline(file)); if (id) patch(p.id, { bg: 'image', bgImageId: id }); } catch (x) { oops(x); }
  };
  const remove = async () => {
    if (!(await confirmBox({ title: `Прибрати «${nameOf(p)}»?`, text: 'Ієрархія потрапить у кошик. Боги, їхні біографії та портрети лишаються на місці.', ok: 'Прибрати' }))) return;
    trash(p.id); go('pantheon');
    toast('Ієрархію перенесено в кошик', { label: 'Повернути', run: () => { restore(p.id); go(`pantheon-${p.id}`); } });
  };
  return (
    <aside className="drawer" aria-label="Вигляд ієрархії">
      <Head title="Вигляд ієрархії" onClose={onClose} />
      <div className="drawer-body">
        <Field label="Назва" value={p.name} onChange={set('name')} />
        <div className="field"><label htmlFor="pan-form">Форма</label><Select id="pan-form" value={formOf(p.form).id} onChange={(e) => { patch(p.id, { form: e.target.value }); play('move'); }}>{FORMS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select><span className="hint">Рівні й боги лишаються, змінюється лише малюнок.</span></div>
        <div className="field"><label htmlFor="pan-bg">Тло</label>
          <Select id="pan-bg" value={p.bg === 'image' && !p.bgImageId ? 'form' : p.bg} onChange={(e) => patch(p.id, { bg: e.target.value })}>
            <option value="form">відповідно до форми: {formOf(p.form).bg}</option><option value="plain">як у програмі, без малюнка</option>
            {FORMS.map((f) => <option key={f.id} value={f.id}>{f.bg}</option>)}
            {p.bgImageId && <option value="image">власне зображення</option>}
          </Select></div>
        <div className="row"><label className="btn small filebtn"><Icon name="image" size={14} /> {p.bgImageId ? 'Замінити своє зображення' : 'Додати своє зображення'}<input type="file" accept={ACCEPTED.join(',')} onChange={(e) => void upload(e)} /></label>
          {p.bg === 'image' && url && <button className="btn small ghost" onClick={() => patch(p.id, { bg: 'form', bgImageId: '' })}>Прибрати його</button>}</div>
        {p.bg !== 'plain' && <React.Fragment><Slide label="Затемнення" value={p.dim} min={0} max={90} onChange={set('dim')} /><Slide label="Непрозорість тла" value={p.opacity} min={10} max={100} onChange={set('opacity')} /></React.Fragment>}
        <label className="check"><input type="checkbox" checked={!!p.kinLines} onChange={(e) => patch(p.id, { kinLines: e.target.checked ? '1' : '' })} /> лінії родинних зв’язків із карток богів</label>
        <Field label="Нотатки" value={p.notes} long rows={3} onChange={set('notes')} />
        <div className="row"><button className="btn small" onClick={() => { const id = copyPantheon(p, `${nameOf(p)} (копія)`); if (id) { go(`pantheon-${id}`); toast('Створено копію: можна пробувати іншу форму'); } }}><Icon name="copy" size={14} /> Створити копію</button>
          <button className="btn small danger ghost" onClick={() => void remove()}><Icon name="remove" size={14} /> Прибрати ієрархію</button></div>
      </div>
    </aside>
  );
}

/* ---------- Підказка ---------- */
function Tip({ god, at }: { god: Entity; at: DOMRect }) {
  const f = familyOf(god.id), parents = f.parents.map((x) => x.other).filter(Boolean).map((o) => nameOf(o)).join(', '), about = plainText(god.bio || god.origin).trim();
  const rows = ([['Титули', plainText(god.titles)], ['Сфера впливу', god.domain], ['Символи', god.symbols], ['Батьки', parents]] as [string, string][]).filter(([, v]) => v.trim());
  if (!rows.length && !about && !god.altNames) return null;
  const right = at.right + 330 < innerWidth;
  return (
    <div className="seat-tip" role="tooltip" style={{ top: Math.max(8, Math.min(at.top, innerHeight - 260)), ...(right ? { left: at.right + 12 } : { right: innerWidth - at.left + 12 }) }}>
      <strong>{nameOf(god)}</strong>{god.altNames && <span className="muted">{god.altNames}</span>}
      {rows.map(([k, v]) => <span key={k}><span className="muted">{k}:</span> {v}</span>)}
      {about && <p>{about.length > 200 ? `${about.slice(0, 200).trimEnd()}…` : about}</p>}
    </div>
  );
}

/* ---------- Сторінка ---------- */
interface Drag { seat: string; god: string; x: number; y: number; drop: ReturnType<typeof dropAt> }
export default function PantheonPage({ id }: { id?: string }) {
  const all = pantheons(), p = (id && all.find((x) => x.id === id)) || all[0] || null;
  const [creating, setCreating] = useState(false);
  if (!p) {
    return (
      <div className="page">
        <h1>Ієрархія пантеону</h1>
        <Empty title="Ієрархій ще немає">
          <p>Багатогранник, піраміда, дерево, кола, орбіти чи рада: оберіть форму й розставте богів із вашого пантеону.</p>
          {canEdit() && <div className="row center"><button className="btn primary" onClick={() => setCreating(true)}><Icon name="hierarchy" size={16} /> Створити ієрархію</button></div>}
        </Empty>
        {creating && <NewPantheon onClose={() => setCreating(false)} />}
      </div>
    );
  }
  return <Stage key={p.id} p={p} all={all} />;
}

function Stage({ p, all }: { p: Entity; all: Entity[] }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [creating, setCreating] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [tip, setTip] = useState<{ id: string; at: DOMRect } | null>(null);
  const [titles] = usePref('pan-titles', true);
  const [domain] = usePref('pan-domain', false);
  const [hover] = usePref('pan-hover', true);
  const [links] = usePref('pan-links', true);
  const [vacant] = usePref('pan-empty', true);
  const [newGod, setNewGod] = useState('');
  const board = useRef<BoardHandle>(null);
  const edit = canEdit(), form = formOf(p.form).id;
  const rows = byLevel(p).map((r) => (vacant || edit ? r : r.filter((s) => get(s.godId))));
  const seats = rows.flat(), byGod = new Map(seats.filter((s) => get(s.godId)).map((s) => [s.godId as string, s]));
  const kin = p.kinLines ? kinList().filter((k) => k.type !== 'sibling' && byGod.has(k.a) && byGod.has(k.b)) : [];
  // Розкладка залежить лише від будови, а не від імен і портретів: набір тексту її не перераховує.
  const shape = JSON.stringify([form, rows.map((r) => r.map((s) => s.id)), (p.levels as Level[]).map((l) => l.name), kin.filter((k) => k.type === 'parent').map((k) => [byGod.get(k.a)!.id, byGod.get(k.b)!.id]), Object.fromEntries(seats.filter((s) => s.side).map((s) => [s.id, s.side]))]);
  const l = useMemo(() => layout(...(JSON.parse(shape) as Parameters<typeof layout>)), [shape]);
  const spots = useMemo(() => new Map(l.spots.map((s) => [s.id, s])), [l]);
  const tray = edit ? unseated(p.id) : [];
  const trayFaces = tray.map((g) => g.portraitId).filter(Boolean).join();
  useEffect(() => { trayFaces.split(',').forEach((x) => void loadAttachment(x)); }, [trayFaces]);
  useEffect(() => { void loadAttachment(p.bgImageId); }, [p.bgImageId]);
  const selected = panel && typeof panel === 'object' ? get(panel.seat) : null;
  useEffect(() => { if (selected) { const s = spots.get(selected.id); if (s) { const t = setTimeout(() => board.current?.show(s.x, s.y + s.ph / 2), 60); return () => clearTimeout(t); } } }, [selected?.id]);

  const live = useRef({ l, p });
  live.current = { l, p };
  const open = React.useCallback((seat: string) => { setTip(null); setPanel({ seat }); }, []);
  /** Одне перетягування для місць на схемі й богів унизу. */
  const start = React.useCallback((e: React.PointerEvent, seat: string, god: string) => {
    if (e.button) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus?.({ preventScroll: true });
    const sx = e.clientX, sy = e.clientY;
    let now: Drag | null = null;
    const move = (m: PointerEvent) => {
      if (!canEdit() || (!now && Math.hypot(m.clientX - sx, m.clientY - sy) < 6)) return;
      setTip(null);
      const under = document.elementFromPoint(m.clientX, m.clientY), over = under?.closest('.board') && !under.closest('.board-over');
      const s = board.current!.toScene(m.clientX, m.clientY);
      now = { seat, god, x: m.clientX, y: m.clientY, drop: over ? dropAt(live.current.l, s.x, s.y, seat) : null };
      setDrag(now);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', esc, true);
      const d = now;
      setDrag(null);
      if (!d) { if (seat) open(seat); else tryFree(god); return; }
      finish(d);
    };
    const cancel = () => { now = null; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', esc, true); setDrag(null); };
    const esc = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.stopPropagation(); cancel(); } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', esc, true);
  }, [open]);
  const onDown = React.useCallback((e: React.PointerEvent, seat: string) => start(e, seat, get(seat)?.godId || ''), [start]);
  const finish = (d: Drag) => {
    const { p } = live.current, who = d.god ? nameOf(get(d.god)) : 'Місце';
    if (!d.drop) {
      // Повз схему, на смугу нерозставлених: місце звільняється, бог лишається.
      const under = document.elementFromPoint(d.x, d.y);
      if (d.seat && d.god && under?.closest('.tray')) undoToast(`${who}: місце звільнено`, seatGod(d.seat, ''));
      return;
    }
    if ('on' in d.drop) {
      const there = get(get(d.drop.on)!.godId);
      if (d.seat) undoToast(there ? `${who} і ${nameOf(there)} помінялися місцями` : `${who}: нове місце`, swap(d.seat, d.drop.on));
      else undoToast(there ? `${who} замість: ${nameOf(there)}` : `${who}: місце знайдено`, seatGod(d.drop.on, d.god));
      return;
    }
    const near = get(d.drop.near)!, row = seatsOf(p.id).filter((s) => s.levelId === near.levelId && s.id !== d.seat), i = row.findIndex((s) => s.id === near.id), after = d.drop.after ? near : row[i - 1] || null;
    if (d.seat) undoToast(`${who} тепер поруч: ${seatLabel(near)}`, moveSeat(d.seat, near.levelId, after));
    else { const made = addSeat(p, near.levelId, d.god, after); undoToast(`${who}: нове місце поруч`, () => removeSeat(made)); }
  };
  /** Клацання по нерозставленому богові: на перше вільне місце або нове на останньому рівні. */
  const tryFree = (god: string) => {
    const { p } = live.current, free = byLevel(p).flat().find((s) => !get(s.godId));
    if (free) undoToast(`${nameOf(get(god))}: місце знайдено`, seatGod(free.id, god));
    else { const made = addSeat(p, (p.levels as Level[]).at(-1)!.id, god); undoToast(`${nameOf(get(god))}: додано нове місце`, () => removeSeat(made)); }
  };
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>();
  const onHover = React.useCallback((seat: string | null, el?: HTMLElement) => { clearTimeout(hoverTimer.current); setTip(null); if (seat && el && hover) hoverTimer.current = setTimeout(() => { if (el.isConnected) setTip({ id: seat, at: el.getBoundingClientRect() }); }, 420); }, [hover]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.scrim:not(.menu-scrim), .select-pop')) setPanel(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const addGod = async (e: React.FormEvent) => { e.preventDefault(); if (!newGod.trim()) return; const g = await createNamed('god', newGod); setNewGod(''); if (g) toast(`${nameOf(get(g))}: перетягніть на місце або клацніть`); };

  const scene = p.bg === 'plain' ? null : p.bg === 'image' ? 'image' : formOf(p.bg === 'form' ? p.form : p.bg).id, image = scene === 'image' ? attachmentUrl(p.bgImageId) : '';
  const seated = seats.filter((s) => get(s.godId)).length, tipGod = tip && !drag ? get(get(tip.id)?.godId) : null;
  const near = drag?.drop && 'near' in drag.drop ? spots.get(drag.drop.near) : null;
  return (
    <div className={`tree-page pantheon-page${panel ? ' with-drawer' : ''}`}>
      <div className="tree-main">
        <div className="toolbar">
          <Select aria-label="Ієрархія" value={p.id} onChange={(e) => go(`pantheon-${e.target.value}`)}>{all.map((x) => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}</Select>
          {edit && <button className="btn" onClick={() => setCreating(true)}><Icon name="add" size={15} /> Нова ієрархія</button>}
          {edit && <button className="btn" aria-pressed={panel === 'levels'} onClick={() => setPanel(panel === 'levels' ? null : 'levels')}><Icon name="hierarchy" size={15} /> Рівні та місця</button>}
          {edit && <button className="btn" aria-pressed={panel === 'look'} onClick={() => setPanel(panel === 'look' ? null : 'look')}><Icon name="look" size={15} /> Форма й тло</button>}
          <span className="spacer" /><span className="muted">{formOf(p.form).name}, богів: {seated}</span>
        </div>
        <Board ref={board} id={`pantheon:${p.id}`} width={l.w} height={l.h} label={`Схема: ${nameOf(p)}`} className={`pantheon f-${form}${scene ? ' night' : ''}${drag ? ' dragging' : ''}`} onBlank={() => setPanel(null)}
          back={scene && <div className="board-back" style={{ opacity: p.opacity / 100 }}>{scene === 'image' ? (image && <img src={image} alt="" />) : <Scenery form={scene as Form} />}<i style={{ opacity: p.dim / 100 }} /></div>}>
          <svg className="board-lines" width={l.w} height={l.h} aria-hidden="true">
            <defs>{['gold', 'light', 'plain'].map((t) => <marker key={t} id={`arrow-${t}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" className={`tone-${t}`}><path d="M0 .8L9 5L0 9.2L2.4 5z" fill="var(--c)" /></marker>)}</defs>
            <Decor form={form} l={l} />
            {kin.map((k) => { const a = spots.get(byGod.get(k.a)!.id), b = spots.get(byGod.get(k.b)!.id); if (!a || !b) return null; const under = form === 'tree' && k.type === 'parent' && b.y > a.y + a.ph; return <path key={k.id} className={`kin-line ${k.type}`} d={under ? down(a, b) : curve(a, b, k.type === 'partner' ? 0 : 0.05).d} />; })}
            {links && bondsOf(p.id).map((b) => { const x = spots.get(b.a), y = spots.get(b.b); if (!x || !y) return null; const t = bondType(b.type), c = curve(x, y, 0.13); return (
              <g key={b.id} className={`bond-line tone-${t.tone} line-${t.line}`}><path d={c.d} markerEnd={t.arrow ? `url(#arrow-${t.tone})` : undefined} />{t.line === 'double' && <path className="gap" d={c.d} />}{b.label && <text x={c.x} y={c.y + 5} textAnchor="middle">{b.label}</text>}</g>); })}
            <Names l={l} />
          </svg>
          {seats.map((s) => { const spot = spots.get(s.id), god = get(s.godId); return spot && <Card key={s.id} spot={spot} seat={s} god={god} art={god?.portraitId ? attachmentUrl(god.portraitId).slice(-24) : ''} round={ROUND.includes(form)} selected={selected?.id === s.id} target={!!drag?.drop && 'on' in drag.drop && drag.drop.on === s.id} titles={titles} domain={domain} onDown={onDown} onOpen={open} onHover={onHover} />; })}
          {near && <div className="drop-near" style={{ left: (drag!.drop as { after: boolean }).after ? near.x + near.w / 2 + 6 : near.x - near.w / 2 - 12, top: near.y, height: near.ph + PLATE }} />}
        </Board>
        {edit && (
          <div className="tray" aria-label="Нерозставлені боги">
            <span className="muted">{tray.length ? `Без місця: ${tray.length}` : list('god').length ? 'Усі боги мають місце' : 'Богів ще немає'}</span>
            <div className="tray-gods">{tray.slice(0, 120).map((g) => <button key={g.id} className="chip tray-god" title="Перетягніть на схему або клацніть" onPointerDown={(e) => start(e, '', g.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tryFree(g.id); } }}><span className="tray-face"><GodArt god={g} size={34} /></span>{nameOf(g)}</button>)}</div>
            <form className="row nowrap" onSubmit={(e) => void addGod(e)}><input aria-label="Нове божество" placeholder="Нове божество" value={newGod} onChange={(e) => setNewGod(e.target.value)} /><button className="btn small" type="submit" disabled={!newGod.trim()}><Icon name="add" size={14} /> Створити</button></form>
          </div>
        )}
      </div>
      {panel === 'levels' && edit ? <LevelsPanel p={p} onClose={() => setPanel(null)} /> : panel === 'look' && edit ? <LookPanel p={p} onClose={() => setPanel(null)} /> : selected ? <SeatPanel key={selected.id} p={p} seat={selected} onClose={() => setPanel(null)} open={open} /> : null}
      {creating && <NewPantheon onClose={() => setCreating(false)} />}
      {tipGod && <Tip god={tipGod} at={tip!.at} />}
      {drag && <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>{get(drag.god) && <span className="tray-face"><GodArt god={get(drag.god)!} size={48} /></span>}<span>{drag.god ? nameOf(get(drag.god)) : 'Вільне місце'}</span></div>}
    </div>
  );
}
