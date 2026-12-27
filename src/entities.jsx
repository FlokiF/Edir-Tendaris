// Картки персонажів, династій, релігій, народів та інших сутностей.
import React, { useState } from 'react';
import { get, list, create, patch, trash, restore, nameOf, addAttachment, attachmentUrl, loadAttachment } from './lib/store';
import { Field, Picker, Empty, confirmBox, toast, go, hrefFor } from './ui';
import { dateLabel, allEvents, EventDrawer, EventSearch, addEvent } from './timeline';
import KinPanel from './views/KinPanel';
import { PlacesField, PlaceLinks } from './views/Geo';
import { PLACE_TYPES, pathOf, placeRefs, byTypeThenName } from './lib/geo';
import Extras from './views/Extras';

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
async function shrinkImage(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 640 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(img.height * k);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
}

function Portrait({ c }) {
  React.useEffect(() => { void loadAttachment(c.portraitId); }, [c.portraitId]);
  const pick = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const id = await addAttachment({ mime: 'image/jpeg', name: file.name, data: await shrinkImage(file) });
      patch(c.id, { portraitId: id });
    } catch (_) { toast('Не вдалося прочитати зображення. Спробуйте PNG або JPEG.'); }
  };
  return (
    <div className="portrait-row wide">
      {c.portraitId && attachmentUrl(c.portraitId) ? <img src={attachmentUrl(c.portraitId)} alt={`Портрет: ${nameOf(c)}`} /> : <span className="portrait-empty" />}
      <label className="btn small filebtn">{c.portraitId ? 'Замінити портрет' : 'Додати портрет'}<input type="file" accept="image/*" onChange={pick} /></label>
      {c.portraitId && <button className="btn small ghost" onClick={() => patch(c.id, { portraitId: '' })}>Прибрати</button>}
    </div>
  );
}

export function CharacterForm({ c, kinFirst }) {
  const f = field(c), p = picker(c);
  const events = allEvents().filter((e) => e.characterIds.includes(c.id));
  const others = list('character').filter((x) => x.id !== c.id);
  const setRel = (i, ch) => patch(c.id, { relations: c.relations.map((r, k) => (k === i ? { ...r, ...ch } : r)) });
  const dyns = list('dynasty').filter((d) => d.memberIds.includes(c.id)).map((d) => d.id);
  const rest = allEvents().filter((e) => !e.characterIds.includes(c.id));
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
        <select id={`${c.id}g`} value={c.gender} onChange={(e) => patch(c.id, { gender: e.target.value })}><option value="">не вказано</option><option>Чоловік</option><option>Жінка</option><option>Інше</option></select>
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
            <input value={r.type} list="reltypes" placeholder="Ким доводиться" aria-label="Тип зв’язку" onChange={(e) => setRel(i, { type: e.target.value })} />
            <select value={r.target} aria-label="Персонаж" onChange={(e) => setRel(i, { target: e.target.value })}>
              <option value="">Оберіть персонажа</option>
              {others.map((o) => <option key={o.id} value={o.id}>{nameOf(o)}</option>)}
            </select>
            <button className="btn small ghost" aria-label="Прибрати зв’язок" onClick={() => patch(c.id, { relations: c.relations.filter((_, k) => k !== i) })}>×</button>
          </div>
        ))}
        <datalist id="reltypes">{RELATIONS.map((r) => <option key={r} value={r} />)}</datalist>
        <div><button className="btn small" onClick={() => patch(c.id, { relations: [...c.relations, { type: '', target: '' }] })}>Додати інший зв’язок</button></div>
      </div>
      <EventList events={events} />
      {rest.length > 0 && (
        <div className="field wide">
          <label htmlFor={`${c.id}ev`}>Додати участь у події</label>
          <select id={`${c.id}ev`} value="" onChange={(e) => { const ev = get(e.target.value); if (ev) patch(ev.id, { characterIds: [...ev.characterIds, c.id] }); }}>
            <option value="">Оберіть подію…</option>
            {rest.map((e) => <option key={e.id} value={e.id}>{[dateLabel(e), nameOf(e)].filter(Boolean).join(' — ')}</option>)}
          </select>
        </div>
      )}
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
      <EventList events={allEvents().filter((e) => e.dynastyIds.includes(d.id))} />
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
      {f('founder', 'Засновник (якщо є)')}
      {f('origin', 'Час виникнення')}
      {f('deities', 'Основні божества', { long: true, rows: 2 })}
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
      {f('startYear', 'Рік початку на осі (число)', { placeholder: 'якщо з дати не видно' })}{f('endYear', 'Рік кінця на осі (число)')}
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
      {f('type', 'Тип', { suggestions: PLACE_TYPES })}
      <PlaceLinks x={x} />
      <EventList events={refs.events} />
      <Linked label="Війни та конфлікти" items={refs.conflicts} />
      <Linked label="Персонажі" items={refs.characters} />
      <Linked label="Організації" items={refs.orgs} />
      <Linked label="Історичні періоди" items={refs.periods} />
      {f('desc', 'Опис', { long: true, rows: 8 })}{f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

function ConflictForm({ x }) {
  const f = field(x), p = picker(x);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      {f('type', 'Тип', { suggestions: ['Війна', 'Громадянська війна', 'Повстання', 'Облога', 'Битва', 'Релігійний конфлікт', 'Династична усобиця'] })}
      {f('start', 'Початок')}{f('end', 'Кінець')}
      {f('startYear', 'Рік початку на осі (число)')}
      {f('sideA', 'Одна сторона', { long: true, rows: 2 })}{f('sideB', 'Інша сторона', { long: true, rows: 2 })}
      {p('stateIds', 'Держави-учасниці', 'state')}{p('characterIds', 'Персонажі', 'character')}<PlacesField e={x} />
      {f('causes', 'Причини', { long: true })}{f('course', 'Перебіг', { long: true, rows: 8 })}{f('outcome', 'Підсумок і наслідки', { long: true })}
      <EventList events={allEvents().filter((e) => e.conflictIds.includes(x.id))} />
      {f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

function OrgForm({ x }) {
  const f = field(x), p = picker(x);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      {f('type', 'Тип', { suggestions: ['Орден', 'Гільдія', 'Фракція', 'Партія', 'Культ', 'Таємне товариство', 'Найманці'] })}
      {f('founded', 'Засновано')}{f('dissolved', 'Припинила існування')}
      {p('leaderIds', 'Очільники', 'character')}{p('memberIds', 'Члени', 'character')}{p('stateIds', 'Держави', 'state')}
      <PlacesField e={x} />
      <EventList events={allEvents().filter((e) => e.orgIds.includes(x.id))} />
      {f('desc', 'Опис', { long: true, rows: 8 })}{f('notes', 'Нотатки', { long: true })}
    </div>
  );
}

/** Записи власних категорій: поля задає користувач у налаштуваннях. */
function RecordForm({ x }) {
  const f = field(x);
  const cat = get(x.categoryId);
  const all = ['state', 'character', 'dynasty', 'religion', 'people', 'place', 'conflict', 'org', 'period', 'event', 'record'].flatMap((k) => list(k)).filter((e) => e.id !== x.id);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      {(cat?.fields || []).map((d) => <Field key={d.id} label={d.label || 'Поле без назви'} value={x.values[d.id] || ''} long={d.long} onChange={(v) => patch(x.id, { values: { ...x.values, [d.id]: v } })} />)}
      <div className="field wide">
        <span className="lbl">Пов’язані записи</span>
        <div className="chips">
          {x.refIds.map((id) => get(id)).filter(Boolean).map((e) => (
            <span className="chip" key={e.id}><button className="chip-name" onClick={() => go(hrefFor(e))}>{nameOf(e)}</button><button className="chip-x" aria-label="Прибрати" onClick={() => patch(x.id, { refIds: x.refIds.filter((i) => i !== e.id) })}>×</button></span>
          ))}
          <select value="" aria-label="Пов’язати запис" onChange={(ev) => ev.target.value && patch(x.id, { refIds: [...x.refIds, ev.target.value] })}>
            <option value="">Пов’язати…</option>
            {all.filter((e) => !x.refIds.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}
          </select>
        </div>
      </div>
      {f('notes', 'Нотатки', { long: true, rows: 6 })}
    </div>
  );
}

const FORMS = {
  character: (e) => <CharacterForm c={e} />, dynasty: (e) => <DynastyForm d={e} />, religion: (e) => <ReligionForm r={e} />, people: (e) => <PeopleForm x={e} />,
  period: (e) => <PeriodForm x={e} />, place: (e) => <PlaceForm x={e} />, conflict: (e) => <ConflictForm x={e} />, org: (e) => <OrgForm x={e} />, record: (e) => <RecordForm x={e} />,
};

export function EntityPage({ section, id, category }) {
  const cat = category ? get(category) : null;
  const cfg = category ? { kind: 'record', title: nameOf(cat), add: 'Додати запис', empty: 'Записи вашої власної категорії.' } : SECTIONS[section];
  const base = category ? `cat-${category}` : section;
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  if (category && !cat) return <div className="page"><Empty title="Такої категорії немає" /></div>;
  const items = list(cfg.kind).filter((e) => !category || e.categoryId === category);
  const places = cfg.kind === 'place';
  const types = places ? [...new Set(items.map((e) => e.type).filter(Boolean))] : [];
  const matched = items.filter((e) => (!type || e.type === type) && `${nameOf(e)} ${e.altNames || ''} ${e.nicknames || ''}`.toLocaleLowerCase('uk').includes(q.trim().toLocaleLowerCase('uk')));
  const shown = places ? [...matched].sort(byTypeThenName) : matched;
  const cur = id ? get(id) : null;
  const add = () => { const created = create(cfg.kind, category ? { categoryId: category } : {}); if (created) go(`${base}-${created}`); };
  const remove = async () => {
    if (!(await confirmBox({ title: `Видалити «${nameOf(cur)}»?`, text: 'Запис потрапить у кошик разом зі зв’язками, і його можна буде повернути.' }))) return;
    const rid = cur.id;
    trash(rid);
    go(base);
    toast('Перенесено в кошик', { label: 'Повернути', run: () => restore(rid) });
  };
  return (
    <div className={`entity-page ${cur ? 'has-current' : ''}`}>
      <div className="entity-list">
        <h1>{cfg.title}</h1>
        <button className="btn primary" onClick={section === 'events' ? () => addEvent('', null, null) : add}>{cfg.add}</button>
        {section === 'events' ? <EventSearch /> : items.length > 3 && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук за назвою" aria-label="Пошук за назвою" />}
        {types.length > 1 && <select aria-label="Тип місця" value={type} onChange={(e) => setType(e.target.value)}><option value="">усі типи</option>{types.map((t) => <option key={t}>{t}</option>)}</select>}
        <div className="list">
          {(section === 'events' ? allEvents() : shown).map((e) => (
            <button key={e.id} aria-current={e.id === id ? 'page' : undefined} onClick={() => go(`${base}-${e.id}`)}>
              {section === 'events' && <span className="date">{dateLabel(e) || 'без дати'}</span>}<span>{nameOf(e)}</span>
              {places && (e.type || e.parentId) && <span className="muted">{[e.type, pathOf(e)].filter(Boolean).join(' · ')}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="entity-detail">
        {cur && section === 'events' ? <EventDrawer stateId="" event={cur} onClose={() => go('events')} /> : cur ? (
          <div className="page narrow" key={cur.id}>
            <button className="btn small ghost back" onClick={() => go(base)}>← До списку</button>
            <h2>{nameOf(cur)}</h2>
            {cfg.kind === 'character' && <div className="row"><button className="btn small" onClick={() => go(`tree-${cur.id}`)}>Показати на сімейному дереві</button></div>}
            {FORMS[cfg.kind](cur)}
            <Extras entity={cur} />
            <div className="row end"><button className="btn danger ghost" onClick={remove}>Видалити</button></div>
          </div>
        ) : (
          <Empty title={items.length ? 'Оберіть запис зі списку' : 'Тут поки порожньо'}><p>{cfg.empty}</p></Empty>
        )}
      </div>
    </div>
  );
}
