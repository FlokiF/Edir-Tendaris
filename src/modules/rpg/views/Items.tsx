// Каталог предметів: правила (незмінні) та власні шаблони. У рюкзак завжди йде копія.
import React, { useState } from 'react';
import type { Host } from '../../../lib/modules/host';
import { confirmBox, Empty } from '../../../ui';
import Icon from '../../../views/Icon';
import Select from '../../../views/Select';
import { all, canEdit, create, find, remove, save, useRpg } from '../data';
import { exportOne } from '../io';
import { CATALOG, blankItem } from '../rules/create';
import { ITEM_KINDS, newKey, type Item, type ItemKind } from '../model';
import { Demo, Modal, Num, to } from './bits';
import { ImportButton, openImported } from './Heroes';
import ItemForm, { itemProblems } from './ItemForm';
import { itemLine } from './itemText';

const match = (i: Item, q: string, kind: string) => (!q.trim() || i.name.toLocaleLowerCase('uk').includes(q.trim().toLocaleLowerCase('uk'))) && (!kind || i.kind === kind);
function Filter({ q, setQ, kind, setKind }: { q: string; setQ: (s: string) => void; kind: string; setKind: (s: string) => void }) { return <div className="row"><input type="search" aria-label="Пошук предмета" placeholder="Пошук" value={q} onChange={(e) => setQ(e.target.value)} /><Select aria-label="Вид предметів" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">усі види</option>{Object.entries(ITEM_KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></div>; }
/** Вибір предмета з каталогу або швидке створення — для рюкзака й рецептів. */
export function ItemPicker({ title, onPick, onClose }: { title: string; onPick: (i: Item, qty: number) => Promise<void> | void; onClose: () => void }) {
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), [qty, setQty] = useState(1), [own, setOwn] = useState<Item | null>(null), list = [...all('items').map((x) => x.data), ...CATALOG].filter((i) => match(i, q, kind));
  if (own) return <Modal wide title="Новий предмет" onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={() => setOwn(null)}>Назад</button><button className="btn" disabled={itemProblems(own).length > 0} onClick={async () => { await create('items', { ...own, qty: 1 }, true); await onPick(own, own.qty); onClose(); }}>Додати й зберегти в каталозі</button><button className="btn primary" disabled={itemProblems(own).length > 0} onClick={async () => { await onPick(own, own.qty); onClose(); }}>Додати</button></React.Fragment>}><ItemForm value={own} onChange={setOwn} /></Modal>;
  return <Modal title={title} onClose={onClose} foot={<React.Fragment><button className="btn" onClick={() => setOwn({ ...blankItem('misc'), name: q })}>Створити новий…</button><span className="spacer" /><button className="btn ghost" onClick={onClose}>Готово</button></React.Fragment>}><Filter {...{ q, setQ, kind, setKind }} /><Num label="Кількість" value={qty} min={1} onChange={setQty} /><div className="list rpg-picklist">{list.slice(0, 120).map((i) => <button key={i.id} onClick={() => void onPick(i, qty)}><Icon name="add" size={15} /><span>{i.name}</span><span className="muted">{itemLine(i)}</span></button>)}</div>{!list.length && <p className="hint">Нічого не знайдено.</p>}</Modal>;
}
function Editor({ id, back }: { id: string; back: string }) {
  const doc = find('items', id), edit = canEdit();
  if (!doc) return <div className="page rpg"><Empty title="Такого предмета немає"><button className="btn" onClick={() => to(back)}>Назад</button></Empty></div>;
  const i = doc.data;
  return <div className="page rpg" data-rpg="item"><div className="row"><button className="btn small ghost" onClick={() => to(back)}><Icon name="left" size={14} /> Назад</button><h1>{i.name || 'Новий предмет'}</h1><span className="badge">{ITEM_KINDS[i.kind]}</span><Demo on={i.demo} /><span className="spacer" /><button className="btn small ghost" disabled={itemProblems(i).length > 0} onClick={() => void exportOne('item', i)}>У файл…</button>{edit && <span className="row rpg-edit"><button className="btn small ghost" onClick={async () => { const n = await create('items', { ...i, id: newKey(), name: `${i.name} (копія)`, demo: false }); if (n) to(back, n); }}>Копіювати</button><button className="btn small ghost danger" onClick={async () => { if (await confirmBox({ title: `Видалити «${i.name}»?`, text: 'Шаблон піде в кошик. Предмети в рюкзаках персонажів лишаться.', ok: 'У кошик' })) { await remove(id); to(back); } }}>Видалити</button></span>}</div>
    <p className="hint">Це шаблон каталогу. Копії, які вже лежать у рюкзаках, від змін тут не міняються.</p><fieldset className="rpg-plainset card" disabled={!edit}><ItemForm value={i} onChange={(x) => void save('items', id, x)} /></fieldset></div>;
}
export { Editor as ItemEditor };
export default function Items({ host, arg }: { host: Host; arg: string; sub: string }) {
  useRpg(host);
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), edit = canEdit();
  if (arg) return <Editor key={arg} id={arg} back="items" />;
  const mine = all('items').filter((x) => match(x.data, q, kind)), make = async (k: ItemKind) => { const id = await create('items', blankItem(k)); if (id) to('items', id); };
  return (
    <div className="page rpg" data-rpg="items">
      <div className="row"><h1>Предмети</h1><span className="spacer" />{edit && <span className="row rpg-edit"><ImportButton onDone={openImported} /><Select aria-label="Створити предмет" className="btn primary" value="" onChange={(e) => { if (e.target.value) void make(e.target.value as ItemKind); }}><option value="">Створити предмет…</option>{Object.entries(ITEM_KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></span>}</div>
      <Filter {...{ q, setQ, kind, setKind }} />
      <h3>Ваші шаблони</h3><div className="rpg-items">{mine.map((x) => <article className="rpg-item" key={x.id} data-item={x.name}><div className="row"><strong>{x.name || 'Без назви'}</strong><Demo on={x.data.demo} /></div><small className="muted">{itemLine(x.data)}</small><div className="row"><button className="btn small" onClick={() => to('items', x.id)}>Відкрити</button></div></article>)}</div>{!mine.length && <p className="hint">{all('items').length ? 'Нічого не знайдено.' : 'Своїх предметів ще немає.'}</p>}
      <h3>Каталог правил</h3><div className="rpg-items">{CATALOG.filter((i) => match(i, q, kind)).map((i) => <article className="rpg-item" key={i.id}><strong>{i.name}</strong><small className="muted">{itemLine(i)}</small>{edit && <div className="row rpg-edit"><button className="btn small ghost" onClick={async () => { const id = await create('items', { ...structuredClone(i), id: newKey() }); if (id) to('items', id); }}>Створити свій на основі</button></div>}</article>)}</div>
    </div>
  );
}
