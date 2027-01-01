// Конструктор предметів: зброя, броня, щити, зілля, магічні предмети, матеріали, артефакти — одна форма.
import React, { useState } from 'react';
import { Field } from '../../../ui';
import Select from '../../../views/Select';
import Icon from '../../../views/Icon';
import { ACTIVATORS, ARMORS, DAMAGE, ELEMENTS, SIZES, WEAPONS, WEAPON_PROPS } from '../rules/tables';
import { validDice } from '../rules/dice';
import { analyse } from '../rules/spell';
import { blankItem, known, spell } from '../rules/create';
import { ITEM_KINDS, TARGETS, type Artifact, type Item, type ItemKind, type Known, type Owned } from '../model';
import { Chips, Links, Modal, Num } from './bits';
import SpellForm from './SpellForm';
import SpellCard from './SpellCard';

export function ArtifactForm({ a, onChange }: { a: Artifact; onChange: (a: Artifact) => void }) {
  const [edit, setEdit] = useState<Known | null>(null), set = (c: Partial<Artifact>) => onChange({ ...a, ...c }), total = a.works.reduce((n, w) => n + analyse(w).cost, 0);
  return (
    <React.Fragment>
      <h4>1. Основа</h4>
      <div className="form"><Field label="Фізична основа" value={a.base} placeholder="меч, кільце, двері, башта…" onChange={(base: string) => set({ base })} /><Field label="Творець" value={a.maker} onChange={(maker: string) => set({ maker })} /><Field label="Матеріали" long rows={2} value={a.materials} onChange={(materials: string) => set({ materials })} /></div>
      <div className="row"><h4>2. Магічні конструкції</h4><span className="badge">повний цикл {total} МН</span><span className="spacer" /><button type="button" className="btn small" onClick={() => setEdit(known(spell({ name: '', parts: [] })))}><Icon name="add" size={14} /> Конструкція…</button></div>
      <div className="rpg-spells">{a.works.map((w) => <SpellCard key={w.id} s={w} tools={<React.Fragment><button type="button" className="btn small" onClick={() => setEdit(w)}>Змінити…</button><button type="button" className="btn small ghost" onClick={() => set({ works: a.works.filter((x) => x.id !== w.id) })}>Прибрати</button></React.Fragment>} />)}</div>
      <h4>3. Джерело мани</h4>
      <div className="form"><Num label="Місткість накопичувача, МН" value={a.manaMax} onChange={(manaMax) => set({ manaMax, mana: Math.min(a.mana, manaMax) })} /><Num label="Зараз у накопичувачі" value={a.mana} max={a.manaMax} onChange={(mana) => set({ mana })} />
        <div className="field"><label>Елемент мани</label><Select aria-label="Елемент мани" value={a.element} onChange={(e) => set({ element: e.target.value })}><option value="">будь-який сумісний</option>{Object.entries(ELEMENTS).map(([k, e]) => <option key={k} value={k}>{e.name}</option>)}</Select></div><Field label="Інше джерело" value={a.source} placeholder="власник, кристал, стороннє джерело" onChange={(source: string) => set({ source })} /></div>
      <h4>4. Активація</h4>
      <div className="form"><div className="field"><label>Активатор</label><Select aria-label="Активатор" value={a.activator} onChange={(e) => set({ activator: e.target.value })}>{ACTIVATORS.map((x) => <option key={x}>{x}</option>)}</Select></div><Num label="МК ефекту (записує майстер)" value={a.mk} min={-10} max={60} onChange={(mk) => set({ mk })} /><Field label="Умова" value={a.trigger} onChange={(trigger: string) => set({ trigger })} /><Field label="Частота" value={a.rate} placeholder="раз на раунд, раз на добу…" onChange={(rate: string) => set({ rate })} /><Field label="Обмеження та нотатки майстра" long rows={2} value={a.limits} onChange={(limits: string) => set({ limits })} /></div>
      <label className="check"><input type="checkbox" checked={a.alone} onChange={(e) => set({ alone: e.target.checked })} /> автономний механізм: сам підтримує тривалий ефект (вирішує майстер)</label>
      {edit && <Modal wide title="Магічна конструкція" onClose={() => setEdit(null)} foot={<React.Fragment><button className="btn ghost" onClick={() => setEdit(null)}>Скасувати</button><button className="btn primary" disabled={!edit.name.trim() || analyse(edit).errors.length > 0} onClick={() => { set({ works: a.works.some((w) => w.id === edit.id) ? a.works.map((w) => (w.id === edit.id ? edit : w)) : [...a.works, edit] }); setEdit(null); }}>Готово</button></React.Fragment>}><SpellForm value={edit} onChange={setEdit} /></Modal>}
    </React.Fragment>
  );
}
export const itemProblems = (i: Item | Owned): string[] => [...(!i.name.trim() ? ['Вкажіть назву.'] : []), ...(i.weapon && !validDice(i.weapon.dice) ? ['Шкода: запис на зразок 1к8 або 2к6+1.'] : []), ...(i.potion?.hp && !validDice(i.potion.hp) ? ['Зілля, ЗД: запис на зразок 1к6+2.'] : []), ...(i.potion?.mn && !validDice(i.potion.mn) ? ['Зілля, МН: запис на зразок 1к6+3.'] : [])];
export default function ItemForm<T extends Item | Owned>({ value: i, onChange, fixedKind }: { value: T; onChange: (i: T) => void; fixedKind?: boolean }) {
  const set = (c: Partial<Item>) => onChange({ ...i, ...c }), w = i.weapon, p = i.potion;
  const kind = (k: ItemKind) => { const b = blankItem(k); set({ kind: k, weapon: k === 'weapon' ? i.weapon || b.weapon : i.weapon && k === 'artifact' ? i.weapon : b.weapon, potion: b.potion && (i.potion || b.potion), artifact: b.artifact && (i.artifact || b.artifact) }); };
  return (
    <div className="rpg-itemform">
      {!fixedKind && <div className="field"><span className="lbl">Вид</span><Chips label="Вид предмета" value={i.kind} options={Object.entries(ITEM_KINDS)} onPick={(k) => kind(k as ItemKind)} /></div>}
      <div className="form"><Field label="Назва" value={i.name} onChange={(name: string) => set({ name })} /><Field label="Рідкість" value={i.rarity} placeholder="за рішенням майстра" onChange={(rarity: string) => set({ rarity })} /><Num label="Кількість" value={i.qty} min={1} onChange={(qty) => set({ qty })} /><Num label="Вага, кг" value={i.weight} step={0.1} onChange={(weight) => set({ weight })} /><Num label="Ціна, тек" value={i.price} step={0.1} onChange={(price) => set({ price })} /></div>
      {w && <section><h4>Зброя</h4><div className="form">
        <div className="field"><label>Вид для майстерності</label><Select aria-label="Вид зброї" value={WEAPONS[w.type] ? w.type : 'own'} onChange={(e) => { const k = e.target.value, q = WEAPONS[k]; set({ weapon: q ? { type: k, dice: q.dice, damage: q.type, size: q.size, reach: q.reach, near: q.near, far: q.far, props: [...q.props] } : { ...w, type: i.name || 'Власна зброя' } }); }}>{Object.entries(WEAPONS).filter(([k]) => k !== 'fist').map(([k, q]) => <option key={k} value={k}>{q.name}</option>)}<option value="own">власний вид</option></Select></div>
        {!WEAPONS[w.type] && <Field label="Назва виду" value={w.type} onChange={(type: string) => set({ weapon: { ...w, type } })} />}
        <Field label="Шкода" value={w.dice} onChange={(dice: string) => set({ weapon: { ...w, dice } })} /><div className="field"><label>Тип шкоди</label><Select aria-label="Тип шкоди зброї" value={w.damage} onChange={(e) => set({ weapon: { ...w, damage: e.target.value } })}>{Object.entries(DAMAGE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></div>
        <div className="field"><label>Розмір</label><Select aria-label="Розмір" value={w.size} onChange={(e) => set({ weapon: { ...w, size: e.target.value as 'small' } })}>{Object.entries(SIZES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></div><Num label="Досяжність, кл." value={w.reach} min={1} max={60} onChange={(reach) => set({ weapon: { ...w, reach } })} />
        {w.props.some((x) => ['ranged', 'thrown'].includes(x)) && <React.Fragment><Num label="Нормальна дальність, кл." value={w.near} max={1000} onChange={(near) => set({ weapon: { ...w, near } })} /><Num label="Максимальна дальність, кл." value={w.far} max={1000} onChange={(far) => set({ weapon: { ...w, far } })} /></React.Fragment>}</div>
        <Chips label="Властивості зброї" value={w.props} options={Object.entries(WEAPON_PROPS).map(([k, q]) => [k, q.name, q.text])} onPick={(k) => set({ weapon: { ...w, props: w.props.includes(k) ? w.props.filter((x) => x !== k) : [...w.props, k] } })} /></section>}
      {i.kind === 'armor' && <section><h4>Броня</h4><Chips label="Тип броні" value={i.armor} options={Object.entries(ARMORS).filter(([k]) => k !== 'none').map(([k, a]) => [k, `${a.name} · ${a.base}${a.dex === 0 ? '' : ` + СПР${a.dex ? ` до +${a.dex}` : ''}`}`, a.about])} onPick={(armor) => set({ armor })} /><label className="check"><input type="checkbox" checked={i.acBase !== null} onChange={(e) => set({ acBase: e.target.checked ? ARMORS[i.armor].base : null })} /> власне базове КБ</label>{i.acBase !== null && <Num label="Базове КБ" value={i.acBase} max={60} onChange={(acBase) => set({ acBase })} />}</section>}
      {i.kind === 'shield' && <section><h4>Щит</h4><p className="hint">За правилами +2 до КБ напоготові.</p><label className="check"><input type="checkbox" checked={i.shieldBonus !== null} onChange={(e) => set({ shieldBonus: e.target.checked ? 2 : null })} /> власний бонус</label>{i.shieldBonus !== null && <Num label="Бонус до КБ" value={i.shieldBonus} max={20} onChange={(shieldBonus) => set({ shieldBonus })} />}</section>}
      {p && <section><h4>Дія зілля</h4><div className="form"><Field label="Відновлює ЗД" value={p.hp} placeholder="2к6+4" onChange={(hp: string) => set({ potion: { ...p, hp } })} /><Field label="Відновлює МН" value={p.mn} placeholder="1к6+3" onChange={(mn: string) => set({ potion: { ...p, mn } })} /><Field label="Припиняє дію" value={p.cures} placeholder="звичайна отрута" onChange={(cures: string) => set({ potion: { ...p, cures } })} /></div><label className="check"><input type="checkbox" checked={p.stabilises} onChange={(e) => set({ potion: { ...p, stabilises: e.target.checked } })} /> стабілізує при 0 ЗД</label></section>}
      {i.artifact && <section><ArtifactForm a={i.artifact} onChange={(artifact) => set({ artifact })} /></section>}
      <section><div className="row"><h4>Числові бонуси, поки споряджено</h4><span className="spacer" /><button type="button" className="btn small" onClick={() => set({ bonuses: [...i.bonuses, { target: 'ac', value: 1 }] })}><Icon name="add" size={14} /> Бонус</button></div>
        {i.bonuses.map((b, n) => <div className="row" key={n}><Select aria-label={`На що впливає, ${n + 1}`} value={b.target} onChange={(e) => set({ bonuses: i.bonuses.map((x, j) => (j === n ? { ...x, target: e.target.value } : x)) })}>{Object.entries(TARGETS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select><Num bare label={`Бонус ${n + 1}`} value={b.value} min={-100} max={100} onChange={(value) => set({ bonuses: i.bonuses.map((x, j) => (j === n ? { ...x, value } : x)) })} /><button type="button" className="icon-btn" aria-label={`Прибрати бонус ${n + 1}`} onClick={() => set({ bonuses: i.bonuses.filter((_, j) => j !== n) })}><Icon name="close" size={15} /></button></div>)}
        <p className="hint">У правилах таких бонусів немає: їх дає лише майстер.</p></section>
      <section><div className="row"><h4>Власні властивості</h4><span className="spacer" /><button type="button" className="btn small" onClick={() => set({ props: [...i.props, { name: '', value: '' }] })}><Icon name="add" size={14} /> Властивість</button></div>
        {i.props.map((q, n) => <div className="row" key={n}><input aria-label={`Назва властивості ${n + 1}`} placeholder="назва" value={q.name} onChange={(e) => set({ props: i.props.map((x, j) => (j === n ? { ...x, name: e.target.value } : x)) })} /><input aria-label={`Значення властивості ${n + 1}`} placeholder="значення" value={q.value} onChange={(e) => set({ props: i.props.map((x, j) => (j === n ? { ...x, value: e.target.value } : x)) })} /><button type="button" className="icon-btn" aria-label={`Прибрати властивість ${n + 1}`} onClick={() => set({ props: i.props.filter((_, j) => j !== n) })}><Icon name="close" size={15} /></button></div>)}</section>
      <div className="form"><Field label="Опис" long rows={3} value={i.about} onChange={(about: string) => set({ about })} /></div>
      <Links label="Артефакт або запис із бібліотеки" kind={['artifact', 'creature']} single links={i.link ? [i.link] : []} onChange={(l) => set({ link: l[0] || null })} />
      {itemProblems(i).map((x) => <p className="warn" key={x}>{x}</p>)}
    </div>
  );
}
