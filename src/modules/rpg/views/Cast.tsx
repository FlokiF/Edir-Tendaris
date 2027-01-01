// Чаклування: розрахунок до кидка, джерела мани, перевірка створення, влучання, результат.
import React, { useState } from 'react';
import { oops } from '../../../ui';
import Select from '../../../views/Select';
import { CHANNELS, ELEMENTS, CLASSES } from '../rules/tables';
import { cast, charge, plan, type Casted, type CastOptions } from '../rules/actions';
import { signed } from '../rules/dice';
import { derive, naturalOf } from '../rules/hero';
import { analyse, sealMode } from '../rules/spell';
import { known, spell } from '../rules/create';
import { act, find } from '../data';
import type { Hero, Known } from '../model';
import { DiceRow, Die, Modal, Num, useRoll } from './bits';
import SpellForm from './SpellForm';

export function Outcome({ r }: { r: Casted }) {
  return (
    <div className="rpg-outcome" data-ok={r.ok} aria-live="polite">
      <h4>{r.ok ? 'Закляття вдалося' : 'Закляття не вдалося'}</h4>
      {r.creation && <p><DiceRow r={r.creation.roll} /> {signed(r.creation.bonus)} = <strong>{r.creation.total}</strong> проти СК {r.creation.dc}</p>}
      {r.attack && <p>Влучання: <DiceRow r={r.attack.roll} /> {signed(r.attack.bonus)} = <strong>{r.attack.total}</strong>{r.attack.dc !== null ? `, КБ ${r.attack.dc}: ${r.miss ? 'промах' : 'влучання'}` : ''}{r.crit ? ' · природна 20, кубики подвоєно' : ''}</p>}
      {r.effects.map((e, i) => <p key={i}>{e.text}{e.rolled && <React.Fragment>: <span className="rpg-dice">{e.rolled.dice.map((v, j) => <Die key={j} value={v} sides={6} />)}</span> = <strong className="rpg-big">{e.rolled.total}</strong></React.Fragment>}</p>)}
      <p className="muted">Витрачено {r.paid} МН.{r.recoil ? ` Віддача: ${r.recoil} шкоди.` : ''}{r.drained ? ' Мана вичерпана: персонаж знепритомнів.' : ''}</p>
    </div>
  );
}
/** spell — вивчене закляття або null, тоді це імпровізація з нуля. */
export default function Cast({ id, source, onClose }: { id: string; source: Known | null; onClose: () => void }) {
  const h = find('heroes', id)!.data as Hero, d = derive(h);
  const [own, setOwn] = useState<Known>(() => source || known(spell({ name: 'Імпровізація', element: h.pools[0]?.element || 'fire', parts: [] }))), [edit, setEdit] = useState(!source);
  const usable = d.channels.filter((c) => c.rank > 0), first = usable.find((c) => c.key === own.channel) || usable.find((c) => c.natural) || usable[0];
  const [o, setO] = useState<CastOptions>({ channel: first?.key || 'hands', prepared: !!source?.prepared, onMe: own.range === 0, outside: 0, insideFirst: false, put: 0, target: '', vessel: '', outsideFrom: '' });
  const [fuse, setFuse] = useState(false), [asCharge, setCharge] = useState(false), [ac, setAc] = useState(''), [hit, setHit] = useState(true), [done, setDone] = useState<Casted | null>(null), creation = useRoll(), aim = useRoll();
  const changed = !!source && JSON.stringify([own.element, own.parts, own.range, own.area, own.duration]) !== JSON.stringify([source.element, source.parts, source.range, source.area, source.duration]);
  const opt: CastOptions = { ...o, prepared: !!source?.prepared && !changed, fuse }, p = plan(h, d, own, opt), set = (c: Partial<CastOptions>) => setO({ ...o, ...c }), outer = sealMode(own) === 'outer', natural = naturalOf(h).includes(o.channel);
  const boxes = h.items.filter((i) => i.artifact && i.artifact.mana > 0 && (!i.artifact.element || i.artifact.element === own.element)), vessels = h.items.filter((i) => i.kind === 'vessel' || i.kind === 'artifact' || i.kind === 'magic'), canCharge = h.klass === 'archer' && o.channel === 'infusion' && own.parts.some((x) => x.fn === 'enchant');
  const errors = asCharge ? p.errors.filter((e) => !e.startsWith('Усі концентрації')) : p.errors, attacks = p.defences.includes('attack') && !fuse && !asCharge;
  const go = async () => {
    try {
      const roll = creation.options;
      const r = asCharge ? charge(h, p, o.target || 'боєприпас', roll) : cast(h, p, { ...roll, attack: attacks ? { ac: ac.trim() ? Number(ac) : null, ...aim.options } : null, flat: fuse, ...(fuse ? { weaponHit: { crit: false, miss: !hit } } : {}) });
      const hurt = r.recoil > 0;
      if (await act([{ id, done: r }], { sound: r.ok ? 'gameSpell' : hurt ? 'gameHurt' : 'gameFail', label: own.name })) setDone(r);
    } catch (e: any) { oops(e.message); }
  };
  if (done) return <Modal title={own.name} onClose={onClose} foot={<button className="btn primary" onClick={onClose}>Готово</button>}><Outcome r={done} /></Modal>;
  return (
    <Modal wide={edit} title={own.name || 'Закляття'} onClose={onClose} foot={<React.Fragment><span className="muted">{p.needCheck ? `Перевірка створення, СК ${p.dc}: ${p.why.join(', ')}` : 'Без перевірки створення'}</span><span className="spacer" /><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" disabled={errors.length > 0 || (p.needCheck && !creation.ready) || (attacks && !aim.ready)} onClick={() => void go()}>{asCharge ? 'Вкласти заряд' : 'Застосувати'} · {p.cost} МН</button></React.Fragment>}>
      <div className="rpg-castgrid">
        <div className="field"><label>Канал</label><Select aria-label="Канал" value={o.channel} onChange={(e) => set({ channel: e.target.value })}>{usable.map((c) => <option key={c.key} value={c.key}>{CHANNELS[c.key].name} · МК {signed(c.mk)}{c.natural ? ' · природжений' : ''}</option>)}</Select></div>
        <div className="field"><label>Ціль</label><input aria-label="Ціль" value={o.target} placeholder="хто або що" onChange={(e) => set({ target: e.target.value })} /></div>
      </div>
      <div className="chips">
        <button type="button" className="chip toggle" aria-pressed={!!o.onMe} onClick={() => set({ onMe: !o.onMe })}>Діє на мене</button>
        <button type="button" className="chip toggle" aria-pressed={!!o.hard} title="Складна форма або несприятливі умови" onClick={() => set({ hard: !o.hard })}>Майстер вимагає перевірку</button>
        {h.klass === 'tank' && natural && <button type="button" className="chip toggle" aria-pressed={!!o.big} title={CLASSES.tank.perks[0].text} onClick={() => set({ big: !o.big })}>Великий тупий предмет або щит</button>}
        {h.klass === 'warrior' && natural && <button type="button" className="chip toggle" aria-pressed={fuse} title={CLASSES.warrior.perks[0].text} onClick={() => setFuse(!fuse)}>Злиття з ударом</button>}
        {fuse && <button type="button" className="chip toggle" aria-pressed={hit} onClick={() => setHit(!hit)}>{hit ? 'Удар зброєю влучив' : 'Удар зброєю не влучив'}</button>}
        {h.klass === 'assassin' && natural && own.area === 'one' && own.parts.some((x) => x.fn === 'destroy') && <button type="button" className="chip toggle" aria-pressed={!!o.ambush} title={CLASSES.assassin.perks[1].text} onClick={() => set({ ambush: !o.ambush })}>Удар зненацька +1к6</button>}
        {h.turn.round > 0 && ([['main', 'Основна дія'], ['bonus', 'Бонусна'], ['reaction', 'Реакція']] as const).map(([k, t]) => <button type="button" key={k} className="chip toggle" aria-pressed={(o.action || 'main') === k} onClick={() => set({ action: k })}>{t}</button>)}
        {canCharge && <button type="button" className="chip toggle" aria-pressed={asCharge} title={CLASSES.archer.perks[0].text} onClick={() => setCharge(!asCharge)}>Зберегти як заряд ({h.charges.length}/{d.charges})</button>}
        {source && <button type="button" className="chip toggle" aria-pressed={edit} onClick={() => { if (edit) setOwn(source); setEdit(!edit); }}>Змінити параметри на цей раз</button>}
      </div>
      {edit && <SpellForm brief={!!source} value={own} onChange={setOwn} gift={p.gift} int={d.safe} elements={h.pools.map((x) => x.element)} />}
      {outer && <div className="rpg-castgrid"><div className="field"><label>Предмет-вмістилище</label><Select aria-label="Предмет-вмістилище" value={o.vessel || ''} onChange={(e) => set({ vessel: e.target.value })}><option value="">оберіть</option>{vessels.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></div><Num label="Вклад, МН" value={o.put || 0} onChange={(put) => set({ put })} /></div>}
      <details className="rpg-more"><summary>Зовнішня мана</summary><div className="rpg-castgrid"><Num label="Зовнішніх МН" value={o.outside || 0} max={p.cost} onChange={(outside) => set({ outside })} />
        <div className="field"><label>Звідки</label><Select aria-label="Звідки мана" value={o.outsideFrom || ''} onChange={(e) => set({ outsideFrom: e.target.value })}><option value="">інше джерело (рахує майстер)</option>{boxes.map((i) => <option key={i.id} value={i.id}>{i.name}: {i.artifact!.mana} МН</option>)}</Select></div>
        <div className="field"><label>При провалі спершу витрачається</label><Select aria-label="Порядок джерел" value={o.insideFirst ? '1' : ''} onChange={(e) => set({ insideFirst: !!e.target.value })}><option value="">зовнішня мана</option><option value="1">власна мана</option></Select></div></div></details>
      {p.needCheck && <section><h4>Перевірка створення: к20 {signed(p.bonus)} проти СК {p.dc}</h4>{creation.view}</section>}
      {attacks && <section><h4>Влучання: к20 {signed(p.bonus)} проти КБ</h4><div className="row"><div className="field rpg-numfield"><label>КБ цілі</label><input className="rpg-num" aria-label="КБ цілі" inputMode="numeric" value={ac} placeholder="знає майстер" onChange={(e) => setAc(e.target.value.replace(/\D/g, ''))} /></div></div>{aim.view}</section>}
      {p.defences.some((x) => x !== 'attack') && <p>СК опору цілі: <strong>{p.resist}</strong></p>}
      <p className="muted">{p.cost} МН{(o.outside || 0) > 0 ? ` (зовнішніх ${o.outside})` : ''} · {ELEMENTS[own.element].name}: доступно {p.pool < 0 ? 0 : d.mana.pools[p.pool].free} · {analyse(own).conc && !asCharge ? `концентрація ${d.conc.used + 1}/${d.conc.max}` : 'без концентрації'}</p>
      {errors.map((e) => <p className="warn" key={e}>{e}</p>)}{p.warnings.map((e) => <p className="hint" key={e}>{e}</p>)}
    </Modal>
  );
}
