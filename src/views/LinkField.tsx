// Поле, що посилається на записи іншого розділу (боги релігії, сторони війни, період події).
// Старий текст не губиться: кожну назву з нього можна одним натисканням пов'язати або зробити записом.
import React, { useState } from 'react';
import { get, patch, nameOf, KIND_LABEL, type Entity } from '../lib/store';
import { dropName, linkDef, linkedIds, link, namesIn, onlyMatch, promote } from '../lib/textLinks';
import { unrelate } from '../lib/relations';
import { Field, Picker, go, hrefFor, toast } from '../ui';
import Icon from './Icon';
import PickModal from './PickModal';

export default function LinkField({ e, text, label, hint, free = 'Вписати без запису' }: { e: Entity; text: string; label: string; hint?: string; /** Напис кнопки, що відкриває текст; порожньо — лише посилання. */ free?: string }) {
  const t = linkDef(e.kind, text);
  const [writing, setWriting] = useState(false);
  /** Назва, для якої людина зараз обирає запис. */
  const [asking, setAsking] = useState('');
  const many = t.targets.length > 1;
  const old = String(e[text] || ''), names = old.trim() ? namesIn(old) : [];
  const ids = linkedIds(e, t);
  const change = (next: string[]) => {
    next.filter((id) => !ids.includes(id)).forEach((id) => link(e.id, t, id));
    if (t.many) ids.filter((id) => !next.includes(id)).forEach((id) => (t.rel ? unrelate(e.id, id) : patch(e.id, { [t.field!]: (get(e.id)![t.field!] as string[]).filter((x) => x !== id) })));
    else if (!next.length) patch(e.id, { [t.field!]: '' });
  };
  const turn = (name: string) => {
    const known = onlyMatch(name, t.targets);
    // Держава це, народ чи організація — програма не вгадує: вид обирає людина.
    if (!known && many) return setAsking(name);
    const id = promote(e.id, t, name);
    if (id && !known) toast(`Створено: ${KIND_LABEL[t.targets[0]].toLocaleLowerCase('uk')} «${name}»`, { label: 'Відкрити', run: () => go(hrefFor(get(id)!)) });
  };
  return (
    <div className="field wide link-field" data-link={text}>
      <Picker label={label} kind={t.targets.length > 1 ? t.targets : t.targets[0]} single={!t.many} ids={ids} exclude={[e.id]} onChange={change} hint={hint} />
      {names.length > 0 && (
        <div className="as-text" role="group" aria-label={`${label}: записано текстом`}>
          <span className="muted">Записано текстом:</span>
          {names.map((n) => { const known = onlyMatch(n, t.targets); return (
            <button type="button" key={n} className="chip toggle picker-open" onClick={() => turn(n)} title={known ? `Пов’язати із записом «${nameOf(known)}»` : many ? 'Обрати, чим це є' : `Створити запис: ${KIND_LABEL[t.targets[0]].toLocaleLowerCase('uk')}`}>
              <Icon name={known || many ? 'link' : 'add'} size={13} /> {n} <span className="muted">{known ? 'пов’язати' : many ? 'обрати…' : 'створити'}</span>
            </button>
          ); })}
        </div>
      )}
      {asking && <PickModal kind={t.targets} title={`${label}: «${asking}»`} selected={[]} exclude={[e.id, ...ids]} search={asking} single replaces onAdd={(id) => { link(e.id, t, id); dropName(e.id, t, asking); setAsking(''); }} onRemove={() => {}} onClose={() => setAsking('')} />}
      {old.trim() || writing
        ? <Field label={`${label}: текстом, чого немає серед записів`} value={old} onChange={(v: string) => patch(e.id, { [text]: v })} long rows={1} />
        : free && <button type="button" className="linklike text-toggle picker-open" onClick={() => setWriting(true)}>{free}</button>}
    </div>
  );
}
