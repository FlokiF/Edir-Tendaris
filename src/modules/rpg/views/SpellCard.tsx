import React from 'react';
import { FUNCTIONS, DURATIONS, ELEMENTS, AREAS } from '../rules/tables';
import { analyse, defenceLine, partText, rangeName, type Gift } from '../rules/spell';
import type { Known, Spell } from '../model';
import { Demo, Element } from './bits';

/** Картка закляття: те саме скрізь — у бібліотеці, комірках, артефактах. */
export default function SpellCard({ s, gift = {}, tools, badges }: { s: Spell | Known; gift?: Gift; tools?: React.ReactNode; badges?: React.ReactNode }) {
  const a = analyse(s);
  return (
    <article className="rpg-spell" style={{ '--el': ELEMENTS[s.element].color } as React.CSSProperties} data-spell={s.name}>
      <div className="row"><strong>{s.name || 'Закляття без назви'}</strong>{badges}<Demo on={'demo' in s && s.demo} /><span className="spacer" /><span className="rpg-cost">{a.cost} МН</span><span className="muted">СК {a.dc}</span></div>
      <div className="row rpg-meta"><Element k={s.element} />{s.parts.map((p, i) => <span key={i}>{FUNCTIONS[p.fn].name}{FUNCTIONS[p.fn].flat ? '' : ` П${p.power}`}: {partText(p, gift)}</span>)}</div>
      <div className="row rpg-meta muted"><span>{rangeName(s.range)}</span><span>{AREAS[s.area].name}</span><span>{DURATIONS[s.duration].name}</span><span>{defenceLine(s)}</span>{a.conc && <span>концентрація</span>}</div>
      {a.errors.length > 0 && <p className="warn">{a.errors[0]}</p>}
      {tools && <div className="row">{tools}</div>}
    </article>
  );
}
