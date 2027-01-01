// Бібліотека персонажів гри.
import React, { useState } from 'react';
import type { Host } from '../../../lib/modules/host';
import { Empty } from '../../../ui';
import Icon from '../../../views/Icon';
import Select from '../../../views/Select';
import { all, canEdit, create, useRpg } from '../data';
import { importFile } from '../io';
import { buildCreature } from '../rules/create';
import { derive } from '../rules/hero';
import { CLASSES, RACES } from '../rules/tables';
import { Bars, Demo, Element, Face, linkNames, to } from './bits';
import Create, { hasDraft } from './Create';
import Sheet from './Sheet';

export function HeroCard({ x }: { x: ReturnType<typeof all<'heroes'>>[number] }) {
  const h = x.data, d = derive(h);
  return <button type="button" className="card rpg-herocard" data-herocard={h.name} onClick={() => to('heroes', x.id)}><span className="row"><Face h={h} /><span className="rpg-who"><strong>{h.name || 'Без імені'}</strong><small className="muted">{[h.raceName || RACES[h.race]?.name, CLASSES[h.klass]?.name, `рівень ${d.level}`].filter(Boolean).join(' · ')}</small><span className="row"><Demo on={h.demo} />{h.archived && <span className="badge">в архіві</span>}{d.out && <span className="badge rpg-bad">{d.out}</span>}{h.pools.map((p, i) => <Element key={i} k={p.element} size={13} />)}</span></span></span><Bars h={h} d={d} small />{linkNames(h.links, 'character').length > 0 && <small className="muted"><Icon name="link" size={12} /> {linkNames(h.links, 'character').join(', ')}</small>}</button>;
}
export function ImportButton({ label = 'Імпорт…', onDone }: { label?: string; onDone?: (r: { kind: string; id: string }) => void }) {
  return <label className="btn filebtn rpg-edit"><Icon name="download" size={15} /> {label}<input type="file" accept=".json,application/json" aria-label={label} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; const r = await importFile(f); if (r) onDone?.(r); }} /></label>;
}
export const openImported = (r: { kind: string; id: string }) => to({ hero: 'heroes', spell: 'spells', item: 'items', recipe: 'workshop', campaign: 'campaigns' }[r.kind] || 'heroes', r.id);
function Library() {
  const [q, setQ] = useState(''), [klass, setKlass] = useState(''), [old, setOld] = useState(false), list = all('heroes'), edit = canEdit(), low = q.trim().toLocaleLowerCase('uk');
  const shown = list.filter((x) => x.data.archived === old && (!klass || (klass === 'creature' ? x.data.creature : x.data.klass === klass)) && (!low || `${x.name} ${x.data.player} ${x.data.raceName} ${linkNames(x.data.links, 'character', 'state', 'place', 'org', 'dynasty').join(' ')}`.toLocaleLowerCase('uk').includes(low)));
  return (
    <div className="page rpg" data-rpg="heroes">
      <div className="row"><h1>Персонажі гри</h1><span className="spacer" />{edit && <span className="row rpg-edit"><ImportButton onDone={openImported} /><button className="btn" title="Без волі, характеристики визначає майстер" onClick={async () => { const id = await create('heroes', buildCreature('Нова істота')); if (id) to('heroes', id, 'about'); }}>Істота майстра</button><button className="btn primary" onClick={() => to('heroes', 'new')}><Icon name="add" size={15} /> {hasDraft() ? 'Продовжити створення' : 'Новий персонаж'}</button></span>}</div>
      {list.length > 0 && <div className="row"><input type="search" aria-label="Пошук персонажа" placeholder="Ім’я, гравець, раса, місце…" value={q} onChange={(e) => setQ(e.target.value)} /><Select aria-label="Клас" value={klass} onChange={(e) => setKlass(e.target.value)}><option value="">усі класи</option>{Object.entries(CLASSES).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}<option value="creature">істоти майстра</option></Select><div className="seg" role="group" aria-label="Архів"><button aria-pressed={!old} onClick={() => setOld(false)}>Діючі</button><button aria-pressed={old} onClick={() => setOld(true)}>Архів</button></div></div>}
      <div className="rpg-grid">{shown.map((x) => <HeroCard key={x.id} x={x} />)}</div>
      {!list.length ? <Empty title="Ще немає персонажів гри"><p>Створіть першого за правилами Зерри: шість кроків, розрахунки програма зробить сама.</p></Empty> : !shown.length && <p className="hint">Нікого не знайдено.</p>}
    </div>
  );
}
export default function Heroes({ host, arg, sub }: { host: Host; arg: string; sub: string }) { useRpg(host); return arg === 'new' && canEdit() ? <Create /> : arg ? <Sheet key={arg} id={arg} tab={sub} /> : <Library />; }
