// Політична мапа: держави на дипломатичному полотні, відносини між ними, картка держави, ставлення знаті.
// Дані й правила — src/lib/politics.ts. Картка держави тут і вкладка «Політика» на її сторінці — той самий елемент.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { attachmentUrl, canEdit, create, get, list, loadAttachment, nameOf, patch, projectName, trash, type Entity } from '../lib/store';
import {
  ABOUT, active, arrange, attitudes, between, changePact, clampMood, clashes, contradicts, endPact, LINES, logOf, moodWord, nobles, notePact, overallMood, PACT_TYPES, pacts, pactsOf, pactTypes, placeState, politicalHistory, politicsOf,
  positions, removePact, resumePact, setMood, setPactDate, SHEET, signed, startPact, TONES, typeOf, within, type About, type Act, type Attitude, type Done, type HistoryItem, type Line, type PactType, type Step, type Tone,
} from '../lib/politics';
import { play } from '../lib/sounds';
import { confirmBox, Empty, Field, go, hrefFor, toast, usePref } from '../ui';
import Board, { type BoardHandle } from './Board';
import Fold from './Fold';
import Icon, { type IconName } from './Icon';
import PickModal from './PickModal';
import Select from './Select';

/** Одна дія: звук події та можливість скасувати. */
function finish(d: Done | null, text: string): Done | null {
  if (!d) return null;
  if (d.sound) play(d.sound);
  toast(text, { label: 'Скасувати', run: d.undo });
  return d;
}
const TypeMark = ({ t }: { t: PactType }) => <span className={`type-mark tone-${t.tone}`}><Icon name={t.icon as IconName} size={15} /></span>;

export function Flag({ s, size }: { s: Entity; size: number }) {
  useEffect(() => { void loadAttachment(s.portraitId); }, [s.portraitId]);
  const url = s.portraitId ? attachmentUrl(s.portraitId) : '';
  return <span className="flag" style={{ width: size, height: size }}>{url ? <img src={url} alt="" draggable={false} /> : <i style={{ fontSize: size * 0.4 }}>{nameOf(s).slice(0, 1).toLocaleUpperCase('uk')}</i>}</span>;
}
/** Шкала від −100 до +100: положення й напис, а не лише колір. */
export function Gauge({ value, small }: { value: number; small?: boolean }) {
  return <span className={`gauge${small ? ' small' : ''} ${value <= -10 ? 'bad' : value >= 10 ? 'good' : 'even'}`} role="img" aria-label={`${signed(value)}: ${moodWord(value)}`}><i style={value < 0 ? { right: '50%', width: `${-value / 2}%` } : { left: '50%', width: `${value / 2}%` }} /><b style={{ left: `${50 + value / 2}%` }} /></span>;
}

/* ---------- Форми ---------- */
/** Коли, чому і чи записати в хронологію: спільне для всіх дій. */
function StepFields({ step, set, dated = true, eventful = true, reasonLabel = 'Причина або опис' }: { step: Step; set: (s: Step) => void; dated?: boolean; eventful?: boolean; reasonLabel?: string }) {
  return (
    <React.Fragment>
      {dated && <Field label="Дата" value={step.date || ''} placeholder="як у ваших хронологіях" onChange={(date: string) => set({ ...step, date })} />}
      <Field label={reasonLabel} value={step.reason || ''} long rows={2} onChange={(reason: string) => set({ ...step, reason })} />
      {eventful && <label className="check"><input type="checkbox" checked={!!step.event} onChange={(e) => set({ ...step, event: e.target.checked })} /> додати подію в хронології обох держав</label>}
    </React.Fragment>
  );
}
const useStep = (): [Step, (s: Step) => void] => { const [event] = usePref('pol-event', true); return useState<Step>({ date: '', reason: '', event }); };

function Types({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [own, setOwn] = useState(false);
  return (
    <React.Fragment>
      <div className="type-grid" role="radiogroup" aria-label="Вид відносин">
        {pactTypes().map((t) => <button type="button" key={t.id} role="radio" aria-checked={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}><TypeMark t={t} />{t.name}</button>)}
        <button type="button" className="ghosty" aria-expanded={own} onClick={() => setOwn(!own)}><span className="type-mark"><Icon name="add" size={15} /></span>Свій вид…</button>
      </div>
      {own && <OwnType onDone={(id) => { setOwn(false); if (id) onChange(id); }} />}
    </React.Fragment>
  );
}
const TYPE_ICONS: [string, string][] = [['relation', 'зв’язок'], ['religion', 'віра'], ['heart', 'шлюб'], ['tree', 'родинність'], ['key', 'доступ'], ['trade', 'гроші'], ['people', 'захист'], ['eye', 'нагляд'], ['conflict', 'зброя'], ['chronicle', 'угода'], ['dynasty', 'влада']];
function OwnType({ onDone, e }: { onDone: (id: string) => void; e?: Entity }) {
  const [v, set] = useState({ name: e?.name || '', tone: (e?.tone || 'neutral') as Tone, line: (e?.line || 'solid') as Line, icon: e?.icon || 'relation', directed: !!e?.directed });
  const save = () => { if (!v.name.trim()) return; const data = { ...v, name: v.name.trim(), directed: v.directed ? '1' : '' }; if (e) { patch(e.id, data); onDone(e.id); } else onDone(create('pacttype', data)); };
  return (
    <div className="card own-type">
      <input aria-label="Назва свого виду відносин" placeholder="Назва виду відносин" autoFocus value={v.name} onChange={(x) => set({ ...v, name: x.target.value })} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); save(); } }} />
      <div className="row">
        <Select aria-label="Характер відносин" value={v.tone} onChange={(x) => set({ ...v, tone: x.target.value as Tone })}>{TONES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>
        <Select aria-label="Лінія" value={v.line} onChange={(x) => set({ ...v, line: x.target.value as Line })}>{LINES.map(([k, n]) => <option key={k} value={k}>лінія: {n}</option>)}</Select>
        <Select aria-label="Знак" value={v.icon} onChange={(x) => set({ ...v, icon: x.target.value })}>{TYPE_ICONS.map(([k, n]) => <option key={k} value={k}>знак: {n}</option>)}</Select>
      </div>
      <label className="check"><input type="checkbox" checked={v.directed} onChange={(x) => set({ ...v, directed: x.target.checked })} /> нерівні: є старша й залежна сторона</label>
      <div className="row"><button type="button" className="btn small primary" disabled={!v.name.trim()} onClick={save}>Зберегти вид</button><button type="button" className="btn small ghost" onClick={() => onDone('')}>Скасувати</button></div>
    </div>
  );
}
/** Свої види відносин: перелік для налаштувань. */
export function OwnTypes() {
  const [open, setOpen] = useState('');
  const own = list('pacttype');
  return (
    <div className="own-types">
      {own.map((e) => (open === e.id ? <OwnType key={e.id} e={e} onDone={() => setOpen('')} /> : (
        <div className="row" key={e.id}><TypeMark t={typeOf(e.id)} /><span>{nameOf(e)}</span><span className="muted">{list('pact').filter((p) => p.type === e.id).length || 'ніде'} {list('pact').some((p) => p.type === e.id) ? 'відносин' : 'не використано'}</span><span className="spacer" />
          <button className="icon-btn" aria-label={`Змінити вид: ${nameOf(e)}`} onClick={() => setOpen(e.id)}><Icon name="edit" size={15} /></button><button className="icon-btn" aria-label={`Прибрати вид: ${nameOf(e)}`} onClick={() => { trash(e.id); toast('Вид прибрано в кошик. Відносини, де його вжито, лишилися.'); }}><Icon name="remove" size={15} /></button></div>)))}
      {!own.length && <p className="muted">Своїх видів ще немає.</p>}
      {open === 'new' ? <OwnType onDone={() => setOpen('')} /> : <button className="btn small" onClick={() => setOpen('new')}><Icon name="add" size={14} /> Додати свій вид</button>}
    </div>
  );
}

const Clash = ({ ps }: { ps: Entity[] }) => (ps.length ? <p className="set-note"><Icon name="warn" size={15} /> Одночасно з цим не може діяти: {ps.map((p) => typeOf(p.type).name.toLocaleLowerCase('uk')).join(', ')}. Попереднє завершиться тією самою датою й лишиться в історії.</p> : null);

export function PactForm({ a: a0 = '', b: b0 = '', onDone, onCancel }: { a?: string; b?: string; onDone: (id: string) => void; onCancel: () => void }) {
  const states = list('state');
  const [a, setA] = useState(a0), [b, setB] = useState(b0), [type, setType] = useState('');
  const [step, setStep] = useStep();
  const [war, setWar] = useState('');
  const t = type ? typeOf(type) : null, ready = !!a && !!b && a !== b && !!type;
  const same = ready && between(a, b).some((p) => active(p) && p.type === type);
  const save = () => { const d = startPact(a, b, type, { ...step, conflictId: type === 'war' ? war : '' }); if (d) { finish(d, `${t!.name}: ${nameOf(get(a))} — ${nameOf(get(b))}`); onDone(d.id); } };
  const side = (v: string, set: (x: string) => void, other: string, label: string) => <div className="field"><label htmlFor={`side-${label}`}>{label}</label><Select id={`side-${label}`} value={v} onChange={(e) => set(e.target.value)}><option value="">Оберіть державу</option>{states.filter((s) => s.id !== other).map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}</Select></div>;
  return (
    <div className="pact-form">
      <div className="sides">{side(a, setA, b, t?.roles?.[0] ? `Перша держава: ${t.roles[0]}` : 'Перша держава')}<button type="button" className="icon-btn" title="Поміняти місцями" aria-label="Поміняти держави місцями" onClick={() => { setA(b); setB(a); }}><Icon name="swap" size={16} /></button>{side(b, setB, a, t?.roles?.[1] ? `Друга держава: ${t.roles[1]}` : 'Друга держава')}</div>
      <Types value={type} onChange={setType} />
      {ready && !same && <Clash ps={contradicts(a, b, type)} />}
      {same && <p className="set-note">Такі відносини між ними вже діють.</p>}
      <StepFields step={step} set={setStep} />
      {type === 'war' && list('conflict').length > 0 && <div className="field"><label htmlFor="war-link">Запис із «Воєн та конфліктів»</label><Select id="war-link" value={war} onChange={(e) => setWar(e.target.value)}><option value="">не пов’язувати</option>{list('conflict').map((c) => <option key={c.id} value={c.id}>{nameOf(c)}</option>)}</Select></div>}
      <div className="row"><button className="btn primary" disabled={!ready || same} onClick={save}><Icon name="check" size={15} /> Записати</button><button className="btn ghost" onClick={onCancel}>Скасувати</button></div>
    </div>
  );
}

/* ---------- Одні відносини ---------- */
const ACT_LABEL: Record<Act, string> = { start: 'початок', type: 'зміна виду', end: 'завершення', resume: 'відновлення', note: 'примітка' };
export function PactCard({ p, onGone, onState }: { p: Entity; onGone: () => void; onState?: (id: string) => void }) {
  const t = typeOf(p.type), a = get(p.a)!, b = get(p.b)!, on = active(p), edit = canEdit(), log = logOf(p.id);
  const [act, setAct] = useState<Act | ''>('');
  const [type, setType] = useState('');
  const [step, setStep] = useStep();
  const begin = (x: Act) => { setAct(act === x ? '' : x); setType(''); setStep({ ...step, date: '', reason: '' }); };
  const pair = `${nameOf(a)} — ${nameOf(b)}`;
  const run = () => {
    const d = act === 'end' ? finish(endPact(p.id, step), `Завершено: ${t.name.toLocaleLowerCase('uk')}, ${pair}`) : act === 'resume' ? finish(resumePact(p.id, step), `Відновлено: ${t.name.toLocaleLowerCase('uk')}, ${pair}`)
      : act === 'type' ? finish(changePact(p.id, type, step), `${pair}: ${typeOf(type).name.toLocaleLowerCase('uk')}`) : finish(notePact(p.id, step), 'Примітку додано');
    if (d) setAct('');
  };
  const name = (s: Entity, role?: string) => <span className="side"><button className="side-name" onClick={() => (onState ? onState(s.id) : go(`s-${s.id}-pol`))}><Flag s={s} size={30} /> {nameOf(s)}</button>{role && <small className="muted">{role}</small>}</span>;
  return (
    <div className="pact-card">
      <div className="pact-sides">{name(a, t.roles?.[0])}<span className={`pact-type tone-${t.tone}`}><Icon name={t.icon as IconName} size={20} /><strong>{t.name}</strong><small>{on ? 'діє' : 'завершено'}</small></span>{name(b, t.roles?.[1])}</div>
      {edit && (
        <div className="row">
          {on && <button className="btn small" aria-pressed={act === 'type'} onClick={() => begin('type')}><Icon name="edit" size={14} /> Змінити вид</button>}
          {on ? <button className="btn small" aria-pressed={act === 'end'} onClick={() => begin('end')}><Icon name="truce" size={14} /> {t.id === 'war' ? 'Завершити війну' : 'Завершити'}</button> : <button className="btn small" aria-pressed={act === 'resume'} onClick={() => begin('resume')}><Icon name="reset" size={14} /> Відновити</button>}
          <button className="btn small" aria-pressed={act === 'note'} onClick={() => begin('note')}><Icon name="own" size={14} /> Примітка</button>
        </div>
      )}
      {act && (
        <div className="card act-form">
          {act === 'type' && <React.Fragment><Types value={type} onChange={setType} />{type && type !== p.type && <Clash ps={contradicts(p.a, p.b, type, p.id)} />}</React.Fragment>}
          {act === 'resume' && <Clash ps={contradicts(p.a, p.b, p.type, p.id)} />}
          <StepFields step={step} set={setStep} eventful={act !== 'note'} reasonLabel={act === 'note' ? 'Історична примітка' : 'Причина або опис'} />
          <div className="row"><button className="btn small primary" disabled={(act === 'type' && (!type || type === p.type)) || (act === 'note' && !step.reason?.trim())} onClick={run}><Icon name="check" size={14} /> Записати</button><button className="btn small ghost" onClick={() => setAct('')}>Скасувати</button></div>
        </div>
      )}
      <div className="form">
        <Field label="Початок" value={p.start} onChange={(v: string) => setPactDate(p.id, 'start', v)} />
        {!on && <Field label="Завершення" value={p.end} onChange={(v: string) => setPactDate(p.id, 'end', v)} />}
        <Field label="Опис або причина" value={p.reason} long rows={3} onChange={(v: string) => patch(p.id, { reason: v })} />
        <Field label="Примітки" value={p.notes} long rows={2} onChange={(v: string) => patch(p.id, { notes: v })} />
        {t.tone === 'war' && list('conflict').length > 0 && <div className="field wide"><label htmlFor={`${p.id}c`}>Запис із «Воєн та конфліктів»</label><Select id={`${p.id}c`} value={get(p.conflictId) ? p.conflictId : ''} onChange={(e) => patch(p.id, { conflictId: e.target.value })}><option value="">не пов’язано</option>{list('conflict').map((c) => <option key={c.id} value={c.id}>{nameOf(c)}</option>)}</Select>{get(p.conflictId) && <button className="linklike" onClick={() => go(hrefFor(get(p.conflictId)!))}>Відкрити запис</button>}</div>}
      </div>
      <h4>Історія змін</h4>
      <ol className="steps-list">
        {log.map((l) => (
          <li key={l.id}><span className="date">{l.date || 'без дати'}</span><span><strong>{ACT_LABEL[l.act as Act] || l.act}</strong>{l.act === 'type' ? `: ${typeOf(l.was).name} → ${typeOf(l.type).name}` : l.act === 'note' ? '' : `: ${typeOf(l.type).name}`}{l.reason && <span className="muted reason"> {l.reason.replace(/[*_[\]]/g, '')}</span>}
            {get(l.eventId) && <button className="linklike" onClick={() => go(hrefFor(get(l.eventId)!))}>подія в хронології</button>}</span>
            {edit && l.act === 'note' && <button className="icon-btn" aria-label="Прибрати примітку" onClick={() => trash(l.id)}><Icon name="remove" size={14} /></button>}</li>
        ))}
      </ol>
      {edit && <div className="row"><button className="btn small danger ghost" onClick={async () => { if (!(await confirmBox({ title: 'Прибрати цей запис?', text: 'Для завершених відносин краще «Завершити»: тоді вони лишаться в історії. Прибирати варто лише помилковий запис.', ok: 'Прибрати' }))) return; const back = removePact(p.id); onGone(); toast('Запис перенесено в кошик', { label: 'Повернути', run: back }); }}><Icon name="remove" size={14} /> Прибрати помилковий запис</button></div>}
    </div>
  );
}

/* ---------- Знать ---------- */
function MoodForm({ s, row, onDone }: { s: Entity; row: { subjectId: string; about: About; value: number }; onDone: () => void }) {
  const [value, setValue] = useState(row.value), [about, setAbout] = useState<About>(row.about);
  const [step, setStep] = useState<Step>({ date: '', reason: '' });
  const save = () => { finish(setMood(s.id, row.subjectId, value, { date: step.date, reason: step.reason, about }), `${row.subjectId ? nameOf(get(row.subjectId)) : 'Знать'}: ${signed(clampMood(value))}, ${moodWord(value)}`); onDone(); };
  return (
    <div className="card act-form">
      <div className="mood-edit"><input type="range" min={-100} max={100} step={5} value={value} aria-label="Ставлення від −100 до +100" onChange={(e) => setValue(Number(e.target.value))} /><input className="year-input" type="number" min={-100} max={100} aria-label="Точне значення" value={value} onChange={(e) => setValue(clampMood(Number(e.target.value)))} /></div>
      <span>{moodWord(value)}</span>
      <div className="field"><label htmlFor="mood-about">Ставлення</label><Select id="mood-about" value={about} onChange={(e) => setAbout(e.target.value as About)}>{ABOUT.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select></div>
      <StepFields step={step} set={setStep} eventful={false} reasonLabel="Причина зміни" />
      <div className="row"><button className="btn small primary" onClick={save}><Icon name="check" size={14} /> Записати зміну</button><button className="btn small ghost" onClick={onDone}>Скасувати</button></div>
    </div>
  );
}
const GENERAL = 'general';
function Nobility({ s }: { s: Entity }) {
  const rows = attitudes(s.id), all = overallMood(s.id, rows), edit = canEdit(), { houses, factions } = nobles(s);
  const [form, setForm] = useState('');
  const [pick, setPick] = useState(false);
  const key = (r: Pick<Attitude, 'subjectId' | 'about'>) => `${r.subjectId || GENERAL}:${r.about}`;
  const known = new Set(rows.map((r) => r.subjectId)), offer = [...houses, ...factions].filter((e) => !known.has(e.id));
  const newRow = form.startsWith('new:') ? { subjectId: form === `new:${GENERAL}` ? '' : form.slice(4), about: '' as About, value: 0 } : null;
  const generalRow = rows.some((r) => !r.subjectId && !r.about);
  return (
    <section className="nobility">
      <h4>Ставлення знаті</h4>
      {all ? <div className="mood-main"><Gauge value={all.value} /><span><strong>{signed(all.value)}</strong> {moodWord(all.value)}{all.average && <span className="muted"> — середнє за родами й фракціями</span>}</span></div> : <p className="muted">Ще не записано.</p>}
      {rows.map((r) => (
        <div className="mood-row" key={key(r)}>
          <div className="row nowrap"><span className="grow-x">{r.subject ? <button className="linklike" onClick={() => go(hrefFor(r.subject!))}>{nameOf(r.subject)}</button> : 'Знать загалом'} <span className="muted">{ABOUT.find(([k]) => k === r.about)![1]}</span></span><strong className="num">{signed(r.value)}</strong>{edit && <button className="icon-btn" title="Записати зміну" aria-label={`Змінити ставлення: ${r.subject ? nameOf(r.subject) : 'знать загалом'}`} onClick={() => setForm(form === key(r) ? '' : key(r))}><Icon name="edit" size={15} /></button>}</div>
          <Gauge value={r.value} small />
          {form === key(r) && <MoodForm s={s} row={r} onDone={() => setForm('')} />}
          <Fold id={`politics.mood.${r.subject?.kind || 'all'}`} className="flat" summary={`Історія змін (${r.steps.length})`}>
            <ol className="steps-list">{[...r.steps].reverse().map((m, i, rev) => <li key={m.id}><span className="date">{m.date || 'без дати'}</span><span>{rev[i + 1] ? `${signed(rev[i + 1].value)} → ` : ''}<strong>{signed(m.value)}</strong> {moodWord(m.value)}{m.reason && <span className="muted reason"> {m.reason.replace(/[*_[\]]/g, '')}</span>}</span>{edit && <button className="icon-btn" aria-label="Прибрати цю зміну" onClick={() => trash(m.id)}><Icon name="remove" size={14} /></button>}</li>)}</ol>
          </Fold>
        </div>
      ))}
      {newRow && <React.Fragment><strong>{newRow.subjectId ? nameOf(get(newRow.subjectId)) : 'Знать загалом'}</strong><MoodForm key={form} s={s} row={newRow} onDone={() => setForm('')} /></React.Fragment>}
      {edit && !newRow && (
        <div className="chips">
          {!generalRow && <button className="chip solo" onClick={() => setForm(`new:${GENERAL}`)}><Icon name="add" size={13} /> Знать загалом</button>}
          {offer.slice(0, 8).map((e) => <button className="chip solo" key={e.id} onClick={() => setForm(`new:${e.id}`)}><Icon name={e.kind === 'dynasty' ? 'dynasty' : 'org'} size={13} /> {nameOf(e)}</button>)}
          <button className="chip solo" onClick={() => setPick(true)}><Icon name="add" size={13} /> Рід або фракція…</button>
        </div>
      )}
      {pick && <PickModal kind={['dynasty', 'org']} single replaces title="Рід або фракція" selected={[]} exclude={[...known].filter(Boolean)} onAdd={(id) => { setPick(false); setForm(`new:${id}`); }} onRemove={() => {}} onClose={() => setPick(false)} />}
    </section>
  );
}

/* ---------- Картка держави ---------- */
const plainDate = (h: HistoryItem) => h.date || 'без дати';
function History({ items, onPact, stateId }: { items: HistoryItem[]; onPact: (id: string) => void; stateId?: string }) {
  const [more, setMore] = useState(false), shown = more ? items : items.slice(-12);
  if (!items.length) return <p className="muted">Політичних подій ще не записано.</p>;
  return (
    <React.Fragment>
      {items.length > shown.length && <button className="btn small ghost" onClick={() => setMore(true)}>Показати всі ({items.length})</button>}
      <ol className="steps-list">
        {shown.map((h) => (
          <li key={h.id}><span className="date">{plainDate(h)}</span><span>{h.type ? <TypeMark t={h.type} /> : <span className="type-mark"><Icon name={h.act === 'mood' ? 'nobility' : 'event'} size={15} /></span>} {h.text}
            {h.act !== 'mood' && h.states.filter((x) => x.id !== stateId).length > 0 && <span className="muted"> {h.states.filter((x) => x.id !== stateId).map((x) => nameOf(x)).join(' — ')}</span>}{h.reason && <span className="muted reason"> {h.reason.replace(/[*_[\]]/g, '')}</span>}
            {h.pactId && <button className="linklike" onClick={() => onPact(h.pactId)}>відносини</button>}{h.eventId && <button className="linklike" onClick={() => go(hrefFor(get(h.eventId)!))}>подія</button>}</span></li>
        ))}
      </ol>
    </React.Fragment>
  );
}
export function StatePolitics({ s, onPact, onNew, onState }: { s: Entity; onPact: (id: string) => void; onNew: () => void; onState: (id: string) => void }) {
  const x = politicsOf(s), edit = canEdit(), ended = pactsOf(s.id).filter((p) => !active(p));
  const line = (p: Entity, other: Entity, role = '') => <span className="chip" key={p.id}><button className="chip-name" onClick={() => onState(other.id)}>{nameOf(other)}</button>{role && <small className="muted">{role === typeOf(p.type).roles?.[0] ? typeOf(p.type).roles![1] : typeOf(p.type).roles![0]}</small>}<button className="chip-x" title="Відносини" aria-label={`Відносини: ${typeOf(p.type).name}, ${nameOf(other)}`} onClick={() => onPact(p.id)}><Icon name="more" size={13} /></button></span>;
  const group = (label: string, icon: IconName, tone: Tone, items: React.ReactNode[]) => items.length > 0 && <div className="pol-group" key={label}><span className={`type-mark tone-${tone}`}><Icon name={icon} size={15} /></span><span className="lbl">{label}</span><div className="chips">{items}</div></div>;
  const of = (t: Exclude<Tone, 'war'>, icon: IconName, label: string) => group(label, icon, t, x.by[t].map((r) => line(r.pact, r.other, r.role)));
  return (
    <div className="state-politics">
      <div className="pol-head"><Flag s={s} size={76} /><div><h2>{nameOf(s)}</h2><span className="muted">{[s.type, s.government].filter((v) => String(v).trim()).join(' · ') || 'тип правління не вказано'}</span>
        <span className={`standing tone-${x.tone}`}><Icon name={x.tone === 'war' ? 'conflict' : x.tone === 'ally' ? 'alliance' : 'politics'} size={14} /> {x.standing}</span></div></div>
      <dl className="facts compact">
        <dt>Правитель</dt><dd>{x.ruler ? <React.Fragment><button className="linklike" onClick={() => go(hrefFor(x.ruler!.person))}>{nameOf(x.ruler.person)}</button>{x.ruler.title && <span className="muted"> {x.ruler.title}</span>}</React.Fragment> : <span className="muted">не вказано</span>}</dd>
        <dt>Правління</dt><dd>{String(s.government).trim() || <span className="muted">не вказано</span>}</dd>
      </dl>
      {edit && <div className="row"><button className="btn small primary" onClick={onNew}><Icon name="add" size={14} /> Нові відносини</button><button className="btn small ghost" onClick={() => go(`s-${s.id}-info`)}><Icon name="edit" size={14} /> Прапор, правитель, устрій</button></div>}
      {group('Поточні війни', 'conflict', 'war', x.wars.map((w, i) => (w.pact ? line(w.pact, w.others[0]) : <span className="chip" key={w.conflict?.id || i}><button className="chip-name" onClick={() => go(hrefFor(w.conflict!))}>{nameOf(w.conflict)}{w.others.length ? ` (${w.others.map((o) => nameOf(o)).join(', ')})` : ''}</button></span>)))}
      {of('ally', 'alliance', 'Союзники')}{of('trade', 'trade', 'Торговельні партнери')}{of('hostile', 'hostile', 'Ворожі держави')}{of('tense', 'tension', 'Напружені відносини')}{of('vassal', 'dynasty', 'Залежність')}{of('truce', 'truce', 'Перемир’я')}{of('diplomacy', 'chronicle', 'Дипломатія')}{of('neutral', 'neutral', 'Нейтральні')}
      <Nobility s={s} />
      <h4>Історія політичних подій</h4>
      <History items={politicalHistory(s.id)} onPact={onPact} stateId={s.id} />
      {ended.length > 0 && <Fold id="politics.ended" className="flat" summary={`Завершені відносини (${ended.length})`}><div className="chips">{ended.map((p) => { const o = get(p.a === s.id ? p.b : p.a)!; return <button className="chip solo" key={p.id} onClick={() => onPact(p.id)}>{typeOf(p.type).name}: {nameOf(o)}</button>; })}</div></Fold>}
    </div>
  );
}

/** Вкладка «Політика» на сторінці держави. */
export function StatePoliticsTab({ s }: { s: Entity }) {
  const [view, setView] = useState<{ pact?: string; fresh?: boolean } | null>(null);
  const p = view?.pact ? get(view.pact) : null;
  return (
    <div className="page narrow">
      {view?.fresh ? <React.Fragment><button className="btn small ghost panel-back" onClick={() => setView(null)}><Icon name="left" size={14} /> До політики держави</button><PactForm a={s.id} onDone={(id) => setView({ pact: id })} onCancel={() => setView(null)} /></React.Fragment>
        : p ? <React.Fragment><button className="btn small ghost panel-back" onClick={() => setView(null)}><Icon name="left" size={14} /> До політики держави</button><PactCard key={p.id} p={p} onGone={() => setView(null)} /></React.Fragment>
          : <React.Fragment><StatePolitics s={s} onPact={(id) => setView({ pact: id })} onNew={() => setView({ fresh: true })} onState={(id) => go(`s-${id}-pol`)} /><div className="row"><button className="btn" onClick={() => go(`politics-${s.id}`)}><Icon name="politics" size={15} /> Показати на політичній мапі</button></div></React.Fragment>}
    </div>
  );
}

/* ---------- Аркуш мапи ---------- */
const rng = (seed: number) => { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
/** Вигадана суходільна пляма: нерівний обрис без жодних справжніх кордонів. */
function land(cx: number, cy: number, r: number, seed: number, grow = 0): string {
  const q = rng(seed), waves = Array.from({ length: 6 }, (_, k) => [q() * Math.PI * 2, (0.2 / (k * 0.75 + 1)) * (0.5 + q()), k + 2]);
  const pts = Array.from({ length: 90 }, (_, i) => { const a = (i / 90) * Math.PI * 2, k = 1 + waves.reduce((n, [p, amp, f]) => n + Math.sin(a * f + p) * amp, 0); return [cx + Math.cos(a) * (r * k + grow) * 1.35, cy + Math.sin(a) * (r * k + grow)]; });
  return `${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(0)} ${y.toFixed(0)}`).join('')}Z`;
}
const LANDS: [number, number, number, number][] = [[820, 640, 400, 12], [1640, 820, 420, 47], [1290, 1240, 190, 8], [380, 1180, 170, 66], [2080, 320, 160, 91], [1330, 260, 150, 23]];
const Sheet = React.memo(function Sheet({ title }: { title: string }) {
  const { w, h } = SHEET, r = rng(303);
  const peaks = Array.from({ length: 46 }, () => { const [cx, cy, rad] = LANDS[Math.floor(r() * 2)], a = r() * 6.28, d = Math.sqrt(r()) * rad * 0.8; return [cx + Math.cos(a) * d * 1.3, cy + Math.sin(a) * d, 0.7 + r() * 0.7]; });
  const waves = Array.from({ length: 60 }, () => [70 + r() * (w - 140), 70 + r() * (h - 140)]).filter(([x, y]) => LANDS.every(([cx, cy, rad]) => Math.hypot((x - cx) / 1.35, y - cy) > rad * 1.28 + 20));
  const cx = 2150, cy = 1210;
  return (
    <svg className="sheet" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <rect className="paper" width={w} height={h} />
      <g className="rhumb">{Array.from({ length: 16 }, (_, i) => <line key={i} x1={cx} y1={cy} x2={cx + Math.cos((i * Math.PI) / 8) * 2600} y2={cy + Math.sin((i * Math.PI) / 8) * 2600} />)}{Array.from({ length: 16 }, (_, i) => <line key={`b${i}`} x1="520" y1="330" x2={520 + Math.cos((i * Math.PI) / 8) * 2600} y2={330 + Math.sin((i * Math.PI) / 8) * 2600} />)}</g>
      {LANDS.map((l) => <g key={l[3]} className="land">{[30, 20, 10].map((g) => <path key={g} className="shore" d={land(...l, g)} />)}<path className="soil" d={land(...l)} /></g>)}
      <g className="relief">{peaks.map(([x, y, k], i) => <path key={i} transform={`translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${k.toFixed(2)})`} d="M-17 10L-3 -13L3 -6L8 -11L20 10M-3 -13L-1 10M8 -11L9 8" />)}{waves.map(([x, y], i) => <path key={`w${i}`} d={`M${x.toFixed(0)} ${y.toFixed(0)}q7 -8 14 0t14 0t14 0`} />)}</g>
      <g className="rose" transform={`translate(${cx} ${cy})`}><circle r="92" /><circle r="80" /><circle r="26" />{Array.from({ length: 32 }, (_, i) => <path key={i} d={`M0 -${i % 4 ? 86 : 80}V-92`} transform={`rotate(${i * 11.25})`} />)}{[45, 0].map((o) => [0, 90, 180, 270].map((a) => <g key={`${o}${a}`} transform={`rotate(${a + o})`}><path className="dark" d={`M0 -${o ? 72 : 112}L${o ? 9 : 15} -${o ? 9 : 15}L0 0Z`} /><path className="light" d={`M0 -${o ? 72 : 112}L-${o ? 9 : 15} -${o ? 9 : 15}L0 0Z`} /></g>))}<text y="-122" textAnchor="middle">Пн</text></g>
      <g className="border"><rect x="18" y="18" width={w - 36} height={h - 36} /><rect x="34" y="34" width={w - 68} height={h - 68} />{Array.from({ length: Math.floor((w - 68) / 80) }, (_, i) => <React.Fragment key={i}>{i % 2 === 0 && <React.Fragment><rect className="tick" x={34 + i * 80} y="22" width="80" height="8" /><rect className="tick" x={34 + i * 80} y={h - 30} width="80" height="8" /></React.Fragment>}</React.Fragment>)}</g>
      {title && <g className="cartouche" transform="translate(74 74)"><path d={`M0 0h${Math.min(620, title.length * 17 + 60)}q16 27 0 54h-${Math.min(620, title.length * 17 + 60)}q16 -27 0 -54z`} /><text x="32" y="36">{title.length > 32 ? `${title.slice(0, 31)}…` : title}</text></g>}
    </svg>
  );
});

/* ---------- Мапа ---------- */
type Panel = { state: string } | { pact: string } | { a: string; b: string } | 'history' | null;
interface Bow { d: string; x: number; y: number }
/** Лінія між державами; кілька відносин однієї пари розходяться віялом. */
function bow(a: { x: number; y: number }, b: { x: number; y: number }, offset: number): Bow {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, cut = Math.min(54, d / 3);
  const m = { x: (a.x + b.x) / 2 + nx * offset * 2, y: (a.y + b.y) / 2 + ny * offset * 2 }, to = (p: { x: number; y: number }) => { const l = Math.hypot(m.x - p.x, m.y - p.y) || 1; return { x: p.x + ((m.x - p.x) / l) * cut, y: p.y + ((m.y - p.y) / l) * cut }; }, p = to(a), q = to(b);
  return { d: `M${p.x} ${p.y}Q${m.x} ${m.y} ${q.x} ${q.y}`, x: (p.x + q.x) / 4 + m.x / 2, y: (p.y + q.y) / 4 + m.y / 2 };
}

export default function PoliticsPage({ id }: { id?: string }) {
  const states = list('state');
  const [panel, setPanel] = useState<Panel>(id && get(id)?.kind === 'state' ? { state: id } : null);
  useEffect(() => { if (id && get(id)?.kind === 'state') setPanel({ state: id }); }, [id]);
  const [labels] = usePref('pol-labels', true);
  const [ended, setEnded] = usePref('pol-ended', false);
  const [mood] = usePref('pol-mood', true);
  const [hidden, setHidden] = usePref<Tone[]>('pol-hidden', []);
  const [moving, setMoving] = useState<{ id: string; x: number; y: number } | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number; to: string } | null>(null);
  const board = useRef<BoardHandle>(null);
  const edit = canEdit();
  const at = positions(states);
  // Спершу видно держави, а не порожні краї аркуша; поки державу тягнуть, полотно не рухається.
  const spread = [...at.values()], xs = spread.map((p) => p.x), ys = spread.map((p) => p.y), bw = Math.max(1150, Math.max(...xs) - Math.min(...xs) + 420), bh = Math.max(760, Math.max(...ys) - Math.min(...ys) + 380);
  const region = spread.length ? [(Math.max(...xs) + Math.min(...xs) - bw) / 2, (Math.max(...ys) + Math.min(...ys) - bh) / 2, bw, bh].map(Math.round).join(' ') : undefined;
  if (moving && at.has(moving.id)) at.set(moving.id, { ...within(moving.x, moving.y), saved: true });
  const every = pacts(), shown = every.filter((p) => (ended || active(p)) && !hidden.includes(typeOf(p.type).tone));
  const tones = TONES.filter(([t]) => every.some((p) => typeOf(p.type).tone === t && (ended || active(p))));
  const pairs = new Map<string, Entity[]>();
  for (const p of shown) { const k = [p.a, p.b].sort().join(); pairs.set(k, [...(pairs.get(k) || []), p]); }
  const clash = clashes();
  const pact = panel && typeof panel === 'object' && 'pact' in panel ? get(panel.pact) : null, state = panel && typeof panel === 'object' && 'state' in panel ? get(panel.state) : null;
  const focus = state ? new Set([state.id, ...pactsOf(state.id).filter((p) => ended || active(p)).flatMap((p) => [p.a, p.b])]) : pact ? new Set([pact.a, pact.b]) : null;
  useEffect(() => { const x = state && positions(list('state')).get(state.id); if (x) { const t = setTimeout(() => board.current?.show(x.x, x.y), 60); return () => clearTimeout(t); } }, [state?.id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.scrim:not(.menu-scrim), .select-pop')) setPanel(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const drag = (e: React.PointerEvent, s: Entity) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
    const from = board.current!.toScene(e.clientX, e.clientY), p = at.get(s.id)!, sx = e.clientX, sy = e.clientY;
    let now: { x: number; y: number } | null = null;
    const move = (m: PointerEvent) => { if (!canEdit() || (!now && Math.hypot(m.clientX - sx, m.clientY - sy) < 5)) return; const q = board.current!.toScene(m.clientX, m.clientY); now = { x: p.x + q.x - from.x, y: p.y + q.y - from.y }; setMoving({ id: s.id, ...now }); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (now) placeState(s.id, now.x, now.y); else setPanel({ state: s.id }); setMoving(null); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  /** Потягнути від держави до держави: нові відносини між ними. */
  const connect = (e: React.PointerEvent, s: Entity) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    const over = (m: PointerEvent) => { const el = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('[data-state]'); return el && el.dataset.state !== s.id ? el.dataset.state! : ''; };
    const move = (m: PointerEvent) => { const q = board.current!.toScene(m.clientX, m.clientY); setLink({ from: s.id, x: q.x, y: q.y, to: over(m) }); };
    const up = (m: PointerEvent) => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setLink(null); setPanel({ a: s.id, b: over(m) }); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const nudge = (e: React.KeyboardEvent, s: Entity) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }, p = at.get(s.id)!;
    if (e.target !== e.currentTarget) return;
    if (d[e.key] && edit) { e.preventDefault(); placeState(s.id, p.x + d[e.key][0], p.y + d[e.key][1]); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPanel({ state: s.id }); }
  };
  const title = useMemo(() => projectName(), [states]);

  if (!states.length) return <div className="page"><h1>Політична мапа</h1><Empty title="Поки немає держав"><p>Мапа показує держави з розділу «Держави». Створіть першу, і вона з’явиться тут сама.</p><div className="row center"><button className="btn primary" onClick={() => go('states')}><Icon name="state" size={16} /> До держав</button></div></Empty></div>;
  return (
    <div className={`tree-page politics-page${panel ? ' with-drawer' : ''}`}>
      <div className="tree-main">
        <div className="toolbar">
          {edit && <button className="btn" disabled={states.length < 2} title={states.length < 2 ? 'Потрібні хоча б дві держави' : undefined} onClick={() => setPanel({ a: state?.id || '', b: '' })}><Icon name="add" size={15} /> Нові відносини</button>}
          {edit && <button className="btn" disabled={states.length < 2} onClick={() => { const undo = arrange(states); board.current?.fit(); play('move'); toast('Держави розставлено за відносинами', { label: 'Скасувати', run: undo }); }}><Icon name="shuffle" size={15} /> Розставити</button>}
          <button className="btn" aria-pressed={panel === 'history'} onClick={() => setPanel(panel === 'history' ? null : 'history')}><Icon name="history" size={15} /> Події світу</button>
          <span className="spacer" /><span className="muted">держав: {states.length}, чинних відносин: {every.filter(active).length}</span>
        </div>
        {clash.length > 0 && <div className="readonly-note clash-note" role="alert"><Icon name="warn" size={15} /> {nameOf(get(clash[0][0].a))} — {nameOf(get(clash[0][0].b))}: водночас записано «{typeOf(clash[0][0].type).name}» і «{typeOf(clash[0][1].type).name}». <button className="linklike" onClick={() => setPanel({ pact: clash[0][0].id })}>Відкрити перше</button> <button className="linklike" onClick={() => setPanel({ pact: clash[0][1].id })}>Відкрити друге</button></div>}
        <Board ref={board} id="politics" width={SHEET.w} height={SHEET.h} region={region} label="Політична мапа" className={`politics${shown.length > 40 ? ' crowded' : ''}`} onBlank={() => setPanel(null)}
          foot={<div className="legend" role="group" aria-label="Які відносини показувати">
            {tones.map(([t, n]) => <button key={t} className={`chip toggle tone-${t}`} aria-pressed={!hidden.includes(t)} onClick={() => setHidden(hidden.includes(t) ? hidden.filter((x) => x !== t) : [...hidden, t])}><Icon name={PACT_TYPES.find((x) => x.tone === t)!.icon as IconName} size={14} /> {n}</button>)}
            {every.some((p) => !active(p)) && <button className="chip toggle" aria-pressed={ended} onClick={() => setEnded(!ended)}><Icon name="history" size={14} /> завершені</button>}
            {!every.length && <span className="muted">{states.length > 1 ? 'Потягніть за кружечок біля держави до іншої держави, щоб записати відносини' : 'Держава стоїть на мапі. Додайте другу, щоб записати відносини'}</span>}
          </div>}>
          <Sheet title={title} />
          <svg className="board-lines" width={SHEET.w} height={SHEET.h}>
            <defs>{TONES.map(([t]) => <marker key={t} id={`pol-${t}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse" className={`tone-${t}`}><path d="M0 .8L9 5L0 9.2L2.4 5z" fill="var(--c)" /></marker>)}</defs>
            {[...pairs.values()].flatMap((ps) => ps.map((p, i) => {
              const t = typeOf(p.type), flip = p.a > p.b, off = (i - (ps.length - 1) / 2) * 46 + (ps.length === 1 ? 14 : 0), c = bow(at.get(p.a)!, at.get(p.b)!, flip ? -off : off), dim = focus && !(focus.has(p.a) && focus.has(p.b) && (pact ? pact.id === p.id : p.a === state!.id || p.b === state!.id));
              return (
                <g key={p.id} className={`pact tone-${t.tone} line-${t.line}${active(p) ? '' : ' over'}${dim ? ' dim' : ''}${pact?.id === p.id ? ' on' : ''}`} data-grab data-click role="button" tabIndex={0} aria-label={`${t.name}: ${nameOf(get(p.a))} — ${nameOf(get(p.b))}${active(p) ? '' : ', завершено'}`}
                  onPointerDown={(e) => e.stopPropagation()} onClick={() => setPanel({ pact: p.id })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPanel({ pact: p.id }); } }}>
                  <path className="touch" d={c.d} /><path className="stroke" d={c.d} markerEnd={t.roles ? `url(#pol-${t.tone})` : undefined} />{t.line === 'double' && <path className="gap" d={c.d} />}
                  <g transform={`translate(${c.x} ${c.y})`}><circle className="badge" r="15" /><g transform="translate(-9 -9)"><Icon name={t.icon as IconName} size={18} /></g>{labels && <text y="31" textAnchor="middle">{t.name}{active(p) ? '' : ' (минуло)'}</text>}</g>
                </g>);
            }))}
            {link && <path className="stroke new" d={`M${at.get(link.from)!.x} ${at.get(link.from)!.y}L${link.x} ${link.y}`} />}
          </svg>
          {states.map((s) => {
            const p = at.get(s.id)!, m = mood ? overallMood(s.id) : null, wars = politicsOf(s).wars.length;
            return (
              <div key={s.id} className={`realm${state?.id === s.id ? ' selected' : ''}${focus && !focus.has(s.id) ? ' dim' : ''}${link?.to === s.id ? ' target' : ''}${moving?.id === s.id ? ' moving' : ''}`} data-grab data-state={s.id} data-click role="button" tabIndex={0} aria-label={`${nameOf(s)}: ${politicsOf(s).standing}`} style={{ left: p.x, top: p.y }} onPointerDown={(e) => drag(e, s)} onKeyDown={(e) => nudge(e, s)}>
                <Flag s={s} size={84} />{wars > 0 && <span className="war-mark" title={wars > 1 ? `Війн: ${wars}` : 'Воює'}><Icon name="conflict" size={15} /></span>}
                {edit && states.length > 1 && <span className="handle" title="Потягніть до іншої держави" onPointerDown={(e) => connect(e, s)}><Icon name="link" size={13} /></span>}
                <span className="realm-name">{nameOf(s)}</span>{m && <Gauge value={m.value} small />}
              </div>);
          })}
        </Board>
      </div>
      {panel && (
        <aside className="drawer" aria-label="Політика">
          <div className="drawer-head"><span className="kicker">{state ? 'Держава' : pact ? 'Відносини' : panel === 'history' ? 'Політичні події світу' : 'Нові відносини'}</span><button className="btn small ghost" aria-label="Закрити панель" onClick={() => setPanel(null)}><Icon name="close" size={15} /></button></div>
          <div className="drawer-body">
            {state ? <React.Fragment><StatePolitics key={state.id} s={state} onPact={(x) => setPanel({ pact: x })} onNew={() => setPanel({ a: state.id, b: '' })} onState={(x) => setPanel({ state: x })} /><div className="row"><button className="btn" onClick={() => go(`s-${state.id}-info`)}><Icon name="state" size={15} /> Відкрити державу</button></div></React.Fragment>
              : pact ? <PactCard key={pact.id} p={pact} onGone={() => setPanel(null)} onState={(x) => setPanel({ state: x })} />
                : panel === 'history' ? <History items={politicalHistory()} onPact={(x) => setPanel({ pact: x })} />
                  : typeof panel === 'object' && 'a' in panel ? <PactForm key={`${panel.a}${panel.b}`} a={panel.a} b={panel.b} onDone={(x) => setPanel({ pact: x })} onCancel={() => setPanel(null)} /> : <p className="muted">Запис прибрано.</p>}
          </div>
        </aside>
      )}
    </div>
  );
}
