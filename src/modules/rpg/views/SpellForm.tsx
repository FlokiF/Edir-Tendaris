// Універсальний конструктор (розділ 6.9): один для бібліотеки, імпровізації, початкових технік, артефактів.
import React from 'react';
import { Field } from '../../../ui';
import Select from '../../../views/Select';
import Icon, { iconOr } from '../../../views/Icon';
import { AREAS, CHANNELS, CONTROL, DAMAGE, DEFENCES, DURATIONS, ELEMENTS, FUNCTIONS, MAX_POWER, RANGES } from '../rules/tables';
import { createDc, functionCost, loadOf, rangeCost } from '../rules/formulas';
import { analyse, defenceLine, partText, type Gift } from '../rules/spell';
import { part } from '../rules/create';
import type { Part, Spell } from '../model';
import { Chips, Num } from './bits';

type Edit = Omit<Spell, 'draft' | 'demo'>;
const firstChoice = (fn: string, power: number) => (fn === 'control' ? CONTROL[power][0].key : '');
/** Початковий вигляд нової функції: одразу коректний, наскільки це можливо. */
function added(fn: string): Part { return part(fn, 1, { choice: firstChoice(fn, 1), mode: fn === 'seal' ? 'inner' : fn === 'control' ? 'mind' : '' }); }

function PartRow({ p, i, gift, onChange, onRemove }: { p: Part; i: number; gift: Gift; onChange: (p: Part) => void; onRemove: () => void }) {
  const f = FUNCTIONS[p.fn], cost = functionCost(p.fn, p.power, p.times);
  return (
    <div className="rpg-part" data-fn={p.fn}>
      <div className="row"><Icon name={iconOr(f.icon)} size={18} /><strong>{f.name}</strong><span className="muted">{partText(p, gift)}</span><span className="spacer" /><span className="rpg-cost">{cost} МН</span><button type="button" className="icon-btn" aria-label={`Прибрати функцію: ${f.name}`} onClick={onRemove}><Icon name="close" size={15} /></button></div>
      {!f.flat && <div className="row">
        <span className="muted">Сила</span>
        <div className="seg" role="group" aria-label={`Сила: ${f.name}, ${i + 1}`}>{Array.from({ length: MAX_POWER }, (_, n) => n + 1).map((n) => <button type="button" key={n} aria-pressed={p.power === n} onClick={() => onChange({ ...p, power: n, choice: p.fn === 'control' ? firstChoice('control', n) : p.choice })}>П{n}</button>)}</div>
        {p.fn === 'destroy' && <Select aria-label="Тип шкоди" value={p.damage} onChange={(e) => onChange({ ...p, damage: e.target.value })}>{Object.entries(DAMAGE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select>}
        {f.repeat && <Num bare label={`Скільки разів спрацьовує: ${f.name}`} value={p.times} min={1} max={20} onChange={(times) => onChange({ ...p, times })} />}{f.repeat && <span className="muted">раз(ів)</span>}
      </div>}
      {p.fn === 'control' && <div className="row"><Chips label="Ефект контролю" value={p.choice} options={CONTROL[p.power].map((c) => [c.key, c.text])} onPick={(choice) => onChange({ ...p, choice })} /><Select aria-label="Спосіб контролю" value={p.mode || 'mind'} onChange={(e) => onChange({ ...p, mode: e.target.value as Part['mode'] })}><option value="mind">прямий вплив: опір ВОЛ</option><option value="body">утримання силою: опір СИЛ</option></Select></div>}
      {p.fn === 'seal' && <Chips label="Вид печаті" value={p.mode} options={[['outer', 'Зовнішня: вклад у предмет'], ['inner', 'Внутрішня: блокування мани цілі']]} onPick={(mode) => onChange({ ...p, mode: mode as Part['mode'] })} />}
      {p.fn === 'detect' && <input aria-label="Що шукає" placeholder="що саме: істоти, пастки, джерело мани…" value={p.choice} onChange={(e) => onChange({ ...p, choice: e.target.value })} />}
    </div>
  );
}
/** int — ІНТ того, хто чаклуватиме: тоді видно межу й перевантаження. */
export default function SpellForm<T extends Edit>({ value: s, onChange, gift = {}, int, elements, brief }: { value: T; onChange: (s: T) => void; gift?: Gift; int?: number; elements?: string[]; /** Без назви й опису: разова зміна параметрів. */ brief?: boolean }) {
  const a = analyse(s), set = (c: Partial<Edit>) => onChange({ ...s, ...c }), load = int === undefined ? 'safe' : loadOf(a.cost, int), sum = s.parts.reduce((n, p) => n + functionCost(p.fn, p.power, p.times), 0);
  const list = elements?.length ? elements : Object.keys(ELEMENTS);
  return (
    <div className="rpg-spellform">
      <div className="rpg-spellmain">
        {!brief && <div className="form"><Field label="Назва" value={s.name} onChange={(name: string) => set({ name })} /><Field label="Форма" value={s.form} placeholder="спис, куля, стіна… на ціну не впливає" onChange={(form: string) => set({ form })} /></div>}
        <div className="field"><span className="lbl">1. Елемент</span><div className="chips" role="group" aria-label="Елемент">{list.map((k) => <button type="button" key={k} className="chip toggle rpg-elchip" style={{ '--el': ELEMENTS[k].color } as React.CSSProperties} aria-pressed={s.element === k} onClick={() => set({ element: k })}><Icon name={iconOr(ELEMENTS[k].icon)} size={14} /> {ELEMENTS[k].name}</button>)}</div></div>
        <div className="field"><span className="lbl">2. Функції</span>
          {s.parts.map((p, i) => <PartRow key={i} p={p} i={i} gift={gift} onChange={(x) => set({ parts: s.parts.map((y, j) => (j === i ? x : y)) })} onRemove={() => set({ parts: s.parts.filter((_, j) => j !== i) })} />)}
          <div className="chips" role="group" aria-label="Додати функцію">{Object.entries(FUNCTIONS).map(([k, f]) => <button type="button" key={k} className="chip toggle" title={`${f.result}. ${f.flat ? 'Сталі +2 МН' : `${f.unit} МН за П`}`} onClick={() => { const next = [...s.parts, added(k)]; set({ parts: next, ...(s.duration === 'instant' && !f.instant ? { duration: 'r1' } : {}) }); }}><Icon name={iconOr(f.icon)} size={14} /> {f.name}</button>)}</div>
        </div>
        <div className="form">
          <div className="field"><label>3. Дальність</label><Select aria-label="Дальність" value={String(s.range)} onChange={(e) => set({ range: Number(e.target.value) })}>{RANGES.map(([r, t, c]) => <option key={r} value={r}>{t}{c ? ` · +${c} МН` : ''}</option>)}</Select></div>
          <div className="field"><label>Область</label><Select aria-label="Область" value={s.area} onChange={(e) => set({ area: e.target.value })}>{Object.entries(AREAS).map(([k, x]) => <option key={k} value={k}>{x.name}{x.k > 1 ? ` · ×${x.k}` : ''}</option>)}</Select></div>
          <div className="field"><label>Тривалість</label><Select aria-label="Тривалість" value={s.duration} onChange={(e) => set({ duration: e.target.value })}>{Object.entries(DURATIONS).map(([k, x]) => <option key={k} value={k}>{x.name}{x.cost ? ` · +${x.cost} МН` : ''}</option>)}</Select></div>
          <div className="field"><label>Захист цілі</label><Select aria-label="Захист цілі" value={s.defence} onChange={(e) => set({ defence: e.target.value })}><option value="">За правилами: {defenceLine({ ...s, defence: '' })}</option>{Object.entries(DEFENCES).filter(([k]) => k !== 'none').map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></div>
          {!brief && <div className="field"><label>Звичний канал</label><Select aria-label="Звичний канал" value={s.channel} onChange={(e) => set({ channel: e.target.value })}><option value="">будь-який придатний</option>{Object.entries(CHANNELS).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</Select></div>}
          {!brief && <Field label="Умова або підтримання" value={s.trigger} onChange={(trigger: string) => set({ trigger })} />}
          {!brief && <Field label="Опис" long rows={3} value={s.about} onChange={(about: string) => set({ about })} />}
        </div>
      </div>
      <aside className="rpg-price" aria-label="Розрахунок" aria-live="polite">
        <strong className={`rpg-bigcost${load === 'safe' ? '' : ' rpg-warn'}`}>{a.cost} <small>МН</small></strong>
        <dl><dt>Функції</dt><dd>{sum}</dd><dt>Область</dt><dd>×{AREAS[s.area].k}</dd><dt>Дальність</dt><dd>+{rangeCost(s.range)}</dd><dt>Тривалість</dt><dd>+{DURATIONS[s.duration].cost}</dd><dt>СК створення</dt><dd>{createDc(a.cost, load === 'overload')}</dd><dt>Захист цілі</dt><dd>{defenceLine(s)}</dd><dt>Концентрація</dt><dd>{a.conc ? 'потрібна' : 'ні'}</dd></dl>
        {load === 'overload' && <p className="warn">Понад ІНТ {int}: перевантаження, перевірка створення завжди.</p>}
        {load === 'impossible' && <p className="warn">Понад подвійний ІНТ ({int! * 2}): недоступне.</p>}
        {a.errors.map((x) => <p className="warn" key={x}>{x}</p>)}{a.warnings.map((x) => <p className="hint" key={x}>{x}</p>)}
      </aside>
    </div>
  );
}
