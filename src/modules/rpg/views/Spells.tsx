// Бібліотека заклять і конструктор. Чернетки зберігаються з помилками; готовими стають лише без них.
import React, { useEffect, useState } from 'react';
import type { Host } from '../../../lib/modules/host';
import { confirmBox, Empty, toast } from '../../../ui';
import Icon from '../../../views/Icon';
import Select from '../../../views/Select';
import { all, canEdit, create, find, remove, save, useRpg } from '../data';
import { exportOne } from '../io';
import { EXAMPLES, spell } from '../rules/create';
import { analyse } from '../rules/spell';
import { ELEMENTS, FUNCTIONS } from '../rules/tables';
import { newKey, type Spell } from '../model';
import { to } from './bits';
import { ImportButton, openImported } from './Heroes';
import SpellCard from './SpellCard';
import SpellForm from './SpellForm';

function Editor({ id }: { id: string }) {
  const doc = find('spells', id), edit = canEdit();
  if (!doc) return <div className="page rpg"><Empty title="Такого закляття немає"><button className="btn" onClick={() => to('spells')}>До всіх заклять</button></Empty></div>;
  const s = doc.data, a = analyse(s), put = (x: Spell) => void save('spells', id, analyse(x).errors.length ? { ...x, draft: true } : x);
  return (
    <div className="page rpg" data-rpg="spell">
      <div className="row"><button className="btn small ghost" onClick={() => to('spells')}><Icon name="left" size={14} /> Усі закляття</button><h1>{s.name || 'Нове закляття'}</h1><span className={`badge${s.draft ? '' : ' on'}`}>{s.draft ? 'чернетка' : 'готове'}</span><span className="spacer" />
        <button className="btn small ghost" onClick={() => void exportOne('spell', s)}>У файл…</button>{edit && <span className="row rpg-edit"><button className="btn small ghost" onClick={async () => { const n = await create('spells', { ...s, id: newKey(), name: `${s.name} (копія)`, demo: false }); if (n) to('spells', n); }}>Копіювати</button><button className="btn small ghost danger" onClick={async () => { if (await confirmBox({ title: `Видалити «${s.name}»?`, text: 'Картка піде в кошик. У персонажів, які його вивчили, закляття лишиться.', ok: 'У кошик' })) { await remove(id); to('spells'); } }}>Видалити</button>
          <button className="btn primary" disabled={s.draft && (a.errors.length > 0 || !s.name.trim())} onClick={() => put({ ...s, draft: !s.draft })}>{s.draft ? 'Позначити готовим' : 'Повернути в чернетки'}</button></span>}</div>
      <fieldset className="rpg-plainset" disabled={!edit}><SpellForm value={s} onChange={put} /></fieldset>
      <p className="hint">Зберігається саме. Вивчити готове закляття персонаж може у своєму листі: «Магія → Почати вивчати».</p>
    </div>
  );
}
export default function Spells({ host, arg }: { host: Host; arg: string; sub: string }) {
  useRpg(host);
  const [q, setQ] = useState(''), [el, setEl] = useState(''), [fn, setFn] = useState(''), [mode, setMode] = useState<'all' | 'ready' | 'draft'>('all'), edit = canEdit();
  useEffect(() => setQ(''), [arg]);
  if (arg) return <Editor key={arg} id={arg} />;
  const list = all('spells'), shown = list.filter((x) => (!q.trim() || x.name.toLocaleLowerCase('uk').includes(q.trim().toLocaleLowerCase('uk'))) && (!el || x.data.element === el) && (!fn || x.data.parts.some((p) => p.fn === fn)) && (mode === 'all' || x.data.draft === (mode === 'draft')));
  const make = async (s: Spell) => { const id = await create('spells', s); if (id) to('spells', id); };
  return (
    <div className="page rpg" data-rpg="spells">
      <div className="row"><h1>Закляття</h1><span className="spacer" />{edit && <span className="row rpg-edit"><ImportButton onDone={openImported} /><button className="btn primary" onClick={() => void make(spell({ name: '', parts: [], draft: true }))}><Icon name="add" size={15} /> Конструктор заклять</button></span>}</div>
      <div className="row"><input type="search" aria-label="Пошук закляття" placeholder="Пошук" value={q} onChange={(e) => setQ(e.target.value)} /><Select aria-label="Елемент" value={el} onChange={(e) => setEl(e.target.value)}><option value="">усі елементи</option>{Object.entries(ELEMENTS).map(([k, e]) => <option key={k} value={k}>{e.name}</option>)}</Select><Select aria-label="Функція" value={fn} onChange={(e) => setFn(e.target.value)}><option value="">усі функції</option>{Object.entries(FUNCTIONS).map(([k, f]) => <option key={k} value={k}>{f.name}</option>)}</Select><div className="seg" role="group" aria-label="Стан"><button aria-pressed={mode === 'all'} onClick={() => setMode('all')}>Усі</button><button aria-pressed={mode === 'ready'} onClick={() => setMode('ready')}>Готові</button><button aria-pressed={mode === 'draft'} onClick={() => setMode('draft')}>Чернетки</button></div></div>
      <div className="rpg-spells">{shown.map((x) => <SpellCard key={x.id} s={x.data} badges={x.data.draft && <span className="badge">чернетка</span>} tools={<button className="btn small" onClick={() => to('spells', x.id)}>{edit ? 'Відкрити' : 'Переглянути'}</button>} />)}</div>
      {!shown.length && <p className="hint">{list.length ? 'Нічого не знайдено.' : 'Ваша бібліотека заклять порожня. Почніть із конструктора або візьміть приклад із правил.'}</p>}
      <h3>Приклади з правил</h3><p className="hint">Це зразки для ігрового тесту. «Узяти копію» створить ваше закляття, сам зразок не зміниться.</p>
      <div className="rpg-spells">{EXAMPLES.map((s) => <SpellCard key={s.id} s={s} tools={edit && <button className="btn small rpg-edit" onClick={async () => { if (await create('spells', { ...s, id: newKey() })) toast(`«${s.name}» у вашій бібліотеці`); }}>Узяти копію</button>} />)}</div>
    </div>
  );
}
