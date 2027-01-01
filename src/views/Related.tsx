// Зв'язки запису: універсальний блок для будь-якого розділу. Дані не копіюються — показується сам запис.
import React, { useState } from 'react';
import { get, patch, nameOf, KIND_LABEL, CARD_KINDS, type Entity, type Kind } from '../lib/store';
import { relatedTo, relate, unrelate, artifactsOf } from '../lib/relations';
import { linkedFromModules } from '../lib/modules/find';
import { iconOf } from '../lib/sections';
import { go, hrefFor } from '../ui';
import PickModal from './PickModal';
import Icon, { iconOr, type IconName } from './Icon';

function Rows({ e, kinds }: { e: Entity; kinds: Kind[] }) {
  return (
    <React.Fragment>
      {relatedTo(e.id, kinds).map(({ rel, other }) => (
        <div className="rel-row" key={rel.id}>
          <button type="button" className="rel-name" onClick={() => go(hrefFor(other))} title={KIND_LABEL[other.kind]}><Icon name={iconOf(other.kind) as IconName} size={16} /> {nameOf(other)}</button>
          <input aria-label={`Який зв’язок: ${nameOf(other)}`} placeholder="який зв’язок" value={rel.label} onChange={(x) => patch(rel.id, { label: x.target.value })} />
          <button type="button" className="chip-x" aria-label={`Прибрати зв’язок: ${nameOf(other)}`} title="Прибрати зв’язок" onClick={() => unrelate(e.id, other.id)}><Icon name="close" size={14} /></button>
        </div>
      ))}
    </React.Fragment>
  );
}

/** Поле форми: зв'язки з записами певних видів. preset — підпис нового зв'язку. */
export function RelatedField({ e, kinds, label, preset = '', add = 'Обрати…' }: { e: Entity; kinds: Kind[]; label: string; preset?: string; add?: string }) {
  const [open, setOpen] = useState(false);
  const ids = relatedTo(e.id, kinds).map((x) => x.other.id);
  return (
    <div className="field wide related">
      <span className="lbl">{label}</span>
      <Rows e={e} kinds={kinds} />
      <div><button type="button" className="btn small picker-open" aria-label={`${label}: обрати`} onClick={() => setOpen(true)}><Icon name="link" size={14} /> {add}</button></div>
      {open && <PickModal kind={kinds} title={label} selected={ids} exclude={[e.id]} onAdd={(id) => relate(e.id, id, preset)} onRemove={(id) => unrelate(e.id, id)} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Решта зв'язків: з чим завгодно. except — види, для яких у формі є власне поле. */
export default function Related({ e, except = [] }: { e: Entity; except?: Kind[] }) {
  const [open, setOpen] = useState(false);
  const kinds = CARD_KINDS.filter((k) => !except.includes(k));
  const held = artifactsOf(e.id);
  const related = relatedTo(e.id, kinds);
  const outside = linkedFromModules(e.id);
  return (
    <section className="related block" aria-label="Зв’язки">
      <div className="row"><h4>Зв’язки</h4><span className="spacer" /><button type="button" className="btn small picker-open" onClick={() => setOpen(true)}><Icon name="link" size={14} /> Додати зв’язок…</button></div>
      <Rows e={e} kinds={kinds} />
      {held.map(({ artifact, step }) => (
        <div className="rel-row" key={step.id}>
          <button type="button" className="rel-name" onClick={() => go(hrefFor(artifact))} title="Артефакт"><Icon name="artifact" size={16} /> {nameOf(artifact)}</button>
          <span className="muted">{[step.ownerId === e.id ? 'належав' : 'був тут', [step.start, step.end].filter(Boolean).join(' — ')].filter(Boolean).join(', ')}</span>
        </div>
      ))}
      {outside.map((x) => <div className="rel-row" key={x.doc.id}><button type="button" className="rel-name" onClick={() => go(x.route)} title={x.module}><Icon name={iconOr(x.icon)} size={16} /> {nameOf(x.doc)}</button><span className="muted">{x.label}, {x.module}</span></div>)}
      {!related.length && !held.length && !outside.length && <p className="hint">Пов’яжіть цей запис із будь-яким іншим: зв’язок буде видно на обох сторінках.</p>}
      {open && <PickModal kind={kinds} title={`Зв’язки: ${nameOf(get(e.id))}`} selected={related.map((x) => x.other.id)} exclude={[e.id]} onAdd={(id) => relate(e.id, id)} onRemove={(id) => unrelate(e.id, id)} onClose={() => setOpen(false)} />}
    </section>
  );
}

