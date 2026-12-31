// Картки персонажів, династій, релігій, народів та інших сутностей.
import React, { useState } from 'react';
import { get, list, create, patch, trash, restore, nameOf } from './lib/store';
import { dependents } from './lib/relations';
import { plainText } from './lib/richtext';
import { byAlphabet, letterOf } from './lib/terms';
import { iconOf } from './lib/sections';
import { GodForm, CreatureForm, ArtifactForm, TermForm, GOD_LINKS, CREATURE_LINKS, ARTIFACT_LINKS } from './views/WorldForms';
import Related from './views/Related';
import { Letters } from './views/Library';
import Icon from './views/Icon';
import { Field, Picker, Empty, confirmBox, toast, go, hrefFor } from './ui';
import { dateLabel, allEvents, EventDrawer, EventSearch, addEvent } from './timeline';
import KinPanel from './views/KinPanel';
import Portrait from './views/Portrait';
import { PlacesField, PlaceLinks } from './views/Geo';
import { pathOf, placeRefs, byTypeThenName } from './lib/geo';
import Extras from './views/Extras';
import Select, { Combo } from './views/Select';
import LinkField from './views/LinkField';
import { TypeRow } from './views/TypeRow';
import PickModal from './views/PickModal';
import { sideOf } from './lib/textLinks';

const RELATIONS = ['Дід', 'Баба', 'Онук', 'Онука', 'Дядько', 'Тітка', 'Опікун', 'Наставник', 'Учень', 'Суперник'];

export const SECTIONS = {
  chars: { kind: 'character', title: 'Персонажі', add: 'Додати персонажа', empty: 'Додайте правителів, засновників, полководців чи будь-кого важливого для вашої історії.' },
  dyns: { kind: 'dynasty', title: 'Династії', add: 'Додати династію', empty: 'Династії можна пов’язати з державами, персонажами та подіями.' },
  rels: { kind: 'religion', title: 'Релігії', add: 'Додати релігію', empty: 'Одну релігію можна пов’язати з кількома державами.' },
  peoples: { kind: 'people', title: 'Народи та раси', add: 'Додати народ або расу', empty: 'Опишіть народи й раси та вкажіть, у яких державах вони живуть.' },
  events: { kind: 'event', title: 'Історичні події', add: 'Додати подію', empty: 'Тут зібрані події всіх держав і ті, що не належать жодній.' },
  periods: { kind: 'period', title: 'Історичні періоди', add: 'Додати період', empty: 'Епохи та періоди з початком і кінцем показуються смугами на атласі часу.' },
  wars: { kind: 'conflict', title: 'Війни та конфлікти', add: 'Додати конфлікт', empty: 'Опишіть сторони, причини, перебіг і наслідки.' },
  places: { kind: 'place', title: 'Географія та території', add: 'Додати місце', empty: 'Континенти, краї, міста, річки. Одне місце може входити в інше.' },
  orgs: { kind: 'org', title: 'Організації та фракції', add: 'Додати організацію', empty: 'Ордени, гільдії, партії, таємні товариства.' },
  gods: { kind: 'god', title: 'Пантеон богів', add: 'Додати божество', empty: 'Боги, духи-покровителі чи першосили вашого світу. Усі поля необов’язкові.', links: GOD_LINKS },
  creatures: { kind: 'creature', title: 'Енциклопедія сутностей', add: 'Додати сутність', empty: 'Істоти, духи та незвичайні створіння. Тип можна вписати свій.', links: CREATURE_LINKS },
  artifacts: { kind: 'artifact', title: 'Артефакти', add: 'Додати артефакт', empty: 'Унікальні предмети та їхній шлях від власника до власника.', links: ARTIFACT_LINKS },
  terms: { kind: 'term', title: 'Термінологія', add: 'Додати термін', empty: 'Власний словник: слова, титули, посади, поняття та їхні визначення.' },
};

// Зв'язок, що зберігається на боці держави: редагується з обох боків.
function StatesOf({ label, field, entity }) {
  const ids = list('state').filter((s) => s[field].includes(entity.id)).map((s) => s.id);
  return (
    <Picker label={label} kind="state" ids={ids} onChange={(next) => {
      list('state').forEach((s) => {
        const has = s[field].includes(entity.id), want = next.includes(s.id);
        if (has !== want) patch(s.id, { [field]: want ? [...s[field], entity.id] : s[field].filter((x) => x !== entity.id) });
      });
    }} />
  );
}

/** Події запису: перелік із датами й вибір серед наявних. field — де подія зберігає посилання. */
function EventsField({ entity, field: f }) {
  const [open, setOpen] = useState(false);
  const events = allEvents().filter((e) => e[f].includes(entity.id));
  const set = (id, on) => { const ev = get(id); if (ev) patch(id, { [f]: on ? [...new Set([...ev[f], entity.id])] : ev[f].filter((x) => x !== entity.id) }); };
  return (
    <React.Fragment>
      <EventList events={events} />
      <div className="field wide picker">
        {!events.length && <span className="lbl">Пов’язані події</span>}
        <div><button type="button" className="btn small picker-open" aria-label="Пов’язані події: обрати" onClick={() => setOpen(true)}>Обрати події…</button></div>
      </div>
      {open && <PickModal kind="event" title="Пов’язані події" selected={events.map((e) => e.id)} onAdd={(id) => set(id, true)} onRemove={(id) => set(id, false)} onClose={() => setOpen(false)} />}
    </React.Fragment>
  );
}

function EventList({ events }) {
  if (!events.length) return null;
  return (
    <div className="field wide">
      <span className="lbl">Пов’язані події</span>
      <div className="list">
        {events.map((e) => {
          const sid = get(e.stateId) ? e.stateId : e.stateIds.find(get);
          return (
            <button key={e.id} onClick={() => go(sid ? `s-${sid}-road-${e.id}` : `events-${e.id}`)}>
              <span className="date">{dateLabel(e) || 'без дати'}</span><span>{nameOf(e)}</span><span className="muted">{sid && nameOf(get(sid))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const field = (e) => (k, label, extra) => <Field label={label} value={e[k]} onChange={(v) => patch(e.id, { [k]: v })} {...extra} />;
const picker = (e) => (k, label, kind, extra) => <Picker label={label} kind={kind} ids={e[k]} onChange={(v) => patch(e.id, { [k]: v })} {...extra} />;
const single = (e) => (k, label, kind, extra) => <Picker label={label} kind={kind} single ids={e[k] ? [e[k]] : []} onChange={(v) => patch(e.id, { [k]: v[0] || '' })} {...extra} />;

/* ---------- Персонаж ---------- */
export function CharacterForm({ c, kinFirst }) {
  const f = field(c), p = picker(c);
  const setRel = (i, ch) => patch(c.id, { relations: c.relations.map((r, k) => (k === i ? { ...r, ...ch } : r)) });
  const dyns = list('dynasty').filter((d) => d.memberIds.includes(c.id)).map((d) => d.id);
  // Зв'язок записує хтось один, але видно його з обох боків.
  const back = list('character').flatMap((x) => (x.id === c.id ? [] : x.relations.filter((r) => r.target === c.id).map((r) => ({ who: x, type: r.type }))));
  const [aim, setAim] = useState(-1);
  const kin = <KinPanel c={c} />;
  return (
    <div className="form">
      {f('name', 'Ім’я')}
      {f('nicknames', 'Прізвища та інші імена')}
      {kinFirst && kin}
      <Portrait c={c} />
      {f('born', 'Дата народження')}
      {f('died', 'Дата смерті', { placeholder: 'необов’язково' })}
      <div className="field">
        <label htmlFor={`${c.id}g`}>Стать</label>
        <Select id={`${c.id}g`} value={c.gender} onChange={(e) => patch(c.id, { gender: e.target.value })}><option value="">не вказано</option><option>Чоловік</option><option>Жінка</option><option>Інше</option></Select>
      </div>
      <label className="check"><input type="checkbox" checked={!!c.mark} onChange={(e) => patch(c.id, { mark: e.target.checked ? 'special' : '' })} /> особлива істота (вузол ◎)</label>
      {f('titles', 'Титули (перший показується на дереві)', { long: true, rows: 1 })}
      {f('origin', 'Походження', { long: true, rows: 2 })}
      {p('peopleIds', 'Раса або народ', 'people')}
      {p('stateIds', 'Держави', 'state')}
      <PlacesField e={c} label="Місця в біографії" />
      <Picker label="Династія" kind="dynasty" ids={dyns} onChange={(next) => {
        list('dynasty').forEach((d) => {
          const has = d.memberIds.includes(c.id), want = next.includes(d.id);
          if (has !== want) patch(d.id, { memberIds: want ? [...d.memberIds, c.id] : d.memberIds.filter((x) => x !== c.id) });
        });
      }} />
      {!kinFirst && kin}
      <div className="field wide">
        <span className="lbl">Інші зв’язки</span>
        {c.relations.map((r, i) => (
          <div className="relation" key={i}>
            <Combo value={r.type} options={RELATIONS} placeholder="Ким доводиться" aria-label="Тип зв’язку" onChange={(v) => setRel(i, { type: v })} />
            {get(r.target) && <button type="button" className="rel-name" onClick={() => go(hrefFor(get(r.target)))}>{nameOf(get(r.target))}</button>}
            <button type="button" className="btn small picker-open" aria-label="Персонаж: обрати" onClick={() => setAim(i)}>{get(r.target) ? 'Змінити…' : 'Обрати персонажа…'}</button>
            <button className="btn small ghost" aria-label="Прибрати зв’язок" onClick={() => patch(c.id, { relations: c.relations.filter((_, k) => k !== i) })}><Icon name="close" size={13} /></button>
          </div>
        ))}
        {back.map(({ who, type }, i) => <p className="hint" key={`${who.id}${i}`}><button type="button" className="linklike" onClick={() => go(hrefFor(who))}>{nameOf(who)}</button> записує цього персонажа так: {type || 'зв’язок без назви'}</p>)}
        <div><button className="btn small" onClick={() => patch(c.id, { relations: [...c.relations, { type: '', target: '' }] })}>Додати інший зв’язок</button></div>
        {aim >= 0 && <PickModal kind="character" title="З ким зв’язок" single replaces selected={get(c.relations[aim]?.target) ? [c.relations[aim].target] : []} exclude={[c.id]} onAdd={(id) => { setRel(aim, { target: id }); setAim(-1); }} onRemove={() => setRel(aim, { target: '' })} onClose={() => setAim(-1)} />}
      </div>
      <EventsField entity={c} field="characterIds" />
      {f('bio', 'Біографія', { long: true, rows: 8 })}
      {f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

/* ---------- Інші картки ---------- */
function DynastyForm({ d }) {
  const f = field(d), p = picker(d), one = single(d);
  return (
    <div className="form">
      {f('name', 'Назва')}
      {f('altNames', 'Інші назви')}
      {one('founderId', 'Засновник', 'character')}
      <div className="field wide"><div><button className="btn small" onClick={() => go(`dtree-${d.id}`)}>Відкрити династичне дерево</button></div></div>
      {f('start', 'Дата заснування')}
      {f('end', 'Дата завершення')}
      {p('memberIds', 'Представники', 'character')}
      {p('stateIds', 'Держави', 'state')}
      <StatesOf label="Є правлячою династією в" field="dynastyIds" entity={d} />
      {one('parentId', 'Побічна лінія династії', 'dynasty', { exclude: [d.id] })}
      {d.parentId && get(d.parentId) && one('branchFromId', 'Відгалузилася від персонажа', 'character')}
      {one('successorId', 'Влада перейшла до династії', 'dynasty', { exclude: [d.id] })}
      {f('endReason', 'Чому припинилася лінія', { long: true, rows: 2 })}
      <EventsField entity={d} field="dynastyIds" />
      {f('history', 'Історія династії', { long: true, rows: 8 })}
      {f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

function ReligionForm({ r }) {
  const f = field(r);
  const states = list('state').filter((s) => s.religions.some((x) => x.id === r.id));
  const setOne = (s, ch) => patch(s.id, { religions: s.religions.map((x) => (x.id === r.id ? { ...x, ...ch } : x)) });
  return (
    <div className="form">
      {f('name', 'Назва')}
      {f('altNames', 'Інші назви')}
      <LinkField e={r} text="founder" label="Засновники" hint="Персонаж або божество." />
      {f('origin', 'Час виникнення')}
      <LinkField e={r} text="deities" label="Боги цієї релігії" hint="Записи з «Пантеону богів». Один бог може належати кільком релігіям." free="" />
      {f('beliefs', 'Основні вірування', { long: true, rows: 5 })}
      {f('spread', 'Поширення', { long: true })}
      {f('notes', 'Нотатки', { long: true })}
      <Picker label="Держави з цією релігією" kind="state" ids={states.map((s) => s.id)}
        onRemove={async (id) => {
          const l = get(id).religions.find((x) => x.id === r.id);
          return !(l.status || l.influence) || confirmBox({ title: 'Прибрати зв’язок із державою?', text: 'Записаний для неї статус і вплив буде стерто.', ok: 'Прибрати' });
        }}
        onChange={(next) => list('state').forEach((s) => {
          const has = s.religions.some((x) => x.id === r.id), want = next.includes(s.id);
          if (has !== want) patch(s.id, { religions: want ? [...s.religions, { id: r.id, status: '', influence: '' }] : s.religions.filter((x) => x.id !== r.id) });
        })} />
      {states.map((s) => {
        const l = s.religions.find((x) => x.id === r.id);
        return (
          <div className="card wide" key={s.id}>
            <h4>{nameOf(s)}</h4>
            <div className="form">
              <Field label="Статус (державна, поширена, заборонена…)" value={l.status} onChange={(v) => setOne(s, { status: v })} />
              <Field label="Вплив на державу" value={l.influence} onChange={(v) => setOne(s, { influence: v })} long />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PeopleForm({ x }) {
  const f = field(x);
  return (
    <div className="form">
      {f('name', 'Назва')}
      {f('altNames', 'Інші назви')}
      {f('origin', 'Походження', { long: true })}
      {f('desc', 'Опис: культура, особливості', { long: true, rows: 8 })}
      {f('notes', 'Нотатки', { long: true })}
      <StatesOf label="Держави" field="peopleIds" entity={x} />
    </div>
  );
}

function PeriodForm({ x }) {
  const f = field(x), p = picker(x);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      {f('start', 'Початок')}{f('end', 'Кінець')}
      {f('startYear', 'Рік початку на осі (число)', { placeholder: 'якщо з дати не видно' })}{f('endYear', 'Рік кінця на осі (число)', { placeholder: 'якщо з дати не видно' })}
      <EventList events={allEvents().filter((e) => e.periodId === x.id)} />
      {p('stateIds', 'Стосується держав (порожньо = всього світу)', 'state')}
      <PlacesField e={x} />
      {f('desc', 'Опис', { long: true, rows: 8 })}{f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

function Linked({ label, items }) {
  if (!items.length) return null;
  return <div className="field wide"><span className="lbl">{label}</span><div className="chips">{items.map((y) => <button className="chip solo" key={y.id} onClick={() => go(hrefFor(y))}>{nameOf(y)}</button>)}</div></div>;
}

function PlaceForm({ x }) {
  const f = field(x);
  const refs = placeRefs(x.id);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      <TypeRow e={x} />
      <PlaceLinks x={x} />
      <EventsField entity={x} field="placeIds" />
      <Linked label="Війни та конфлікти" items={refs.conflicts} />
      <Linked label="Персонажі" items={refs.characters} />
      <Linked label="Організації" items={refs.orgs} />
      <Linked label="Історичні періоди" items={refs.periods} />
      {f('desc', 'Опис', { long: true, rows: 8 })}{f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

function ConflictForm({ x }) {
  const sided = new Set([...sideOf(x, 'A'), ...sideOf(x, 'B')].map((e) => e.id));
  const f = field(x), p = picker(x);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      <TypeRow e={x} />
      {f('start', 'Початок')}{f('end', 'Кінець')}
      {f('startYear', 'Рік початку на осі (число)', { placeholder: 'якщо з дати не видно' })}{f('endYear', 'Рік кінця на осі (число)', { placeholder: 'якщо з дати не видно' })}
      <LinkField e={x} text="sideA" label="Одна сторона" hint="Держави, організації, династії, народи чи персонажі." />
      <LinkField e={x} text="sideB" label="Інша сторона" />
      <Picker label="Інші причетні держави" kind="state" ids={x.stateIds.filter((id) => !sided.has(id))} exclude={[...sided]} onChange={(v) => patch(x.id, { stateIds: v })} />
      {p('characterIds', 'Персонажі', 'character')}<PlacesField e={x} />
      {f('causes', 'Причини', { long: true })}{f('course', 'Перебіг', { long: true, rows: 8 })}{f('outcome', 'Підсумок і наслідки', { long: true })}
      <EventsField entity={x} field="conflictIds" />
      {f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

function OrgForm({ x }) {
  const f = field(x), p = picker(x);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      <TypeRow e={x} />
      {f('founded', 'Засновано')}{f('dissolved', 'Припинила існування')}
      {p('leaderIds', 'Очільники', 'character')}{p('memberIds', 'Члени', 'character')}{p('stateIds', 'Держави', 'state')}
      <PlacesField e={x} />
      <EventsField entity={x} field="orgIds" />
      {f('desc', 'Опис', { long: true, rows: 8 })}{f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

/** Записи власних категорій: поля задає користувач у налаштуваннях. */
function RecordForm({ x }) {
  const f = field(x);
  const cat = get(x.categoryId);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      {(cat?.fields || []).map((d) => <Field key={d.id} label={d.label || 'Поле без назви'} value={x.values[d.id] || ''} long={d.long} onChange={(v) => patch(x.id, { values: { ...x.values, [d.id]: v } })} />)}
      {f('notes', 'Нотатки', { long: true, rows: 6 })}
    </div>
  );
}

const FORMS = {
  character: (e) => <CharacterForm c={e} />, dynasty: (e) => <DynastyForm d={e} />, religion: (e) => <ReligionForm r={e} />, people: (e) => <PeopleForm x={e} />,
  period: (e) => <PeriodForm x={e} />, place: (e) => <PlaceForm x={e} />, conflict: (e) => <ConflictForm x={e} />, org: (e) => <OrgForm x={e} />, record: (e) => <RecordForm x={e} />,
  god: (e) => <GodForm e={e} />, creature: (e) => <CreatureForm e={e} />, artifact: (e) => <ArtifactForm e={e} />, term: (e) => <TermForm e={e} />,
};

export function EntityPage({ section, id, category }) {
  const cat = category ? get(category) : null;
  const cfg = category ? { kind: 'record', title: nameOf(cat), add: 'Додати запис', empty: 'Записи вашої власної категорії.' } : SECTIONS[section];
  const base = category ? `cat-${category}` : section;
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [letter, setLetter] = useState('');
  if (category && !cat) return <div className="page"><Empty title="Такої категорії немає" /></div>;
  const items = list(cfg.kind).filter((e) => !category || e.categoryId === category);
  const places = cfg.kind === 'place', terms = cfg.kind === 'term';
  const typed = ['place', 'creature', 'artifact', 'term', 'org', 'conflict'].includes(cfg.kind);
  const types = typed ? [...new Set(items.map((e) => e.type).filter(Boolean))].sort(byAlphabet) : [];
  // У словнику шукаємо й у визначеннях.
  const words = (e) => `${nameOf(e)} ${e.altNames || ''} ${e.nicknames || ''} ${terms ? plainText(e.definition) : ''}`.toLocaleLowerCase('uk');
  const matched = items.filter((e) => (!type || e.type === type) && (!letter || letterOf(nameOf(e)) === letter) && (!q.trim() || words(e).includes(q.trim().toLocaleLowerCase('uk'))));
  const shown = places ? [...matched].sort(byTypeThenName) : typed ? [...matched].sort((a, b) => byAlphabet(nameOf(a), nameOf(b))) : matched;
  const cur = id ? get(id) : null;
  const add = () => { const created = create(cfg.kind, category ? { categoryId: category } : {}); if (created) go(`${base}-${created}`); };
  const remove = async () => {
    const n = dependents(cur);
    if (!(await confirmBox({ title: `Видалити «${nameOf(cur)}»?`, text: `Запис потрапить у кошик разом зі зв’язками, і його можна буде повернути.${n ? ` Пов’язаних записів: ${n}. Вони залишаться, лише без посилання на цей.` : ''}` }))) return;
    const rid = cur.id;
    trash(rid);
    go(base);
    toast('Перенесено в кошик', { label: 'Повернути', run: () => restore(rid) });
  };
  return (
    <div className={`entity-page ${cur ? 'has-current' : ''}`}>
      <div className="entity-list">
        <h1>{cfg.title}</h1>
        <button className="btn primary" onClick={section === 'events' ? () => addEvent('', null, null) : add}><Icon name="add" size={16} /> {cfg.add}</button>
        {cfg.kind === 'god' && items.length > 0 && <button className="btn" onClick={() => go('gtree')}><Icon name="tree" size={16} /> Родовід богів</button>}
        {cfg.kind === 'god' && <button className="btn" onClick={() => go('pantheon')}><Icon name="hierarchy" size={16} /> Ієрархія пантеону</button>}
        {section === 'events' ? <EventSearch /> : (terms || items.length > 3) && items.length > 0 && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={terms ? 'Слово або визначення' : 'Пошук за назвою'} aria-label={terms ? 'Пошук за словом чи визначенням' : 'Пошук за назвою'} />}
        {types.length > 1 && <Select aria-label={places ? 'Тип місця' : terms ? 'Категорія' : 'Тип'} value={type} onChange={(e) => setType(e.target.value)}><option value="">{terms ? 'усі категорії' : 'усі типи'}</option>{types.map((t) => <option key={t}>{t}</option>)}</Select>}
        {terms && items.length > 5 && <Letters names={items.map(nameOf)} value={letter} onChange={setLetter} />}
        <div className="list">
          {(section === 'events' ? allEvents() : shown).map((e) => (
            <button key={e.id} aria-current={e.id === id ? 'page' : undefined} onClick={() => go(`${base}-${e.id}`)}>
              {section === 'events' && <span className="date">{dateLabel(e) || 'без дати'}</span>}<span>{nameOf(e)}</span>
              {typed && !places && e.type && <span className="muted">{e.type}</span>}
              {places && (e.type || e.parentId) && <span className="muted">{[e.type, pathOf(e)].filter(Boolean).join(' · ')}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="entity-detail">
        {cur && section === 'events' ? <EventDrawer stateId="" event={cur} onClose={() => go('events')} /> : cur ? (
          <div className="page narrow" key={cur.id}>
            <button className="btn small ghost back" onClick={() => go(base)}>← До списку</button>
            <h2 className="with-icon"><Icon name={iconOf(cfg.kind)} size={24} /> {nameOf(cur)}</h2>
            {cfg.kind === 'god' && <div className="row"><button className="btn small" onClick={() => go(`gtree-${cur.id}`)}><Icon name="tree" size={15} /> Показати в родоводі</button></div>}
            {cfg.kind === 'character' && <div className="row"><button className="btn small" onClick={() => go(`tree-${cur.id}`)}>Показати на сімейному дереві</button></div>}
            {FORMS[cfg.kind](cur)}
            <Related e={cur} except={cfg.links || []} />
            <Extras entity={cur} />
            <div className="row end"><button className="btn danger ghost" onClick={remove}><Icon name="remove" size={16} /> Видалити</button></div>
          </div>
        ) : (
          <Empty title={items.length ? 'Оберіть запис зі списку' : 'Тут поки порожньо'}><p>{cfg.empty}</p></Empty>
        )}
      </div>
    </div>
  );
}
