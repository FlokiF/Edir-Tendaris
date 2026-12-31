// Сторінка держави: хронологія, відомості, структура, зв'язки, експорт.
import { RichView } from './views/RichEditor';
import React from 'react';
import { get, list, create, patch, trash, restore, alive, nameOf } from './lib/store';
import { Field, Picker, Empty, confirmBox, toast, go, hrefFor } from './ui.jsx';
import { Timeline, EventDrawer, eventsOf, dateLabel } from './timeline.jsx';
import { Graph, LinkEditor, NewLink, liveLinks } from './genealogy.jsx';
import { ExportPanel } from './views/ObsidianPage';
import Atlas from './views/Atlas';
import LinkField from './views/LinkField';
import { TypeRow } from './views/TypeRow';
import { periodOf } from './lib/textLinks';
import { moving } from './lib/motion';
import Extras from './views/Extras';
import Fold from './views/Fold';
import Related from './views/Related';
import Portrait from './views/Portrait';
import { StatePoliticsTab } from './views/Politics';
import { dependents } from './lib/relations';
import { StateGeography, CapitalField } from './views/Geo';
import { placeIdsOf, capitalName, capitalOf } from './lib/geo';
const { useState } = React;

const STATUSES = ['Існує', 'Знищена', 'Розпалася', 'Об’єднана', 'Поглинута', 'Відновлена'];
const REL_STATUS = ['Державна', 'Поширена', 'Терпима', 'Переслідувана', 'Заборонена'];

export function createState() {
  const id = create('state');
  go(`s-${id}-info`);
}

async function deleteState(s) {
  const n = list('event').filter((e) => e.stateId === s.id).length;
  if (!(await confirmBox({ title: `Видалити державу «${nameOf(s)}»?`, text: `Вона потрапить у кошик разом зі своєю хронологією (подій: ${n}) і зв’язками. З кошика все можна повернути.${dependents(s) ? ` Інших записів, що згадують її: ${dependents(s)}; вони залишаться.` : ''}` }))) return;
  trash(s.id);
  go('states');
  toast('Державу перенесено в кошик', { label: 'Повернути', run: () => restore(s.id) });
}

function Section({ id, fold, mark, title, children }) {
  return (
    <Fold id={`kingdom.editor.${fold}`} initial className="section" anchor={id} summary={<React.Fragment><span className="mark">{mark}</span>{title}</React.Fragment>}>
      <div className="form">{children}</div>
    </Fold>
  );
}

function Religions({ s }) {
  const setLinks = (religions) => patch(s.id, { religions });
  const setOne = (id, ch) => setLinks(s.religions.map((r) => (r.id === id ? { ...r, ...ch } : r)));
  return (
    <React.Fragment>
      <Picker label="Релігії цієї держави" kind="religion" ids={s.religions.map((r) => r.id)}
        onChange={(ids) => setLinks(ids.map((id) => s.religions.find((r) => r.id === id) || { id, status: '', influence: '' }))}
        onRemove={async (id) => {
          const l = s.religions.find((r) => r.id === id);
          return !(l.status || l.influence) || confirmBox({ title: 'Прибрати релігію з держави?', text: 'Статус і вплив, записані для цієї держави, буде стерто. Сама релігія залишиться.', ok: 'Прибрати' });
        }} />
      {s.religions.map((l) => {
        const r = get(l.id);
        if (!r) return null;
        const set = (k) => (v) => patch(r.id, { [k]: v });
        return (
          <Fold id={`kingdom.editor.religion.${r.id}`} className="card wide" key={r.id} summary={<React.Fragment>{nameOf(r)} {l.status && <span className="pill">{l.status}</span>}</React.Fragment>}>
            <div className="form">
              <Field label="Статус у цій державі" value={l.status} onChange={(v) => setOne(r.id, { status: v })} suggestions={REL_STATUS} />
              <Field label="Вплив на цю державу" value={l.influence} onChange={(v) => setOne(r.id, { influence: v })} long />
              <p className="hint wide">Поля нижче спільні для всіх держав із цією релігією.</p>
              <Field label="Назва" value={r.name} onChange={set('name')} />
              <LinkField e={r} text="founder" label="Засновники" />
              <Field label="Час виникнення" value={r.origin} onChange={set('origin')} />
              <LinkField e={r} text="deities" label="Боги цієї релігії" free="" />
              <Field label="Основні вірування" value={r.beliefs} onChange={set('beliefs')} long />
              <Field label="Поширення" value={r.spread} onChange={set('spread')} long rows={2} />
              <Field label="Нотатки" value={r.notes} onChange={set('notes')} long rows={2} />
            </div>
          </Fold>
        );
      })}
    </React.Fragment>
  );
}

function Info({ s }) {
  const f = (k, label, extra) => <Field label={label} value={s[k]} onChange={(v) => patch(s.id, { [k]: v })} {...extra} />;
  const p = (k, label, kind, extra) => <Picker label={label} kind={kind} ids={s[k]} onChange={(v) => patch(s.id, { [k]: v })} {...extra} />;
  const jump = (id) => { const el = document.getElementById(id); if (el) { el.open = true; el.scrollIntoView({ behavior: moving() ? 'smooth' : 'auto' }); } };
  return (
    <div className="page narrow">
      <nav className="jumps" aria-label="Категорії">
        {[['sa', 'Основне'], ['sb', 'Заснування'], ['sc', 'Політика'], ['sd', 'Релігія'], ['se', 'Опис']].map(([id, t]) => <button key={id} onClick={() => jump(id)}>{t}</button>)}
      </nav>
      <p className="hint">Жодне поле не є обов’язковим. Зміни зберігаються самі.</p>
      <Section id="sa" fold="general" mark="А" title="Основна інформація">
        {f('name', 'Назва держави')}
        {f('altNames', 'Альтернативні назви')}
        {f('nameOrigin', 'Походження назви', { long: true, rows: 2 })}
        <TypeRow e={s} label="Тип держави" />
        {f('status', 'Поточний статус', { suggestions: STATUSES })}
        <Portrait c={s} word="прапор або символ" />
        {p('peopleIds', 'Народ / раса', 'people')}
        <CapitalField s={s} />
        {f('territory', 'Територія', { long: true, rows: 2 })}
        {f('summary', 'Короткий опис', { long: true })}
      </Section>
      <Section id="sb" fold="founding" mark="Б" title="Заснування держави">
        {f('fDate', 'Дата заснування')}
        <LinkField e={s} text="fPeriod" label="Історичний період" />
        <LinkField e={s} text="fFounders" label="Засновники" />
        {f('fOrigin', 'Походження засновників', { long: true, rows: 2 })}
        {f('fReason', 'Причина створення держави', { long: true })}
        {f('fCircumstances', 'Обставини заснування', { long: true })}
        {f('fTerritories', 'Початкові території', { long: true, rows: 2 })}
        {f('fSystem', 'Початковий політичний устрій', { long: true, rows: 2 })}
        {p('fReligionIds', 'Початкова релігія', 'religion')}
        {f('fNotes', 'Додатковий опис', { long: true })}
      </Section>
      <Section id="sc" fold="politics" mark="В" title="Політична структура">
        {f('government', 'Форма правління')}
        <Picker label="Нинішній правитель (якщо не вказати, береться з династичного дерева)" kind="character" single ids={s.rulerId ? [s.rulerId] : []} onChange={(v) => patch(s.id, { rulerId: v[0] || '' })} />
        {p('dynastyIds', 'Правляча династія', 'dynasty')}
        {f('succession', 'Принцип передачі влади', { long: true, rows: 2 })}
        {f('institutions', 'Політичні інституції', { long: true })}
        {f('divisions', 'Адміністративний поділ', { long: true })}
        {f('polFeatures', 'Важливі політичні особливості', { long: true })}
      </Section>
      <Section id="sd" fold="religion" mark="Г" title="Релігія"><Religions s={s} /></Section>
      <Section id="se" fold="history" mark="Д" title="Історичний опис">
        {f('history', 'Культура, особливості, історія', { long: true, rows: 12 })}
        {f('notes', 'Додаткові нотатки', { long: true })}
      </Section>
      <Related e={s} />
      <Extras entity={s} />
      <div className="row end"><button className="btn danger ghost" onClick={() => deleteState(s)}>Видалити державу</button></div>
    </div>
  );
}

function Refs({ items }) {
  if (!items.length) return null;
  return <div className="chips">{items.map((e) => <button key={e.id} className="chip solo" onClick={() => go(hrefFor(e))}>{nameOf(e)}</button>)}</div>;
}
const rich = (text) => (text.trim() ? <RichView text={text} /> : '');

function Block({ title, rows, children }) {
  const filled = rows?.filter(([, v]) => v && (typeof v !== 'string' || v.trim())) || [];
  if (!filled.length && (!children || (Array.isArray(children) && !children.length))) return null;
  return (
    <section className="card">
      <h4>{title}</h4>
      {filled.length > 0 && <dl>{filled.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {children}
    </section>
  );
}

function Structure({ s }) {
  const dyns = alive(s.dynastyIds);
  const chars = list('character').filter((c) => c.stateIds.includes(s.id));
  const religions = s.religions.map((l) => ({ l, r: get(l.id) })).filter((x) => x.r);
  const links = liveLinks();
  const preds = links.filter((l) => l.to === s.id).map((l) => get(l.from));
  const succs = links.filter((l) => l.from === s.id).map((l) => get(l.to));
  const any = [capitalName(s), s.territory, s.government, s.succession, s.institutions, s.divisions, s.polFeatures, s.summary, s.fDate, s.fFounders].some((v) => v.trim()) || s.fFounderIds.some(get) || dyns.length || chars.length || religions.length || preds.length || succs.length || s.peopleIds.length || placeIdsOf(s.id).length;
  if (!any) {
    return (
      <div className="page"><Empty title="Структуру ще не описано"><p>Заповніть відомості про державу, і тут з’явиться її загальна картина.</p><button className="btn primary" onClick={() => go(`s-${s.id}-info`)}>Перейти до відомостей</button></Empty></div>
    );
  }
  return (
    <div className="page">
      {s.summary && <RichView text={s.summary} className="lead" />}
      <div className="cards">
        <Block title="Влада" rows={[['Форма правління', s.government], ['Передача влади', rich(s.succession)], ['Інституції', rich(s.institutions)], ['Особливості', rich(s.polFeatures)]]}>
          {dyns.map((d) => (
            <div key={d.id} className="sub">
              <span className="muted">Правляча династія</span>
              <Refs items={[d]} />
              <Refs items={alive(d.memberIds)} />
            </div>
          ))}
        </Block>
        <Block title="Землі" rows={[['Столиця', capitalOf(s) ? <button className="linklike" onClick={() => go(hrefFor(capitalOf(s)))}>{capitalName(s)}</button> : s.capital], ['Територія', rich(s.territory)], ['Адміністративний поділ', rich(s.divisions)]]}>
          {placeIdsOf(s.id).length > 0 ? <Refs items={alive(placeIdsOf(s.id))} /> : null}
        </Block>
        <Block title="Люди" rows={[]}>
          {(s.peopleIds.length > 0 || chars.length > 0) ? <div><Refs items={alive(s.peopleIds)} /><Refs items={chars} /></div> : null}
        </Block>
        <Block title="Віра" rows={[]}>
          {religions.length ? <div>{religions.map(({ l, r }) => <div key={r.id} className="sub"><Refs items={[r]} />{l.status && <span className="pill">{l.status}</span>}</div>)}</div> : null}
        </Block>
        <Block title="Заснування" rows={[['Дата', s.fDate], ['Період', periodOf(s)], ['Засновники', s.fFounders], ['Причина', rich(s.fReason)]]}>
          {s.fFounderIds.some(get) ? <Refs items={alive(s.fFounderIds)} /> : null}
        </Block>
        <Block title="Спадок" rows={[]}>
          {preds.length || succs.length ? (
            <div>
              {preds.length > 0 && <div className="sub"><span className="muted">Попередники</span><Refs items={preds} /></div>}
              {succs.length > 0 && <div className="sub"><span className="muted">Наступники</span><Refs items={succs} /></div>}
            </div>
          ) : null}
        </Block>
      </div>
    </div>
  );
}

function Links({ s }) {
  const [sel, setSel] = useState(null);
  const all = liveLinks();
  const mine = all.filter((l) => l.from === s.id || l.to === s.id);
  // Уся родина держави: пов'язана компонента графа.
  const family = new Set([s.id]);
  for (let grew = true; grew;) {
    grew = false;
    all.forEach((l) => { if (family.has(l.from) !== family.has(l.to)) { family.add(l.from); family.add(l.to); grew = true; } });
  }
  const ordered = sel ? [...mine].sort((a, b) => (b.id === sel) - (a.id === sel)) : mine;
  const selected = sel && !mine.some((l) => l.id === sel) ? all.find((l) => l.id === sel) : null;
  return (
    <div className="page">
      <NewLink state={s} />
      {mine.length === 0 ? (
        <Empty title="Ця держава поки ні з ким не пов’язана"><p>Гілки необов’язкові. Створіть нащадка або пов’яжіть із наявною державою.</p></Empty>
      ) : (
        <React.Fragment>
          <Graph nodes={list('state').filter((x) => family.has(x.id))} edges={all.filter((l) => family.has(l.from))} current={s.id} selected={sel} onSelect={setSel} />
          {selected && <LinkEditor key={selected.id} link={selected} />}
          {ordered.map((l) => <LinkEditor key={l.id} link={l} />)}
        </React.Fragment>
      )}
    </div>
  );
}

const TABS = [['road', 'Хронологія'], ['time', 'За датами'], ['info', 'Відомості'], ['struct', 'Структура'], ['pol', 'Політика'], ['geo', 'Географія'], ['links', 'Зв’язки'], ['md', 'Obsidian']];

export function StatePage({ id, tab, eventId }) {
  const s = get(id);
  if (!s) return <div className="page"><Empty title="Такої держави немає"><p>Можливо, вона в кошику.</p><button className="btn" onClick={() => go('states')}>До списку держав</button></Empty></div>;
  const ev = eventId ? get(eventId) : null;
  return (
    <div className={`state-page ${ev ? 'with-drawer' : ''}`}>
      <div className="state-main">
        <div className="state-head">
          <h1>{nameOf(s)}</h1>
          <p className="muted">{[s.type, s.status, s.fDate && `заснування: ${s.fDate}`, `подій: ${eventsOf(s.id).length}`].filter(Boolean).join(' · ')}</p>
          <nav className="tabs">
            {TABS.map(([k, t]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(`s-${id}-${k}`)}>{t}</button>)}
          </nav>
        </div>
        {tab === 'info' ? <Info key={id} s={s} /> : tab === 'geo' ? <StateGeography key={id} s={s} /> : tab === 'struct' ? <Structure s={s} /> : tab === 'pol' ? <StatePoliticsTab key={id} s={s} /> : tab === 'links' ? <Links key={id} s={s} /> : tab === 'md' ? <div className="page narrow"><ExportPanel entity={s} /></div> : tab === 'time' ? <Atlas key={id} only={id} /> : <Timeline key={id} state={s} eventId={eventId} />}
      </div>
      {ev && <EventDrawer stateId={id} event={ev} />}
    </div>
  );
}
