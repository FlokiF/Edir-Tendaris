// Поля та блоки, що зв'язують місця з державами й іншими записами.
import React, { useState } from 'react';
import { get, list, patch, nameOf, type Entity } from '../lib/store';
import {
  holdingsOfPlace, holdingsOfState, ownerIds, placeIdsOf, hold, endHolding, resumeHolding, removeHolding,
  ancestors, childrenOf, descendantIds, byTypeThenName,
} from '../lib/geo';
import { go, hrefFor, confirmBox, Empty } from '../ui';
import PickModal from './PickModal';

function Chips({ items, onRemove, note }: { items: Entity[]; onRemove?: (id: string) => void; note?: (e: Entity) => string }) {
  return (
    <div className="chips">
      {items.map((e) => (
        <span className="chip" key={e.id}>
          <button type="button" className="chip-name" onClick={() => go(hrefFor(e))}>{nameOf(e)}{note?.(e) && <span className="muted"> · {note(e)}</span>}</button>
          {onRemove && <button type="button" className="chip-x" aria-label={`Прибрати зв’язок: ${nameOf(e)}`} onClick={() => onRemove(e.id)}>×</button>}
        </span>
      ))}
    </div>
  );
}

/** «Місця» в події, війні, персонажі, організації чи періоді. */
export function PlacesField({ e, label = 'Місця' }: { e: Entity; label?: string }) {
  const [open, setOpen] = useState(false);
  const ids = e.placeIds as string[];
  const add = (id: string) => patch(e.id, { placeIds: [...new Set([...(get(e.id)!.placeIds as string[]), id])] });
  const remove = (id: string) => patch(e.id, { placeIds: (get(e.id)!.placeIds as string[]).filter((x) => x !== id) });
  return (
    <div className="field wide picker">
      <span className="lbl">{label}</span>
      <Chips items={ids.map(get).filter(Boolean) as Entity[]} onRemove={remove} />
      <div><button type="button" className="btn small picker-open" onClick={() => setOpen(true)}>Обрати місця…</button></div>
      {open && <PickModal kind="place" title={label} selected={ids} onAdd={add} onRemove={remove} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Прибрати володіння: «тепер колишнє» (в історії) чи «додано помилково». */
async function drop(placeId: string, stateId: string) {
  const current = holdingsOfPlace(placeId).filter((h) => h.stateId === stateId && !h.ended);
  if (!current.length) return;
  const answer = await confirmBox({
    title: `«${nameOf(get(placeId))}» більше не належить «${nameOf(get(stateId))}»?`,
    text: '«Колишнє володіння» лишає запис в історії. Якщо зв’язок додали помилково, приберіть його зовсім.',
    ok: 'Колишнє володіння', alt: 'Додано помилково', tone: 'primary',
  });
  if (answer) current.forEach((h) => (answer === 'alt' ? removeHolding(h.id) : endHolding(h.id)));
}

function Holding({ h, side }: { h: Entity; side: 'state' | 'place' }) {
  const other = get(side === 'state' ? h.stateId : h.placeId)!;
  return (
    <div className={`row holding ${h.ended ? 'former' : ''}`}>
      <button className="linklike name" onClick={() => go(hrefFor(other))}>{nameOf(other)}</button>
      <input aria-label={`Початок володіння: ${nameOf(other)}`} placeholder="з (дата)" value={h.start} onChange={(e) => patch(h.id, { start: e.target.value })} />
      <input aria-label={`Кінець володіння: ${nameOf(other)}`} placeholder="до (дата)" value={h.end} onChange={(e) => patch(h.id, { end: e.target.value })} />
      {h.ended
        ? <button className="btn small ghost" onClick={() => resumeHolding(h.id)}>Зробити поточним</button>
        : <button className="btn small ghost" onClick={() => endHolding(h.id)}>Стало колишнім</button>}
      <button className="chip-x" aria-label={`Прибрати запис: ${nameOf(other)}`} onClick={() => removeHolding(h.id)}>×</button>
    </div>
  );
}

/** Картка місця: кому належить, куди входить, що містить. */
export function PlaceLinks({ x }: { x: Entity }) {
  const [pick, setPick] = useState<'' | 'state' | 'parent' | 'inside'>('');
  const records = holdingsOfPlace(x.id);
  const owners = ownerIds(x.id);
  const up = ancestors(x);
  const inside = childrenOf(x.id).sort(byTypeThenName);
  const above = [x.id, ...up.map((p) => p.id)];
  return (
    <React.Fragment>
      <div className="field wide picker">
        <span className="lbl">Входить до</span>
        {up.length > 0 ? (
          <div className="breadcrumb">{up.map((p, i) => <React.Fragment key={p.id}>{i > 0 && ' › '}<button type="button" className="linklike" onClick={() => go(hrefFor(p))}>{nameOf(p)}</button></React.Fragment>)}</div>
        ) : <span className="muted">Не входить до іншого місця.</span>}
        <div className="row"><button type="button" className="btn small picker-open" onClick={() => setPick('parent')}>{x.parentId && get(x.parentId) ? 'Змінити…' : 'Обрати…'}</button></div>
      </div>
      <div className="field wide picker">
        <span className="lbl">Містить</span>
        <Chips items={inside} note={(p) => p.type} onRemove={(id) => patch(id, { parentId: '' })} />
        <div><button type="button" className="btn small picker-open" onClick={() => setPick('inside')}>Додати місця всередину…</button></div>
      </div>
      <div className="field wide">
        <span className="lbl">Держави: кому належить</span>
        {records.filter((h) => !h.ended).map((h) => <Holding key={h.id} h={h} side="state" />)}
        {!owners.length && <span className="muted">Зараз не належить жодній державі.</span>}
        <div><button type="button" className="btn small picker-open" onClick={() => setPick('state')}>Обрати державу…</button></div>
        {records.some((h) => h.ended) && (
          <React.Fragment>
            <span className="lbl">Історія володіння</span>
            {records.filter((h) => h.ended).map((h) => <Holding key={h.id} h={h} side="state" />)}
          </React.Fragment>
        )}
      </div>
      {pick === 'state' && <PickModal kind="state" title="Держави, яким належить місце" selected={owners} onAdd={(s) => hold(x.id, s)} onRemove={(s) => drop(x.id, s)} onClose={() => setPick('')} />}
      {pick === 'parent' && <PickModal kind="place" single title="Входить до" selected={x.parentId && get(x.parentId) ? [x.parentId] : []} exclude={[x.id, ...descendantIds(x.id)]} onAdd={(id) => patch(x.id, { parentId: id })} onRemove={() => patch(x.id, { parentId: '' })} onClose={() => setPick('')} />}
      {pick === 'inside' && <PickModal kind="place" title={`Місця всередині: ${nameOf(x)}`} selected={inside.map((p) => p.id)} exclude={above} onAdd={(id) => patch(id, { parentId: x.id })} onRemove={(id) => patch(id, { parentId: '' })} onClose={() => setPick('')} />}
    </React.Fragment>
  );
}

/** Вкладка «Географія» на сторінці держави. */
export function StateGeography({ s }: { s: Entity }) {
  const [open, setOpen] = useState(false);
  const mine = placeIdsOf(s.id);
  const places = (mine.map(get).filter(Boolean) as Entity[]).sort(byTypeThenName);
  const groups = new Map<string, Entity[]>();
  places.forEach((p) => groups.set(p.type || 'Інші місця', [...(groups.get(p.type || 'Інші місця') || []), p]));
  const former = holdingsOfState(s.id).filter((h) => h.ended);
  return (
    <div className="page narrow">
      <div className="row">
        <button className="btn primary picker-open" onClick={() => setOpen(true)}>Обрати міста та землі…</button>
        {list('place').length > 0 && <button className="btn ghost" onClick={() => go('places')}>Уся географія</button>}
      </div>
      {!places.length && <Empty title="У держави ще немає земель"><p>Додайте континенти, краї, провінції, міста, фортеці чи будь-які інші місця. Ієрархія не обов’язкова.</p></Empty>}
      {[...groups].map(([type, items]) => (
        <section className="card" key={type}>
          <h4>{type}</h4>
          {items.map((p) => (
            <div className="row holding" key={p.id}>
              <button className="linklike name" onClick={() => go(hrefFor(p))}>{nameOf(p)}</button>
              <span className="muted grow-x">{ancestors(p).map(nameOf).join(' › ')}</span>
              <button className="chip-x" aria-label={`Прибрати зв’язок: ${nameOf(p)}`} onClick={() => void drop(p.id, s.id)}>×</button>
            </div>
          ))}
        </section>
      ))}
      {former.length > 0 && (
        <section className="card">
          <h4>Колишні володіння</h4>
          {former.map((h) => <Holding key={h.id} h={h} side="place" />)}
        </section>
      )}
      {open && <PickModal kind="place" title={`Землі держави «${nameOf(s)}»`} selected={mine} onAdd={(p) => hold(p, s.id)} onRemove={(p) => drop(p, s.id)} onClose={() => setOpen(false)} />}
    </div>
  );
}
