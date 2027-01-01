// Майстерня: крафт та алхімія, ремонт, артефакти.
import React, { useState } from 'react';
import type { Host } from '../../../lib/modules/host';
import { confirmBox, Empty, Field, toast } from '../../../ui';
import Icon from '../../../views/Icon';
import Select from '../../../views/Select';
import { all, canEdit, create, find, remove, save, useRpg } from '../data';
import { exportOne } from '../io';
import { RECIPES, blankItem } from '../rules/create';
import { analyse } from '../rules/spell';
import * as A from '../rules/actions';
import { derive } from '../rules/hero';
import { TOOLS } from '../rules/tables';
import { RecipeShape, newKey, type Recipe } from '../model';
import { Chips, Demo, DiceRow, Modal, Num, num, sign, to, useRoll } from './bits';
import { CheckDialog, run } from './Dialogs';
import { ImportButton, openImported } from './Heroes';
import ItemForm, { itemProblems } from './ItemForm';
import { ItemEditor, ItemPicker } from './Items';
import { itemLine } from './itemText';

function Craft({ r, onClose }: { r: Recipe; onClose: () => void }) {
  const heroes = all('heroes').filter((x) => !x.data.archived), [who, setWho] = useState(heroes[0]?.id || ''), [free, setFree] = useState(false), roll = useRoll(), [res, setRes] = useState<A.Check | null>(null), h = who ? find('heroes', who)?.data : null, need = h ? A.missing(h, r) : [], rank = h?.tools[r.tool]?.rank || 0, d = h && derive(h);
  const go = async () => { const x = await run(who, (q) => A.craft(q, r, { ...roll.options, free }), { sound: 'gameDice', label: r.name }) as (A.Done & { check: A.Check }) | null; if (x) setRes(x.check); };
  return <Modal title={`Виготовити: ${r.name}`} onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Закрити</button><button className="btn primary" disabled={!h || !!d?.out || !roll.ready || (need.length > 0 && !free)} onClick={() => void go()}>Працювати {num(r.hours)} год і кинути к20 {sign(rank + roll.options.extra)}</button></React.Fragment>}>
    {heroes.length ? <div className="field"><label>Хто працює</label><Select aria-label="Хто працює" value={who} onChange={(e) => { setWho(e.target.value); setRes(null); }}>{heroes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div> : <p>Спершу створіть персонажа.</p>}
    <p>{TOOLS[r.tool]?.name} інструменти, майстерність {sign(rank)}, СК {r.dc}. Модифікатори характеристик і професія не додаються.</p>
    <ul className="rpg-plain">{r.parts.map((p) => { const m = need.find((x) => x.name === p.name); return <li key={p.name} className={m ? 'warn' : ''}>{p.name}: {p.qty}{m ? ` (є ${m.have})` : ''}</li>; })}</ul>
    <label className="check"><input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} /> майстер дозволяє без обліку матеріалів</label>{roll.view}
    {res && <p className="rpg-outcome" data-ok={!!res.ok} key={res.roll.dice.join() + res.total}><DiceRow r={res.roll} /> {sign(res.bonus)} = <strong className="rpg-big">{res.total}</strong> — {res.ok ? `готово: ${r.result.name}` : r.spoil && !free ? 'не вдалося, матеріали витрачено' : 'не вдалося'}</p>}</Modal>;
}
function RecipeEditor({ id }: { id: string }) {
  const doc = find('recipes', id), edit = canEdit(), [go, setGo] = useState(false), [pick, setPick] = useState(false);
  if (!doc) return find('items', id) ? <ItemEditor id={id} back="workshop" /> : <div className="page rpg"><Empty title="Такого запису немає"><button className="btn" onClick={() => to('workshop')}>До майстерні</button></Empty></div>;
  const r = doc.data, set = (c: Partial<Recipe>) => void save('recipes', id, { ...r, ...c }), ready = !!r.name.trim() && !itemProblems(r.result).length;
  return <div className="page rpg" data-rpg="recipe"><div className="row"><button className="btn small ghost" onClick={() => to('workshop')}><Icon name="left" size={14} /> Майстерня</button><h1>{r.name || 'Новий рецепт'}</h1><Demo on={r.demo} /><span className="spacer" /><button className="btn small ghost" disabled={!ready} onClick={() => void exportOne('recipe', r)}>У файл…</button>{edit && <span className="row rpg-edit"><button className="btn small ghost danger" onClick={async () => { if (await confirmBox({ title: `Видалити рецепт «${r.name}»?`, text: 'Він піде в кошик.', ok: 'У кошик' })) { await remove(id); to('workshop'); } }}>Видалити</button><button className="btn primary" disabled={!ready} onClick={() => setGo(true)}>Виготовити…</button></span>}</div>
    <fieldset className="rpg-plainset" disabled={!edit}><section className="card"><div className="form"><Field label="Назва" value={r.name} onChange={(name: string) => set({ name })} /><div className="field"><label>Інструменти</label><Select aria-label="Інструменти рецепта" value={r.tool} onChange={(e) => set({ tool: e.target.value })}>{Object.entries(TOOLS).map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</Select></div><Num label="СК (визначає майстер)" value={r.dc} min={1} max={60} onChange={(dc) => set({ dc })} /><Num label="Час, год" value={r.hours} step={0.5} onChange={(hours) => set({ hours })} /><Field label="Знання та умови" long rows={2} value={r.about} onChange={(about: string) => set({ about })} /><Field label="Наслідки провалу" long rows={2} value={r.failure} onChange={(failure: string) => set({ failure })} /></div><label className="check"><input type="checkbox" checked={r.spoil} onChange={(e) => set({ spoil: e.target.checked })} /> провал витрачає матеріали</label></section>
      <section className="card"><div className="row"><h4>Матеріали</h4><span className="spacer" /><button type="button" className="btn small" onClick={() => set({ parts: [...r.parts, { name: '', qty: 1 }] })}><Icon name="add" size={14} /> Матеріал</button></div>{r.parts.map((p, i) => <div className="row" key={i}><input aria-label={`Матеріал ${i + 1}`} placeholder="назва, як у рюкзаку" value={p.name} onChange={(e) => set({ parts: r.parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /><Num bare label={`Кількість матеріалу ${i + 1}`} value={p.qty} min={1} onChange={(qty) => set({ parts: r.parts.map((x, j) => (j === i ? { ...x, qty } : x)) })} /><button type="button" className="icon-btn" aria-label={`Прибрати матеріал ${i + 1}`} onClick={() => set({ parts: r.parts.filter((_, j) => j !== i) })}><Icon name="close" size={15} /></button></div>)}</section>
      <section className="card"><div className="row"><h4>Що вийде</h4><span className="spacer" /><button type="button" className="btn small" onClick={() => setPick(true)}>Узяти з каталогу…</button></div><ItemForm value={r.result} onChange={(result) => set({ result })} /></section></fieldset>
    {go && <Craft r={r} onClose={() => setGo(false)} />}{pick && <ItemPicker title="Результат рецепта" onClose={() => setPick(false)} onPick={(i, qty) => { set({ result: { ...structuredClone(i), id: newKey(), qty } }); setPick(false); }} />}</div>;
}
export default function Workshop({ host, arg }: { host: Host; arg: string; sub: string }) {
  useRpg(host);
  const [tab, setTab] = useState<'craft' | 'artifacts'>('craft'), [go, setGo] = useState<Recipe | null>(null), [fix, setFix] = useState<{ tool: string; who: string } | null>(null), [form, setForm] = useState({ tool: 'smith', who: '' }), edit = canEdit();
  if (arg) return <RecipeEditor key={arg} id={arg} />;
  const heroes = all('heroes').filter((x) => !x.data.archived), arts = all('items').filter((x) => x.data.kind === 'artifact'), who = form.who || heroes[0]?.id || '', fixer = fix && find('heroes', fix.who)?.data;
  return (
    <div className="page rpg" data-rpg="workshop">
      <div className="row"><h1>Майстерня</h1><Chips label="Розділ майстерні" value={tab} options={[['craft', 'Крафт та алхімія'], ['artifacts', 'Артефакти']]} onPick={(k) => setTab(k as 'craft')} /><span className="spacer" />{edit && <span className="row rpg-edit"><ImportButton onDone={openImported} />{tab === 'craft' ? <button className="btn primary" onClick={async () => { const id = await create('recipes', { ...RecipeShape.def(), id: newKey(), result: blankItem('misc') }); if (id) to('workshop', id); }}><Icon name="add" size={15} /> Новий рецепт</button> : <button className="btn primary" onClick={async () => { const id = await create('items', blankItem('artifact')); if (id) to('workshop', id); }}><Icon name="add" size={15} /> Новий артефакт</button>}</span>}</div>
      {tab === 'craft' ? <React.Fragment>
        <p className="hint">к20 + майстерність інструмента проти СК. Для своїх рецептів СК, час, матеріали й наслідки провалу визначає майстер.</p>
        {([['Ваші рецепти', all('recipes').map((x) => [x.id, x.data] as const)], ['Алхімія з правил', RECIPES.map((r) => ['', r] as const)]] as const).map(([title, list]) => <React.Fragment key={title}><h3>{title}</h3><div className="rpg-items">{list.map(([id, r]) => <article className="rpg-item" key={id || r.id} data-recipe={r.name}><div className="row"><strong>{r.name || 'Без назви'}</strong><Demo on={r.demo} /><span className="spacer" /><span className="muted">СК {r.dc} · {num(r.hours)} год</span></div><small className="muted">{TOOLS[r.tool]?.name}: {r.parts.map((p) => `${p.name}${p.qty > 1 ? ` ×${p.qty}` : ''}`).join(', ') || 'матеріали не вказано'} → {r.result.name || '?'}</small><div className="row">{edit && <button className="btn small primary rpg-edit" disabled={!r.result.name} onClick={() => setGo(r)}>Виготовити…</button>}{id && <button className="btn small" onClick={() => to('workshop', id)}>Відкрити</button>}</div></article>)}</div>{!list.length && <p className="hint">Поки немає.</p>}</React.Fragment>)}
        {edit && <section className="card rpg-edit"><h4>Ремонт або робота без рецепта</h4><div className="row"><Select aria-label="Хто ремонтує" value={who} onChange={(e) => setForm({ ...form, who: e.target.value })}>{heroes.length ? heroes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>) : <option value="">немає персонажів</option>}</Select><Select aria-label="Чим" value={form.tool} onChange={(e) => setForm({ ...form, tool: e.target.value })}>{Object.entries(TOOLS).map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}</Select><button className="btn" disabled={!who} onClick={() => setFix({ tool: form.tool, who })}>Перевірка…</button></div></section>}
      </React.Fragment> : <React.Fragment>
        <p className="hint">Артефакт — предмет із закріпленою конструкцією. Вона не зникає, але кожне спрацювання коштує мани. Виготовлення: артефакторські інструменти, СК і час визначає майстер.</p>
        <div className="rpg-items">{arts.map((x) => { const a = x.data.artifact!; return <article className="rpg-item" key={x.id} data-item={x.name}><div className="row"><strong>{x.name || 'Без назви'}</strong><Demo on={x.data.demo} /><span className="spacer" /><span className="rpg-cost">{a.works.reduce((n, w) => n + analyse(w).cost, 0)} МН</span></div><small className="muted">{[a.base, ...a.works.map((w) => `${w.name} ${analyse(w).cost} МН`), a.manaMax > 0 && `накопичувач ${a.manaMax} МН`, `${a.activator} активація`].filter(Boolean).join(' · ')}</small><div className="row"><button className="btn small" onClick={() => to('workshop', x.id)}>Відкрити</button>{edit && <button className="btn small rpg-edit" title="Створити рецепт, за яким артефактор виготовить цей предмет" onClick={async () => { const id = await create('recipes', { ...RecipeShape.def(), id: newKey(), name: x.name, tool: 'artificer', result: { ...structuredClone(x.data), id: newKey(), demo: false } }); if (id) { to('workshop', id); toast('Впишіть СК, час і матеріали, які визначив майстер'); } }}>Рецепт виготовлення…</button>}</div><small>{itemLine(x.data)}</small></article>; })}</div>{!arts.length && <p className="hint">Артефактів ще немає.</p>}
      </React.Fragment>}
      {go && <Craft r={go} onClose={() => setGo(null)} />}{fix && fixer && <CheckDialog id={fix.who} title={`Робота: ${TOOLS[fix.tool].name}`} parts={A.toolParts(fixer, fix.tool)} onClose={() => setFix(null)} />}
    </div>
  );
}
