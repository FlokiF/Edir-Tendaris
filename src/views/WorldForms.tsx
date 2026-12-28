// Форми нових розділів: божества, сутності, артефакти, терміни. Жодне поле не обов'язкове.
import React, { useId, useMemo, useState } from 'react';
import { get, list, patch, create, trash, restore, nameOf, KIND_LABEL, type Entity, type Kind } from '../lib/store';
import { journeyOf, currentOwner, ownerName } from '../lib/relations';
import { TYPE_LISTS, type TypedKind } from '../lib/typeLists';
import { lookalikes } from '../lib/terms';
import { Field, go, hrefFor, toast } from '../ui';
import { RelatedField } from './Related';
import KinPanel from './KinPanel';
import Portrait from './Portrait';
import PickModal from './PickModal';
import TypeField from './TypeField';
import Select from './Select';
import Fold from './Fold';
import Icon from './Icon';

const text = (e: Entity) => (k: string, label: string, extra: Record<string, unknown> = {}) => <Field label={label} value={e[k]} onChange={(v: string) => patch(e.id, { [k]: v })} {...extra} />;
const LONG = { long: true, rows: 3 };

export function TypeRow({ e, label = 'Тип', word }: { e: Entity; label?: string; word?: string }) {
  const id = useId().replace(/:/g, '');
  return <div className="field"><label htmlFor={id}>{label}</label><TypeField kind={e.kind as TypedKind} word={word} id={id} exceptId={e.id} value={e.type} onChange={(v) => patch(e.id, { type: v })} /></div>;
}

/** Посилання на один чи кілька записів, що зберігаються в самому записі (творець, місце). */
function RefField({ e, field, label, kinds, single }: { e: Entity; field: string; label: string; kinds: Kind[]; single?: boolean }) {
  const [open, setOpen] = useState(false);
  const ids = (single ? [e[field]] : e[field] as string[]).filter((x) => get(x)) as string[];
  const set = (next: string[]) => patch(e.id, { [field]: single ? next[0] || '' : next });
  return (
    <div className="field picker">
      <span className="lbl">{label}</span>
      <div className="chips">
        {ids.map((id) => <span className="chip" key={id}><button type="button" className="chip-name" onClick={() => go(hrefFor(get(id)!))}>{nameOf(get(id))}</button><button type="button" className="chip-x" aria-label={`Прибрати: ${nameOf(get(id))}`} onClick={() => set(ids.filter((x) => x !== id))}><Icon name="close" size={13} /></button></span>)}
        <button type="button" className="btn small picker-open" aria-label={`${label}: обрати`} onClick={() => setOpen(true)}>{single && ids.length ? 'Змінити…' : 'Обрати…'}</button>
      </div>
      {open && <PickModal kind={kinds.length === 1 ? kinds[0] : kinds} title={label} selected={ids} exclude={[e.id]} single={single} replaces={single} onAdd={(id) => set(single ? [id] : [...new Set([...(get(e.id)![field] as string[]), id])])} onRemove={(id) => set((single ? [] : get(e.id)![field] as string[]).filter((x: string) => x !== id))} onClose={() => setOpen(false)} />}
    </div>
  );
}

/* ---------- Божество ---------- */
export const GOD_LINKS: Kind[] = ['religion', 'people', 'place', 'artifact', 'god'];
export function GodForm({ e, kinFirst = false }: { e: Entity; kinFirst?: boolean }) {
  const f = text(e);
  const kin = <div className="wide" key="kin"><KinPanel c={e} /></div>;
  return (
    <div className="form">
      {f('name', 'Ім’я')}{f('altNames', 'Інші імена')}
      {kinFirst && kin}
      <Portrait c={e} word="зображення" />
      {f('titles', 'Титули (перший показується в родоводі)', { long: true, rows: 1 })}
      <div className="field"><label htmlFor={`${e.id}g`}>Стать</label>
        <Select id={`${e.id}g`} value={e.gender} onChange={(x) => patch(e.id, { gender: x.target.value })}><option value="">не вказано</option><option>Чоловік</option><option>Жінка</option><option>Інше</option></Select></div>
      {f('form', 'Форма існування')}
      {f('domain', 'Сфера впливу')}{f('symbols', 'Символи')}
      {f('origin', 'Походження', LONG)}
      {!kinFirst && kin}
      <RelatedField e={e} kinds={['religion']} label="Пов’язані релігії" />
      <RelatedField e={e} kinds={['people']} label="Народи" preset="створений народ" />
      <RelatedField e={e} kinds={['place']} label="Священні місця" preset="священне місце" />
      <RelatedField e={e} kinds={['artifact']} label="Артефакти" />
      <RelatedField e={e} kinds={['god']} label="Відносини з іншими богами" />
      {f('bio', 'Історія та біографія', { long: true, rows: 8 })}{f('notes', 'Примітки', LONG)}
    </div>
  );
}

/* ---------- Сутність ---------- */
export const CREATURE_LINKS: Kind[] = ['place', 'god', 'people', 'character'];
export function CreatureForm({ e }: { e: Entity }) {
  const f = text(e);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      <Portrait c={e} word="зображення" />
      <TypeRow e={e} />{f('classification', 'Класифікація')}
      {f('mind', 'Розумність')}{f('lifespan', 'Тривалість життя')}
      {f('origin', 'Походження', LONG)}{f('look', 'Зовнішність', { long: true, rows: 5 })}
      {f('abilities', 'Здібності', LONG)}{f('weaknesses', 'Слабкості', LONG)}
      {f('habitat', 'Середовище проживання', { long: true, rows: 2 })}{f('spread', 'Географічне поширення', { long: true, rows: 2 })}
      <RelatedField e={e} kinds={['place']} label="Де трапляється" preset="місце проживання" />
      <RelatedField e={e} kinds={['god']} label="Боги" />
      <RelatedField e={e} kinds={['people']} label="Народи" />
      <RelatedField e={e} kinds={['character']} label="Персонажі" />
      {f('history', 'Історія', { long: true, rows: 8 })}{f('notes', 'Примітки', LONG)}
    </div>
  );
}

/* ---------- Артефакт ---------- */
const OWNERS: Kind[] = ['character', 'god', 'state', 'dynasty', 'org', 'people', 'religion', 'creature'];
export const ARTIFACT_LINKS: Kind[] = ['character', 'state', 'god', 'event'];

function Journey({ e }: { e: Entity }) {
  const [pick, setPick] = useState<{ step: string; what: 'owner' | 'place' } | null>(null);
  const steps = journeyOf(e.id);
  const now = currentOwner(e.id);
  const add = () => create('possession', { artifactId: e.id, order: (steps.at(-1)?.order || 0) + 1000 });
  const move = (i: number, dir: number) => { const a = steps[i], b = steps[i + dir]; if (!b) return; const [x, y] = [a.order, b.order]; patch(a.id, { order: y }); patch(b.id, { order: x === y ? x - dir : x }); };
  const step = pick && steps.find((s) => s.id === pick.step);
  return (
    <div className="field wide journey">
      <div className="row"><span className="lbl">Історія володіння</span>{now && ownerName(now) && <span className="pill">зараз: {ownerName(now)}</span>}</div>
      {!steps.length && <p className="hint">Додайте власників по черзі: шлях артефакту складеться у хронологію. Власником може бути людина, бог, держава чи просто напис.</p>}
      {steps.length > 0 && (
        <ol className="steps">
          {steps.map((s, i) => (
            <li key={s.id}>
              <div className="row">
                {get(s.ownerId)
                  ? <button type="button" className="rel-name" onClick={() => go(hrefFor(get(s.ownerId)!))} title={KIND_LABEL[get(s.ownerId)!.kind]}>{nameOf(get(s.ownerId))}</button>
                  : <input aria-label="Власник" placeholder="власник (напис)" value={s.ownerText} onChange={(x) => patch(s.id, { ownerText: x.target.value })} />}
                <button type="button" className="btn small ghost picker-open" onClick={() => setPick({ step: s.id, what: 'owner' })}>{get(s.ownerId) ? 'Змінити…' : 'Обрати із записів…'}</button>
                <span className="spacer" />
                <button type="button" className="icon-btn" title="Раніше" aria-label="Перемістити раніше" disabled={!i} onClick={() => move(i, -1)}><Icon name="up" size={15} /></button>
                <button type="button" className="icon-btn" title="Пізніше" aria-label="Перемістити пізніше" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={15} /></button>
                <button type="button" className="icon-btn" title="Прибрати з історії" aria-label="Прибрати власника" onClick={() => { trash(s.id); toast('Власника прибрано', { label: 'Повернути', run: () => restore(s.id) }); }}><Icon name="close" size={15} /></button>
              </div>
              <div className="row step-line">
                <input aria-label="Від якої дати" placeholder="з (дата)" value={s.start} onChange={(x) => patch(s.id, { start: x.target.value })} />
                <input aria-label="До якої дати" placeholder="до (дата)" value={s.end} onChange={(x) => patch(s.id, { end: x.target.value })} />
                <input className="grow-x" aria-label="Як отримано" placeholder="як отримано: дар, спадок, здобич…" value={s.how} onChange={(x) => patch(s.id, { how: x.target.value })} />
                {get(s.placeId)
                  ? <span className="chip"><button type="button" className="chip-name" onClick={() => go(hrefFor(get(s.placeId)!))}>{nameOf(get(s.placeId))}</button><button type="button" className="chip-x" aria-label="Прибрати місце" onClick={() => patch(s.id, { placeId: '' })}><Icon name="close" size={13} /></button></span>
                  : <button type="button" className="btn small ghost picker-open" onClick={() => setPick({ step: s.id, what: 'place' })}>Місце…</button>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div><button type="button" className="btn small" onClick={add}><Icon name="add" size={14} /> Додати власника</button></div>
      {step && pick && (
        <PickModal kind={pick.what === 'owner' ? OWNERS : 'place'} title={pick.what === 'owner' ? 'Власник артефакту' : 'Де був артефакт'} single replaces selected={[pick.what === 'owner' ? step.ownerId : step.placeId].filter((x) => get(x))}
          onAdd={(id) => { patch(step.id, pick.what === 'owner' ? { ownerId: id, ownerText: '' } : { placeId: id }); setPick(null); }} onRemove={() => patch(step.id, pick.what === 'owner' ? { ownerId: '' } : { placeId: '' })} onClose={() => setPick(null)} />
      )}
    </div>
  );
}

export function ArtifactForm({ e }: { e: Entity }) {
  const f = text(e);
  return (
    <div className="form">
      {f('name', 'Назва')}{f('altNames', 'Інші назви')}
      <Portrait c={e} word="зображення" />
      <TypeRow e={e} />{f('material', 'Матеріал')}
      <RefField e={e} field="creatorIds" label="Творець" kinds={['character', 'god', 'people', 'org', 'creature']} />{f('start', 'Час створення')}
      <RefField e={e} field="originPlaceId" label="Місце створення" kinds={['place']} single />
      <RefField e={e} field="placeId" label="Де зараз" kinds={['place']} single />
      {f('whereabouts', 'Місцезнаходження (уточнення)', { long: true, rows: 1 })}
      <Journey e={e} />
      {f('origin', 'Походження', LONG)}
      {f('magic', 'Магічні властивості', LONG)}{f('abilities', 'Здібності', LONG)}{f('dangers', 'Обмеження та небезпеки', LONG)}
      <RelatedField e={e} kinds={['god']} label="Боги" />
      <RelatedField e={e} kinds={['character', 'state']} label="Персонажі та держави" />
      <RelatedField e={e} kinds={['event']} label="Події" />
      {f('history', 'Історія', { long: true, rows: 8 })}{f('notes', 'Примітки', LONG)}
    </div>
  );
}

/* ---------- Термін ---------- */
export function TermForm({ e }: { e: Entity }) {
  const f = text(e);
  const all = list('term');
  // Порівняння з усім словником — лише коли міняється саме слово, а не на кожну літеру визначення.
  const { same, close } = useMemo(() => lookalikes(e, all), [e.id, e.name, e.altNames, all.length]);
  const chips = (xs: Entity[]) => xs.map((x) => <button type="button" className="chip solo" key={x.id} onClick={() => go(hrefFor(x))}>{nameOf(x)}</button>);
  return (
    <div className="form">
      {f('name', 'Термін')}{f('altNames', 'Інші написання')}
      {same.length > 0 && <div className="set-note wide" role="alert"><Icon name="warn" size={16} /> Таке слово вже є, можливо, це дублікат: <span className="chips inline">{chips(same)}</span></div>}
      {close.length > 0 && <div className="wide similar"><span className="muted">Схожі терміни:</span> <span className="chips inline">{chips(close)}</span></div>}
      <TypeRow e={e} label="Категорія" word="категорію" />{f('pronunciation', 'Вимова', { placeholder: 'необов’язково' })}
      {f('definition', 'Визначення', { long: true, rows: 5 })}
      <div className="wide">
        <Fold id="term.editor.language" className="section" summary="Мова та походження слова">
          <div className="form">{f('lang', 'Мова', { suggestions: [...new Set(list('term').filter((t) => t.id !== e.id).map((t) => t.lang).filter(Boolean))] })}{f('pos', 'Частина мови')}{f('etymology', 'Походження слова', LONG)}</div>
        </Fold>
      </div>
      {f('notes', 'Примітки', LONG)}
    </div>
  );
}
/** Чи є в терміна однойменні серед інших: позначка в списку. */
export const hasTypes = (kind: Kind): kind is TypedKind => kind in TYPE_LISTS;
