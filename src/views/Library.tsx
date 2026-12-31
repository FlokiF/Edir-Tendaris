// Бібліотека знань і літопис: зведені сторінки поверх тих самих записів. Нічого не копіюють і не зберігають.
import { statesIn } from '../lib/textLinks';
import React, { useState } from 'react';
import { list, get, create, patch, trash, restore, nameOf, newId, KIND_LABEL, CARD_KINDS, type Entity, type Kind } from '../lib/store';
import { cards, yearsOf } from '../lib/refs';
import { plainText } from '../lib/richtext';
import { byAlphabet, letterOf } from '../lib/terms';
import { iconOf } from '../lib/sections';
import { eventsOf, dateLabel } from '../timeline';
import { createState } from '../state';
import { Empty, Field, confirmBox, go, hrefFor, toast } from '../ui';
import Select from './Select';
import Icon, { type IconName } from './Icon';

const PAGE = 200;
const low = (s: string) => s.toLocaleLowerCase('uk');
const TEXT: Partial<Record<Kind, string[]>> = { state: ['summary', 'history'], character: ['titles', 'bio'], religion: ['beliefs'], people: ['desc'], creature: ['look', 'history'], god: ['domain', 'bio'], artifact: ['magic', 'history'], term: ['definition'], conflict: ['causes', 'course'], dynasty: ['history'], record: ['notes'] };
const excerpt = (e: Entity) => { for (const k of TEXT[e.kind] || ['desc']) { const t = plainText(String(e[k] || '')).trim(); if (t) return t.slice(0, 160); } return ''; };

/** Алфавітний покажчик: лише ті літери, на які щось є. */
export function Letters({ names, value, onChange }: { names: string[]; value: string; onChange: (l: string) => void }) {
  const letters = [...new Set(names.map(letterOf))].sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : byAlphabet(a, b)));
  if (letters.length < 2) return null;
  return <div className="letters" role="group" aria-label="Алфавітний покажчик">{letters.map((l) => <button key={l} aria-pressed={l === value} onClick={() => onChange(l === value ? '' : l)}>{l}</button>)}</div>;
}

/* ---------- Енциклопедія: усе, що є у всесвіті ---------- */
export function LexiconPage() {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [letter, setLetter] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const all = cards();
  const kinds = CARD_KINDS.filter((k) => all.some((e) => e.kind === k));
  const pool = all.filter((e) => !kind || e.kind === kind);
  const shown = pool.filter((e) => (!letter || letterOf(nameOf(e)) === letter) && (!q.trim() || low(`${nameOf(e)} ${e.altNames || ''} ${e.nicknames || ''}`).includes(low(q.trim())))).sort((a, b) => byAlphabet(nameOf(a), nameOf(b)));
  let last = '';
  return (
    <div className="page">
      <h1>Енциклопедія</h1>
      <p className="hint">Усі записи всесвіту за абеткою. Стаття відкривається на своїй сторінці.</p>
      {!all.length ? <Empty title="Енциклопедія поки порожня"><p>Тут самі з’являтимуться всі ваші держави, персонажі, боги, терміни та інші записи.</p></Empty> : (
        <React.Fragment>
          <div className="toolbar">
            <div className="search"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук за назвою" aria-label="Пошук в енциклопедії" /></div>
            <Select aria-label="Вид запису" value={kind} onChange={(e) => { setKind(e.target.value); setLetter(''); }}><option value="">усі види</option>{kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select>
            <span className="muted">Статей: {shown.length}</span>
          </div>
          <Letters names={pool.map(nameOf)} value={letter} onChange={setLetter} />
          <div className="lexicon">
            {shown.slice(0, limit).map((e) => {
              const l = letterOf(nameOf(e)), head = l !== last;
              last = l;
              const text = excerpt(e);
              return (
                <React.Fragment key={e.id}>
                  {head && <h3 className="letter">{l}</h3>}
                  <button className="lex" onClick={() => go(hrefFor(e))}><Icon name={iconOf(e.kind) as IconName} size={17} /><span className="lex-name">{nameOf(e)}</span><span className="muted">{[KIND_LABEL[e.kind], e.type].filter(Boolean).join(' · ')}</span>{text && <span className="lex-text">{text}</span>}</button>
                </React.Fragment>
              );
            })}
          </div>
          {shown.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>Показати ще ({shown.length - limit})</button>}
          {!shown.length && <p className="muted">Нічого не знайдено.</p>}
        </React.Fragment>
      )}
    </div>
  );
}

/* ---------- Загальна історія: події, війни й періоди всього світу однією стрічкою ---------- */
export function AnnalsPage() {
  const [state, setState] = useState('');
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const states = list('state');
  const all = [...list('event'), ...list('conflict'), ...list('period')];
  const ofState = (e: Entity) => !state || e.stateId === state || statesIn(e).includes(state);
  const rows = all.filter((e) => ofState(e) && (!kind || e.kind === kind)).map((e) => ({ e, y: yearsOf(e) }));
  const dated = rows.filter((r) => r.y).sort((a, b) => a.y![0] - b.y![0] || (a.e.order || 0) - (b.e.order || 0));
  const undated = rows.filter((r) => !r.y);
  const row = ({ e, y }: (typeof rows)[number]) => (
    <button key={e.id} className={`annal ${e.kind}`} onClick={() => go(hrefFor(e))}>
      <span className="date">{(e.kind === 'event' ? dateLabel(e) : [e.start, e.end].filter((x: string) => x?.trim()).join(' — ')) || (y ? String(y[0]) : 'без дати')}</span>
      <Icon name={iconOf(e.kind) as IconName} size={17} />
      <span className="annal-body"><span className="lex-name">{nameOf(e)}</span>
        <span className="muted">{[e.kind === 'event' ? e.type : KIND_LABEL[e.kind], [e.stateId, ...statesIn(e)].map((s) => get(s) && nameOf(get(s))).filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</span>
        {excerpt(e) && <span className="lex-text">{excerpt(e)}</span>}</span>
    </button>
  );
  return (
    <div className="page">
      <h1>Загальна історія</h1>
      <p className="hint">Події, війни та періоди всіх держав за роками. Для паралельних ліній відкрийте «Атлас часу».</p>
      {!all.length ? <Empty title="Літопис ще не розпочато"><p>Додайте подію, війну чи період, і вони стануть тут за порядком.</p><button className="btn primary" onClick={() => go('events')}>До історичних подій</button></Empty> : (
        <React.Fragment>
          <div className="toolbar">
            <Select aria-label="Держава" value={state} onChange={(e) => setState(e.target.value)}><option value="">усі держави</option>{states.map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}</Select>
            <Select aria-label="Що показати" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">усе</option><option value="event">події</option><option value="conflict">війни та конфлікти</option><option value="period">періоди</option></Select>
            <button className="btn ghost" onClick={() => go('history')}><Icon name="atlas" size={16} /> Атлас часу</button>
          </div>
          <div className="annals">{dated.slice(0, limit).map(row)}</div>
          {dated.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>Показати ще ({dated.length - limit})</button>}
          {undated.length > 0 && <React.Fragment><h3>Без року</h3><div className="annals">{undated.slice(0, PAGE).map(row)}</div></React.Fragment>}
          {!rows.length && <p className="muted">За цим вибором нічого немає.</p>}
        </React.Fragment>
      )}
    </div>
  );
}

/* ---------- Хронології держав ---------- */
export function ChroniclesPage() {
  const states = list('state');
  return (
    <div className="page">
      <h1>Хронології держав</h1>
      {!states.length ? <Empty title="Ще немає держав"><button className="btn primary" onClick={createState}>Створити державу</button></Empty> : (
        <div className="cards">
          {states.map((s) => {
            const events = eventsOf(s.id) as Entity[];
            const years = events.map((e) => yearsOf(e)).filter((y): y is [number, number] => !!y);
            return (
              <button key={s.id} className="card state-card" onClick={() => go(`s-${s.id}-road`)}>
                <span className="name">{nameOf(s)}</span>
                <span className="muted">подій: {events.length}</span>
                {years.length > 0 && <span className="meta">{Math.min(...years.map((y) => y[0]))} — {Math.max(...years.map((y) => y[1]))}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------- Власні записи ---------- */
/** Власні категорії з полями: на сторінці «Власні записи» й у налаштуваннях усесвіту. */
export function Categories() {
  const removeCategory = async (id: string, name: string) => {
    if (!(await confirmBox({ title: `Видалити категорію «${name}»?`, text: 'Категорія та її записи будуть приховані разом із нею. Повернути можна з кошика.' }))) return;
    trash(id);
    toast('Категорію перенесено в кошик', { label: 'Повернути', run: () => restore(id) });
  };
  return (
    <React.Fragment>
      {list('category').map((c) => {
        const fields = c.fields as { id: string; label: string; long: boolean }[];
        const set = (next: typeof fields) => patch(c.id, { fields: next });
        return (
          <div className="card" key={c.id}>
            <div className="row nowrap"><div className="grow-x"><Field label="Назва категорії" value={c.name} onChange={(v: string) => patch(c.id, { name: v })} /></div>
              <button className="btn" onClick={() => go(`cat-${c.id}`)}>Записи: {list('record').filter((r) => r.categoryId === c.id).length}</button></div>
            {fields.map((f) => (
              <div className="row era" key={f.id}>
                <input aria-label="Назва поля" placeholder="Назва поля" value={f.label} onChange={(e) => set(fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)))} />
                <label className="check"><input type="checkbox" checked={f.long} onChange={(e) => set(fields.map((x) => (x.id === f.id ? { ...x, long: e.target.checked } : x)))} /> довгий текст</label>
                <button className="btn small ghost" onClick={() => set(fields.filter((x) => x.id !== f.id))}>Прибрати</button>
              </div>
            ))}
            <div className="row">
              <button className="btn small" onClick={() => set([...fields, { id: newId('f'), label: '', long: false }])}><Icon name="add" size={14} /> Додати поле</button>
              <span className="spacer" />
              <button className="btn small danger ghost" onClick={() => void removeCategory(c.id, nameOf(c))}>Видалити категорію</button>
            </div>
          </div>
        );
      })}
      <button className="btn" onClick={() => create('category')}><Icon name="add" size={16} /> Створити категорію</button>
    </React.Fragment>
  );
}
export function OwnPage() {
  return (
    <div className="page narrow">
      <h1>Власні записи</h1>
      <p className="hint">Свій вид записів зі своїми полями, якщо готових розділів замало. Кожна категорія з’являється окремою вкладкою.</p>
      <Categories />
    </div>
  );
}
