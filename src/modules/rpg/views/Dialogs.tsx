// Вікна дій з листом: перевірка, шкода, відновлення, час, атака, зілля, передавання.
import React, { useState } from 'react';
import { oops, toast } from '../../../ui';
import Select from '../../../views/Select';
import { COVERS, DAMAGE, DIFFICULTY, EMOTIONS, PLACES_KM, STATS, ELEMENTS, MARK_HOURS } from '../rules/tables';
import * as A from '../rules/actions';
import * as F from '../rules/formulas';
import { attackWith, derive } from '../rules/hero';
import { edgeOf, roll, signed, validDice, type Rolled } from '../rules/dice';
import { act, all, find, save } from '../data';
import type { Hero, Owned } from '../model';
import { Cells, Chips, DiceRow, Die, Modal, Num, num, useRoll } from './bits';

type P = { id: string; onClose: () => void };
const heroOf = (id: string) => find('heroes', id)!.data as Hero;
/** Виконати дію: помилка правил — це пояснення людині, а не збій. */
export async function run(id: string, make: (h: Hero) => A.Done, sound?: Parameters<typeof act>[1]) { try { const r = make(heroOf(id)); return (await act([{ id, done: r }], sound)) ? r : null; } catch (e: any) { oops(e.message); return null; } }

export function CheckDialog({ id, onClose, title, parts, origin, dc: fixed, onDone }: P & { title: string; parts: [string, number][]; origin?: string; dc?: number; onDone?: (ok: boolean) => void }) {
  const [dc, setDc] = useState(fixed ? String(fixed) : ''), r = useRoll(), [res, setRes] = useState<A.Check | null>(null), bonus = parts.reduce((a, [, n]) => a + n, 0) + r.options.extra;
  const go = async () => { const c = A.check([...parts, ['інше', r.options.extra]], dc ? Number(dc) : null, r.options.edge, r.options.given); setRes(c); await run(id, (h) => ({ hero: h, log: [A.checkLine(title, c)] }), { sound: 'gameDice', label: title }); if (c.ok !== null) onDone?.(c.ok); };
  return (
    <Modal title={title} onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Закрити</button><button className="btn primary" disabled={!r.ready} onClick={() => void go()}>{res ? 'Кинути ще раз' : 'Кинути'} к20 {signed(bonus)}</button></React.Fragment>}>
      <p className="muted">{parts.filter(([, n]) => n).map(([t, n]) => `${t} ${signed(n)}`).join(' · ') || 'Без бонусів'}</p>
      {origin && <p className="hint">Походження дає перевагу, якщо перевірка стосується: {origin}.</p>}
      <div className="field"><span className="lbl">СК</span><div className="row"><input className="rpg-num" aria-label="СК" inputMode="numeric" value={dc} placeholder="майстер" onChange={(e) => setDc(e.target.value.replace(/\D/g, ''))} />{!fixed && <Chips label="Складність" value={dc} options={DIFFICULTY.map(([t, n]) => [String(n), `${t} ${n}${n === 40 ? '+' : ''}`])} onPick={setDc} />}</div></div>
      {r.view}
      {res && <p className="rpg-outcome" data-ok={res.ok ?? undefined} aria-live="polite" key={res.roll.dice.join() + res.total}><DiceRow r={res.roll} /> {signed(res.bonus)} = <strong className="rpg-big">{res.total}</strong>{res.ok === null ? '' : res.ok ? ' — успіх' : ' — провал'}</p>}
    </Modal>
  );
}
export function HurtDialog({ id, onClose }: P) {
  const h = heroOf(id), d = derive(h), [rows, setRows] = useState([{ type: 'slash', amount: 0 }]), [why, setWhy] = useState(''), r = useRoll(), [res, setRes] = useState<A.Struck | null>(null);
  let seen: A.Struck | null = null; try { seen = rows.some((b) => b.amount > 0) ? A.takeDamage({ ...h, effects: h.effects.map((e) => ({ ...e, conc: false })) }, rows) : null; } catch { /* мертвому шкода не завдається */ }
  const go = async () => { const got = await run(id, (x) => A.takeDamage(x, rows, { edge: r.options.edge, given: r.options.given, why: why || undefined }), { sound: 'gameHurt', label: 'Шкода' }); if (got) setRes(got as A.Struck); };
  if (res) return <Modal title="Шкоду враховано" onClose={onClose} foot={<button className="btn primary" onClick={onClose}>Готово</button>}>{res.log.map((l, i) => <p key={i}>{l.text}</p>)}{res.check && <div className="rpg-outcome" data-ok={res.check.rows.every((x) => x.kept)}><DiceRow r={res.check.roll} /> СК {res.check.dc}{res.check.rows.map((x, i) => <p key={i}>{x.name}: {x.total} — {x.kept ? 'втримано' : 'втрачено'}</p>)}</div>}</Modal>;
  return (
    <Modal title="Отримано шкоду" onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" disabled={!seen || (d.conc.used > 0 && !r.ready)} onClick={() => void go()}>Застосувати</button></React.Fragment>}>
      {rows.map((b, i) => <div className="row" key={i}><Num bare label={`Шкода ${i + 1}`} value={b.amount} onChange={(amount) => setRows(rows.map((x, j) => (j === i ? { ...x, amount } : x)))} /><Select aria-label={`Тип шкоди ${i + 1}`} value={b.type} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))}>{Object.entries(DAMAGE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select>{h.guards[b.type] && <span className="badge on">{{ immune: 'імунітет', resist: 'опір', weak: 'вразливість' }[h.guards[b.type] as 'immune']}</span>}</div>)}
      <button className="btn small" onClick={() => setRows([...rows, { type: 'heat', amount: 0 }])}>Ще один тип шкоди того ж удару</button>
      <input aria-label="Від чого" placeholder="від чого (необов’язково)" value={why} onChange={(e) => setWhy(e.target.value)} />
      {seen && <p>Тілу <strong>{seen.body}</strong>{seen.absorbed ? `, бар’єр поглине ${seen.absorbed}` : ''} → ЗД {seen.hero.hp}/{d.hpMax}{seen.lost ? <span className="warn">, ЖЕ −{num(seen.lost)} → {num(seen.hero.soul)}%</span> : null}</p>}
      {d.conc.used > 0 && seen && seen.body > 0 && <section><h4>Концентрація: СК {F.concentrationDc(seen.body)}, один кидок на всі ({d.conc.used})</h4>{r.view}</section>}
    </Modal>
  );
}
export function HealDialog({ id, onClose, what }: P & { what: 'hp' | 'mana' | 'soul' }) {
  const h = heroOf(id), d = derive(h), [n, setN] = useState(0), [dice, setDice] = useState(''), [pool, setPool] = useState(0), [minus, setMinus] = useState(false), [rolled, setRolled] = useState<Rolled | null>(null), title = { hp: 'Лікування ЗД', mana: 'Мана', soul: 'Життєва енергія' }[what];
  const go = async () => { const ok = await run(id, (x) => what === 'hp' ? A.heal(x, n) : what === 'soul' ? A.changeSoul(x, minus ? -n : n, minus ? 'Втрата ЖЕ' : 'Спеціалізоване лікування') : minus ? A.spendMana(x, n, pool) : A.gainMana(x, n, pool, 'Відновлення'), { sound: minus ? 'gameHurt' : 'gameHeal', label: title }); if (ok) onClose(); };
  return (
    <Modal title={title} onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" disabled={!(n > 0)} onClick={() => void go()}>{minus ? 'Витратити' : 'Додати'} {num(n)}</button></React.Fragment>}>
      {what !== 'hp' && <Chips label="Дія" value={minus ? '-' : '+'} options={[['+', 'Відновити'], ['-', what === 'mana' ? 'Витратити' : 'Втратити']]} onPick={(k) => setMinus(k === '-')} />}
      {what === 'mana' && h.pools.length > 1 && <Chips label="Запас" value={String(pool)} options={h.pools.map((p, i) => [String(i), ELEMENTS[p.element].name])} onPick={(k) => setPool(Number(k))} />}
      <div className="row"><Num label={what === 'soul' ? 'Пунктів ЖЕ' : 'Скільки'} value={n} step={what === 'soul' ? 0.1 : 1} max={what === 'soul' ? 100 : 1e6} onChange={setN} />
        <div className="field"><label>або кубики</label><div className="row"><input aria-label="Кубики" className="rpg-num" placeholder="2к6+4" value={dice} onChange={(e) => setDice(e.target.value)} /><button className="btn small" disabled={!validDice(dice)} onClick={() => { const r = roll(dice); setRolled(r); setN(Math.max(0, r.total)); }}>Кинути</button></div></div></div>
      {rolled && <p className="rpg-dice" key={rolled.dice.join() + n}>{rolled.dice.map((v, i) => <Die key={i} value={v} sides={6} />)}</p>}
      <p className="muted">{what === 'hp' ? `Зараз ${h.hp} з ${d.hpMax}. ЖЕ звичайне лікування не відновлює.` : what === 'mana' ? `Зараз ${d.mana.pools[pool].now} з ${d.mana.pools[pool].max}, доступно ${d.mana.pools[pool].free}.` : 'Природно ЖЕ не відновлюється: лише спеціалізовані цілителі.'}</p>
    </Modal>
  );
}
export function TimeDialog({ id, onClose }: P) {
  const h = heroOf(id), d = derive(h), [hours, setHours] = useState(1), [rest, setRest] = useState(true), set = (c: Partial<Hero>) => void save('heroes', id, { ...h, ...c });
  let seen: Hero | null = null; try { seen = A.passTime(h, hours, { rest }).hero; } catch { /* вмирає */ }
  const full = F.hoursToFullAll(d.mana.pools.map((p) => F.hoursToFull(p.now, p.max, d.emotion, h.km)));
  return (
    <Modal title="Відпочинок і час" onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Закрити</button><button className="btn primary" disabled={!seen} onClick={async () => { if (await run(id, (x) => A.passTime(x, hours, { rest, label: rest ? (hours >= 8 ? 'Довгий відпочинок' : 'Відпочинок') : undefined }), { sound: 'gameHeal', label: 'Час' })) onClose(); }}>Минуло {num(hours)} год</button></React.Fragment>}>
      <Chips label="Готові проміжки" value={`${hours}${rest}`} options={[['1true', 'Короткий відпочинок, 1 год'], ['8true', 'Довгий відпочинок, 8 год'], [`${MARK_HOURS}false`, `${MARK_HOURS} год справ`], ['24false', 'Доба справ']]} onPick={(k) => { setHours(parseInt(k, 10)); setRest(k.endsWith('true')); }} />
      <div className="row"><Num label="Годин" value={hours} step={0.5} min={0} max={100000} onChange={setHours} /><label className="check"><input type="checkbox" checked={rest} onChange={(e) => setRest(e.target.checked)} /> це відпочинок (відновлює ЗД)</label></div>
      <div className="rpg-castgrid"><div className="field"><label>Місцевість (КМ)</label><Select aria-label="Місцевість" value={String(h.km)} onChange={(e) => set({ km: Number(e.target.value) })}>{PLACES_KM.map(([k, t]) => <option key={k} value={k}>{t} · {num(k)}</option>)}</Select></div>
        <div className="field"><label>Емоційний стан</label><Select aria-label="Емоційний стан" value={h.emotion} onChange={(e) => set({ emotion: e.target.value })}>{Object.entries(EMOTIONS).map(([k, e]) => <option key={k} value={k}>{e.name} · ×{num(e.k)}</option>)}</Select></div></div>
      {seen ? <p>ЗД {h.hp} → <strong>{seen.hp}</strong>, МН {d.mana.now} → <strong>{derive(seen).mana.now}</strong>. ЖЕ не зміниться.</p> : <p className="warn">{d.dying ? 'Персонаж вмирає: спершу стабілізація.' : 'Вкажіть час.'}</p>}
      <p className="muted">Повний запас мани: {full === null ? 'тут не відновиться' : full === 0 ? 'уже повний' : `через ${num(Math.ceil(full * 10) / 10)} год`}. Якщо умови змінилися посеред відпочинку, рахуйте кожен відтинок окремо.</p>
    </Modal>
  );
}
export function AttackDialog({ id, item, onClose }: P & { item: Owned | null }) {
  const h = heroOf(id), d = derive(h), w = item?.weapon, [throwing, setThrowing] = useState(!!w && !w.props.includes('ranged') && w.reach < 2 && w.props.includes('thrown') && w.type.startsWith('throw')), [ability, setAbility] = useState<'str' | 'dex' | ''>(''), a = attackWith(h, d, item, { throwing, ability: ability || undefined });
  const [ac, setAc] = useState(''), [cover, setCover] = useState('none'), [dist, setDist] = useState(1), [close, setClose] = useState(false), [ammo, setAmmo] = useState(''), far = a.far > 0, limit = far ? a.far : a.reach, long = far && dist > a.near, r = useRoll();
  const [res, setRes] = useState<{ c: A.Check; crit: boolean; miss: boolean; dmg: Rolled | null } | null>(null), edge = edgeOf(r.options.edge === 'adv', r.options.edge === 'dis' || long || (far && close)), bothWays = r.options.edge === 'adv' && (long || (far && close)), blocked = cover === 'full' || dist > limit || !!d.out;
  const arrows = h.items.filter((i) => i.kind === 'ammo');
  const go = async () => {
    const dc = ac ? F.withCover(Number(ac), cover) : null, c = A.check([[STATS[a.ability].short, d.mods[a.ability]], ['майстерність', a.rank], ['стан', a.penalty], ['інше', d.attack + r.options.extra]], dc, bothWays ? 'none' : edge, r.options.given), crit = c.roll.kept === 20, miss = c.roll.kept === 1 || (!crit && c.ok === false), dmg = miss ? null : roll(`${a.dice}${a.plus < 0 ? a.plus : `+${a.plus}`}`, crit);
    if (dmg) dmg.total = Math.max(0, dmg.total); if (c.ok !== null) c.ok = !miss;
    const text = `${a.name}${throwing ? ' (кидок)' : ''}: ${A.d20Text(c.roll)} ${signed(c.bonus)} = ${c.total}${dc === null ? '' : ` проти КБ ${dc}`}${crit ? ', природна 20' : c.roll.kept === 1 ? ', природна 1' : ''}${miss ? ' — промах' : dmg ? ` — шкода ${dmg.text} = ${dmg.total}, ${DAMAGE[a.type].toLocaleLowerCase('uk')}` : ''}.`;
    const ok = await run(id, (x) => { let cur: A.Done = { hero: structuredClone(x), log: [{ kind: 'fight', text }] }; if (cur.hero.turn.round) cur.hero.turn.main = true; if (ammo) { const t = A.takeItem(cur.hero, ammo, 1, 'Витрачено'); cur = { hero: t.hero, log: cur.log }; } return cur; }, { sound: 'gameDice', label: a.name }); if (ok) setRes({ c, crit, miss, dmg });
  };
  return (
    <Modal title={`Атака: ${a.name}`} onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Закрити</button><button className="btn primary" disabled={blocked || !r.ready} onClick={() => void go()}>{res ? 'Ще атака' : 'Атакувати'} к20 {signed(a.hit + r.options.extra)}</button></React.Fragment>}>
      <p>Шкода <strong>{a.dice}{a.plus ? signed(a.plus) : ''}</strong> · {DAMAGE[a.type].toLocaleLowerCase('uk')} · {STATS[a.ability].short} {signed(d.mods[a.ability])}, майстерність {signed(a.rank)}{a.penalty ? `, стан ${signed(a.penalty)}` : ''}</p>
      <div className="chips">
        {w?.props.includes('finesse') && (['str', 'dex'] as const).map((k) => <button key={k} className="chip toggle" aria-pressed={a.ability === k} onClick={() => setAbility(k)}>{STATS[k].short}</button>)}
        {w?.props.includes('thrown') && <button className="chip toggle" aria-pressed={throwing} onClick={() => setThrowing(!throwing)}>Кинути</button>}
        {far && <button className="chip toggle" aria-pressed={close} title="Боєздатний ворог у межах 1 кл." onClick={() => setClose(!close)}>Ворог поруч: перешкода</button>}
      </div>
      <div className="rpg-castgrid"><Num label="Відстань, кл." value={dist} min={0} max={1000} onChange={setDist} /><div className="field rpg-numfield"><label>КБ цілі</label><input className="rpg-num" aria-label="КБ цілі" inputMode="numeric" value={ac} placeholder="майстер" onChange={(e) => setAc(e.target.value.replace(/\D/g, ''))} /></div>
        <div className="field"><label>Укриття цілі</label><Select aria-label="Укриття цілі" value={cover} onChange={(e) => setCover(e.target.value)}>{Object.entries(COVERS).map(([k, c]) => <option key={k} value={k}>{c.name}{c.bonus ? ` +${c.bonus}` : ''}</option>)}</Select></div>
        {w?.props.includes('ranged') && arrows.length > 0 && <div className="field"><label>Боєприпас</label><Select aria-label="Боєприпас" value={ammo} onChange={(e) => setAmmo(e.target.value)}><option value="">не рахувати</option>{arrows.map((i) => <option key={i.id} value={i.id}>{i.name} ×{i.qty}</option>)}</Select></div>}</div>
      <p className={blocked ? 'warn' : 'muted'}>{d.out ? `Персонаж ${d.out}.` : cover === 'full' ? 'Повне укриття блокує пряму атаку.' : dist > limit ? <React.Fragment>Задалеко: межа <Cells n={limit} />.</React.Fragment> : far ? <React.Fragment>Нормальна дальність <Cells n={a.near} />, максимальна <Cells n={a.far} />{long ? ': перешкода' : ''}.</React.Fragment> : <React.Fragment>Досяжність <Cells n={a.reach} />.</React.Fragment>}</p>
      {r.view}
      {res && <div className="rpg-outcome" data-ok={res.c.ok === null && !res.miss && !res.crit ? undefined : !res.miss} key={res.c.total + String(res.dmg?.total) + res.c.roll.dice.join()}><p><DiceRow r={res.c.roll} /> {signed(res.c.bonus)} = <strong className="rpg-big">{res.c.total}</strong> {res.miss ? 'промах' : res.crit ? 'природна 20: влучання' : res.c.ok === null ? 'влучання вирішує майстер' : 'влучання'}</p>{res.dmg && <p>Шкода: <span className="rpg-dice">{res.dmg.dice.map((v, i) => <Die key={i} value={v} sides={6} />)}</span> = <strong className="rpg-big">{res.dmg.total}</strong> {DAMAGE[a.type].toLocaleLowerCase('uk')}</p>}</div>}
    </Modal>
  );
}
export function GiveDialog({ id, item, onClose }: P & { item: Owned }) {
  const others = all('heroes').filter((x) => x.id !== id && !x.data.archived), [who, setWho] = useState(others[0]?.id || ''), [qty, setQty] = useState(1);
  const go = async () => { try { const r = A.give(heroOf(id), heroOf(who), item.id, qty); if (await act([{ id, done: r.from }, { id: who, done: r.to }], { sound: 'move', label: 'Передавання' })) { toast(`${item.name} тепер у персонажа ${heroOf(who).name}`); onClose(); } } catch (e: any) { oops(e.message); } };
  return <Modal title={`Передати: ${item.name}`} onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" disabled={!who} onClick={() => void go()}>Передати</button></React.Fragment>}>{others.length ? <div className="row"><div className="field"><label>Кому</label><Select aria-label="Кому" value={who} onChange={(e) => setWho(e.target.value)}>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div>{item.qty > 1 && <Num label={`Скільки з ${item.qty}`} value={qty} min={1} max={item.qty} onChange={setQty} />}</div> : <p>Немає іншого персонажа, якому можна передати.</p>}</Modal>;
}
