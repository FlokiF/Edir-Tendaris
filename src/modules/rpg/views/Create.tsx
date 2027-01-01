// Покрокове створення персонажа (розділ 9). Чернетка живе, доки її не завершено або не відкинуто; перехід на іншу сторінку її не губить.
import React, { useState } from 'react';
import { confirmBox, Field } from '../../../ui';
import Select from '../../../views/Select';
import Icon from '../../../views/Icon';
import { ABILITIES, ELEMENTS, BUY_COST, BUY_POINTS, CASTES, CHANNELS, CLASSES, JOBS, KITS, KIT_COMMON, ORIGINS, RACES, SKILLS, STATS, TOOLS, WEAPONS, ARMORS, POTIONS, type Ability } from '../rules/tables';
import { EXAMPLES, build, describeJob, draftProblems, newDraft, raceOf, spell, spentPoints, type Draft } from '../rules/create';
import { resistDc } from '../rules/formulas';
import { analyse } from '../rules/spell';
import { derive } from '../rules/hero';
import { all, create, find, save as save_ } from '../data';
import { linkOf, RaceShape, type Hero, type Spell } from '../model';
import { Cells, Chips, Element, Links, Modal, Num, sign, Tile, to } from './bits';
import SpellForm from './SpellForm';
import SpellCard from './SpellCard';

const STEPS = ['Особа', 'Походження й професія', 'Характеристики', 'Навички та майстерність', 'Початкові техніки', 'Набір і підсумок'];
let kept: { draft: Draft; step: number } | null = null;
export const hasDraft = () => !!kept;

/** Раса всесвіту: посилання на народ із бібліотеки та ігрові параметри, яких у бібліотеці немає. */
export function RaceEditor({ id, onClose, onDone }: { id?: string; onClose: () => void; onDone: (id: string) => void }) {
  const old = id ? find('races', id) : null, [r, set] = useState(old?.data || RaceShape.def());
  const save = async () => { const data = { ...r, name: r.name || r.people?.name || '' }; if (old) { await save_('races', old.id, data); onDone(old.id); } else { const made = await create('races', data); if (made) onDone(made); } };
  return (
    <Modal title={old ? `Раса гри: ${old.name}` : 'Раса вашого світу'} onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" disabled={!(r.name.trim() || r.people)} onClick={() => void save()}>Зберегти</button></React.Fragment>}>
      <p className="hint">Народ лишається записом бібліотеки. Тут зберігаються лише ігрові параметри: елемент і швидкість.</p>
      <Links label="Народ із бібліотеки" kind="people" single links={r.people ? [r.people] : []} onChange={(l) => set({ ...r, people: l[0] || null, name: r.name || l[0]?.name || '' })} />
      <div className="form">
        <Field label="Назва в грі" value={r.name} onChange={(name: string) => set({ ...r, name })} />
        <div className="field"><label>Елемент</label><Select aria-label="Елемент раси" value={r.element} onChange={(e) => set({ ...r, element: e.target.value })}>{Object.entries(ELEMENTS_MAIN).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select></div>
        <Num label="Швидкість, кл." value={r.walk} max={100} onChange={(walk) => set({ ...r, walk })} /><Num label="Політ, кл. (0 — не літає)" value={r.fly} max={100} onChange={(fly) => set({ ...r, fly })} />
        <div className="field"><label>Походження, як у раси</label><Select aria-label="Походження, як у раси" value={r.like} onChange={(e) => set({ ...r, like: e.target.value })}><option value="">лише власні</option>{Object.entries(RACES).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</Select></div>
        <Field label="Фізіологія та особливості" long rows={2} value={r.about} onChange={(about: string) => set({ ...r, about })} />
      </div>
    </Modal>
  );
}
const ELEMENTS_MAIN = Object.fromEntries(Object.entries(ELEMENTS).filter(([, e]) => e.main).map(([k, e]) => [k, e.name]));

export default function Create() {
  const [x, setX] = useState<Draft>(() => kept?.draft || newDraft()), [step, setStep] = useState(kept?.step || 0), [race, setRace] = useState(false), [making, setMaking] = useState<Spell | null>(null), [busy, setBusy] = useState(false);
  const put = (draft: Draft, s = step) => { kept = { draft, step: s }; setX(draft); setStep(s); };
  const h = x.hero, hero = (c: Partial<Hero>) => put({ ...x, hero: { ...h, ...c } }), own = h.raceId ? find('races', h.raceId)?.data || null : null, problems = draftProblems(x), r = raceOf(h, own), ready = problems.every((p) => !p.length);
  const pick = (key: 'skills' | 'weapons' | 'tools', max: number) => (k: string) => put({ ...x, [key]: x[key].includes(k) ? x[key].filter((y) => y !== k) : x[key].length < max ? [...x[key], k] : x[key] });
  const like = h.race === 'own' ? own?.like || '' : h.race, origins = Object.entries(ORIGINS).filter(([, o]) => o.race === like), s = h.start, spent = spentPoints(s.buy);
  const preview = build(x, own), d = derive(preview), known = all('spells').filter((q) => !q.data.draft && analyse(q.data).errors.length === 0);
  const finish = async () => { setBusy(true); const id = await create('heroes', build(x, own)); setBusy(false); if (id) { kept = null; to('heroes', id); } };
  const cancel = async () => { if (await confirmBox({ title: 'Відкинути чернетку персонажа?', text: 'Усе, що введено на цих кроках, зникне.', ok: 'Відкинути' })) { kept = null; to('heroes'); } };
  const setRaceKey = (k: string) => hero({ race: k, raceId: '', origin: '' });
  return (
    <div className="page rpg" data-rpg="create">
      <div className="row"><h1>Новий персонаж</h1><span className="spacer" /><button className="btn ghost" onClick={() => void cancel()}>Відкинути чернетку</button></div>
      <nav className="rpg-steps" aria-label="Кроки створення">{STEPS.map((t, i) => <button key={t} aria-current={i === step ? 'step' : undefined} className={problems[i].length ? '' : 'rpg-done'} onClick={() => put(x, i)}><b>{problems[i].length ? i + 1 : <Icon name="check" size={14} />}</b><span>{t}</span></button>)}</nav>
      {step === 0 && <React.Fragment>
        <section className="card"><div className="form">
          <Field label="Ім’я" value={h.name} autoFocus onChange={(name: string) => hero({ name })} /><Field label="Гравець" value={h.player} onChange={(player: string) => hero({ player })} />
          <Field label="Вік" value={h.age} onChange={(age: string) => hero({ age })} /><Field label="Стать" value={h.sex} onChange={(sex: string) => hero({ sex })} /><Field label="Зріст" value={h.height} onChange={(height: string) => hero({ height })} /><Field label="Вага" value={h.weight} onChange={(weight: string) => hero({ weight })} />
          <Field label="Зовнішність" long rows={2} value={h.looks} onChange={(looks: string) => hero({ looks })} />
          <div className="wide"><Links label="Персонаж із бібліотеки" kind="character" single links={h.links} onChange={(links) => hero({ links, name: h.name || linkOf({ links }, 'character')[0]?.name || '' })} hint="Необов’язково. Біографія лишається в бібліотеці, ігровий лист — тут: одне не переписує інше." /></div>
        </div></section>
        <section className="card"><div className="row"><h4>Раса</h4><span className="spacer" /><button className="btn small" onClick={() => setRace(true)}><Icon name="add" size={14} /> Раса вашого світу…</button></div>
          <div className="rpg-picks">{Object.entries(RACES).map(([k, q]) => <button key={k} className="rpg-pick" aria-pressed={h.race === k} onClick={() => setRaceKey(k)}><strong>{q.name}</strong><Element k={q.element} /><small>{q.about}</small></button>)}
            {all('races').map((q) => <button key={q.id} className="rpg-pick" aria-pressed={h.raceId === q.id} onClick={() => hero({ race: 'own', raceId: q.id, origin: '', links: q.data.people && !h.links.some((l) => l.id === q.data.people!.id) ? [...h.links, q.data.people] : h.links })}><strong>{q.name}</strong><Element k={q.data.element} /><small>{q.data.people ? 'раса всесвіту' : 'власна раса'}{q.data.fly ? `, політ ${q.data.fly} кл.` : ''}</small></button>)}</div>
          {h.race === 'demon' && <div className="row"><span className="muted">Каста</span><Chips label="Каста" value={h.caste || 'common'} options={Object.entries(CASTES).map(([k, c]) => [k, `${c.name}${c.master ? ' (згода майстра)' : ''}`, c.about])} onPick={(caste) => hero({ caste })} /></div>}
          <p className="hint">Раса визначає елемент і фізіологію. Расових бонусів до характеристик немає.</p></section>
        <section className="card"><h4>Природжений клас</h4><div className="rpg-picks rpg-classes">{Object.entries(CLASSES).map(([k, c]) => <button key={k} className="rpg-pick" aria-pressed={h.klass === k} onClick={() => hero({ klass: k })}><strong>{c.name}</strong><small>{c.channels.map((y) => CHANNELS[y].name).join(', ')}</small>{c.perks.map((p) => <small key={p.name}><b>{p.name}.</b> {p.text}</small>)}</button>)}</div></section>
      </React.Fragment>}
      {step === 1 && <React.Fragment>
        <section className="card"><h4>Походження</h4><div className="rpg-picks">{origins.map(([k, o]) => <button key={k} className="rpg-pick" aria-pressed={h.origin === k} onClick={() => hero({ origin: k })}><strong>{o.name}</strong><small>Перевага: {SKILLS[o.skill].name.toLocaleLowerCase('uk')} — {o.when}</small></button>)}
          <button className="rpg-pick" aria-pressed={!h.origin} onClick={() => hero({ origin: '' })}><strong>Власне походження</strong><small>За згодою майстра</small></button></div>
          {!h.origin && <div className="form"><Field label="Назва походження" value={h.originOwn.name} onChange={(name: string) => hero({ originOwn: { ...h.originOwn, name } })} /><div className="field"><label>Навичка з перевагою</label><Select aria-label="Навичка з перевагою" value={h.originOwn.skill} onChange={(e) => hero({ originOwn: { ...h.originOwn, skill: e.target.value } })}><option value="">оберіть</option>{Object.entries(SKILLS).map(([k, q]) => <option key={k} value={k}>{q.name}</option>)}</Select></div><Field label="Коли діє" value={h.originOwn.when} onChange={(when: string) => hero({ originOwn: { ...h.originOwn, when } })} /></div>}
          <Links label="Звідки родом" kind={['place', 'state']} links={h.links} onChange={(links) => hero({ links })} /></section>
        <section className="card"><h4>Професія</h4><div className="rpg-picks">{Object.keys(JOBS).map((k) => <button key={k} className="rpg-pick" aria-pressed={h.job === k} onClick={() => hero({ job: k })}><strong>{JOBS[k].name}</strong><small>{describeJob(k)}</small></button>)}</div></section>
        <section className="card"><div className="form"><Field label="Характер" long rows={3} value={h.nature} onChange={(nature: string) => hero({ nature })} /><Field label="Мотиви" long rows={3} value={h.motives} onChange={(motives: string) => hero({ motives })} /></div></section>
      </React.Fragment>}
      {step === 2 && <section className="card">
        <div className="row"><h4>27 очок</h4><span className={`badge${spent === BUY_POINTS ? ' on' : ''}`}>витрачено {spent} із {BUY_POINTS}</span><span className="spacer" /><span className="muted">Воля починається з 10</span></div>
        <div className="rpg-buy">{ABILITIES.map((a) => { const v = s.buy[a], step1 = (n: number) => hero({ start: { ...s, buy: { ...s.buy, [a]: v + n } } }), total = v + (s.two === a ? 2 : 0) + (s.one === a ? 1 : 0), up = (BUY_COST[v + 1] ?? 99) - BUY_COST[v]; return (
          <div key={a} className="rpg-buyrow"><span><strong>{STATS[a].name}</strong><small>{STATS[a].use}</small></span>
            <div className="seg"><button aria-label={`Зменшити: ${STATS[a].name}`} disabled={v <= 8} onClick={() => step1(-1)}>−</button><button className="num" disabled>{v}</button><button aria-label={`Збільшити: ${STATS[a].name}`} disabled={v >= 15 || spent + up > BUY_POINTS} onClick={() => step1(1)}>+</button></div>
            <Chips label={`Бонус: ${STATS[a].name}`} value={s.two === a ? '2' : s.one === a ? '1' : ''} options={[['2', '+2'], ['1', '+1']]} onPick={(k) => hero({ start: k === '2' ? { ...s, two: s.two === a ? '' : a, one: s.one === a ? '' : s.one } : { ...s, one: s.one === a ? '' : a, two: s.two === a ? '' : s.two } })} />
            <span className="rpg-total">{total} <small>{sign(d.mods[a as Ability])}</small></span></div>); })}</div>
        <div className="rpg-tiles"><Tile label="ЗД" value={d.hpMax} /><Tile label="МН" value={d.mana.max} /><Tile label="Безпечна ціна" value={d.safe} /><Tile label="Комірки" value={d.slots} /><Tile label="Концентрації" value={d.conc.max} /><Tile label="МК каналу" value={sign(d.main?.mk ?? d.mods.wis + 2)} /><Tile label="Ініціатива" value={sign(d.init)} /></div>
      </section>}
      {step === 3 && <React.Fragment>
        <section className="card"><div className="row"><h4>Навички</h4><span className={`badge${x.skills.length === 4 ? ' on' : ''}`}>{x.skills.length} із 4, ступінь Учень (+2)</span></div><Chips label="Навички" value={x.skills} options={Object.entries(SKILLS).map(([k, q]) => [k, `${q.name} · ${STATS[q.ability].short}`])} onPick={pick('skills', 4)} /></section>
        <section className="card"><div className="row"><h4>Зброя</h4><span className={`badge${x.weapons.length === 2 ? ' on' : ''}`}>{x.weapons.length} із 2 видів (+2)</span></div><Chips label="Зброя" value={x.weapons} options={Object.entries(WEAPONS).map(([k, w]) => [k, w.name, `${w.dice}`])} onPick={pick('weapons', 2)} /></section>
        <section className="card"><div className="row"><h4>Інструменти</h4><span className={`badge${x.tools.length === 2 ? ' on' : ''}`}>{x.tools.length} із 2 видів (+2)</span></div><Chips label="Інструменти" value={x.tools} options={Object.entries(TOOLS).map(([k, t]) => [k, t.name, t.use])} onPick={pick('tools', 2)} /></section>
      </React.Fragment>}
      {step === 4 && <section className="card">
        <div className="row"><h4>Три техніки</h4><span className={`badge${x.spells.length === 3 ? ' on' : ''}`}>{x.spells.length} із 3</span><span className="spacer" /><Element k={r.element} /><button className="btn small" disabled={x.spells.length >= 3} onClick={() => setMaking(spell({ element: r.element, parts: [] }))}><Icon name="add" size={14} /> У конструкторі…</button></div>
        <p className="hint">Техніки погоджує майстер. Готовий приклад отримує елемент персонажа: форму можна змінити.</p>
        <div className="rpg-spells">{x.spells.map((q, i) => <SpellCard key={q.id} s={q} tools={<React.Fragment><button className="btn small" onClick={() => setMaking(q)}>Змінити…</button><button className="btn small ghost" onClick={() => put({ ...x, spells: x.spells.filter((_, j) => j !== i) })}>Прибрати</button></React.Fragment>} />)}</div>
        {x.spells.length < 3 && <React.Fragment><h4>Приклади та ваша бібліотека</h4><div className="rpg-spells">{[...EXAMPLES, ...known.map((k) => k.data)].filter((q) => !x.spells.some((y) => y.name === q.name)).map((q) => <SpellCard key={q.id + q.name} s={{ ...q, element: EXAMPLES.includes(q) ? r.element : q.element }} tools={<button className="btn small" disabled={!EXAMPLES.includes(q) && q.element !== r.element} title={!EXAMPLES.includes(q) && q.element !== r.element ? 'Інший елемент' : undefined} onClick={() => put({ ...x, spells: [...x.spells, spell({ ...q, element: r.element, id: '' })] })}>Взяти</button>} />)}</div></React.Fragment>}
      </section>}
      {step === 5 && <React.Fragment>
        <section className="card"><h4>Початковий набір</h4><div className="rpg-picks">{Object.entries(KITS).map(([k, q]) => <button key={k} className="rpg-pick" aria-pressed={x.kit === k} onClick={() => put({ ...x, kit: k })}><strong>Набір {q.name}</strong><small>{q.items.map(([kind, what, n]) => `${kind === 'weapon' ? WEAPONS[what].name : kind === 'armor' ? `${ARMORS[what].name} броня` : kind === 'shield' ? 'Щит' : kind === 'potion' ? POTIONS[what].name : what}${n > 1 ? ` ×${n}` : ''}`).join(', ')}</small></button>)}</div><p className="hint">У кожному також: {KIT_COMMON.join(', ').toLocaleLowerCase('uk')}.</p></section>
        <section className="card"><h4>Підсумок</h4><div className="rpg-tiles"><Tile label="ЗД" value={d.hpMax} /><Tile label="МН" value={d.mana.max} /><Tile label="КБ" value={d.ac} /><Tile label="Ініціатива" value={sign(d.init)} /><Tile label="МК" value={d.main ? sign(d.main.mk) : '—'} /><Tile label="СК опору" value={d.main ? resistDc(d.main.mk) : '—'} /><Tile label="Комірки" value={`${d.prepared} / ${d.slots}`} /><Tile label="Швидкість" value={<Cells n={d.walk} />} /></div>
          {problems.map((p, i) => p.length ? <button key={i} className="linklike warn" onClick={() => put(x, i)}>{STEPS[i]}: {p.join(' ')}</button> : null)}</section>
      </React.Fragment>}
      <div className="row"><button className="btn" disabled={!step} onClick={() => put(x, step - 1)}>Назад</button><span className="spacer" />{problems[step].length > 0 && <span className="muted">{problems[step].join(' ')}</span>}
        {step < 5 ? <button className="btn primary" onClick={() => put(x, step + 1)}>Далі</button> : <button className="btn primary" disabled={!ready || busy} onClick={() => void finish()}>Створити персонажа</button>}</div>
      {race && <RaceEditor onClose={() => setRace(false)} onDone={(id) => { setRace(false); hero({ race: 'own', raceId: id, origin: '' }); }} />}
      {making && <Modal wide title="Початкова техніка" onClose={() => setMaking(null)} foot={<React.Fragment><button className="btn ghost" onClick={() => setMaking(null)}>Скасувати</button><button className="btn primary" disabled={!making.name.trim() || analyse(making).errors.length > 0} onClick={() => { put({ ...x, spells: x.spells.some((q) => q.id === making.id) ? x.spells.map((q) => (q.id === making.id ? making : q)) : [...x.spells, making] }); setMaking(null); }}>Готово</button></React.Fragment>}><SpellForm value={making} onChange={setMaking} int={d.safe} elements={[r.element]} /></Modal>}
    </div>
  );
}
