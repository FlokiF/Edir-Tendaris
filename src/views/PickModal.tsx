// Вікно вибору: пошук, фільтр за типом, кілька записів одразу, створення нового, перегляд і прибирання зв'язків.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { get, list, nameOf, type Entity } from '../lib/store';
import { PLACE_TYPES, pathOf, byTypeThenName, ownerIds } from '../lib/geo';
import { createNamed } from '../ui';

export interface PickProps {
  kind: 'place' | 'state';
  title: string;
  /** Уже прив'язані записи. */
  selected: string[];
  exclude?: string[];
  single?: boolean;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void | Promise<void>;
  onClose: () => void;
}

const lower = (s: string) => s.toLocaleLowerCase('uk');

export default function PickModal({ kind, title, selected, exclude = [], single, onAdd, onRemove, onClose }: PickProps) {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [name, setName] = useState('');
  const [newType, setNewType] = useState('');
  const [parent, setParent] = useState('');
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dialog-scrim')) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

  const all = list(kind).filter((e) => !exclude.includes(e.id));
  const types = [...new Set([...(kind === 'place' ? PLACE_TYPES : []), ...all.map((e) => e.type as string).filter(Boolean)])];
  const context = (e: Entity) => (kind === 'place'
    ? [e.type, pathOf(e), ownerIds(e.id).map((s) => nameOf(get(s))).join(', ')].filter(Boolean).join(' · ')
    : [e.type, e.status].filter(Boolean).join(' · '));
  const shown = all
    .filter((e) => (!type || e.type === type) && (!q.trim() || lower(`${nameOf(e)} ${e.altNames || ''}`).includes(lower(q.trim()))))
    .sort(kind === 'place' ? byTypeThenName : (a, b) => nameOf(a).localeCompare(nameOf(b), 'uk'));
  const chosen = selected.map(get).filter(Boolean) as Entity[];
  const toggle = (id: string, on: boolean) => {
    if (on) { if (single) selected.forEach((x) => void onRemove(x)); onAdd(id); } else void onRemove(id);
  };
  const make = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = await createNamed(kind, name, kind === 'place' ? { type: newType.trim(), parentId: parent } : {});
    if (!id) return;
    if (!selected.includes(id)) toggle(id, true);
    setName('');
  };

  // У кінець body: вікно не повинно обрізатися панеллю, з якої його відкрили.
  return createPortal(
    <div className="scrim pick-scrim" onClick={onClose}>
      <div className="dialog pick" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row"><h3>{title}</h3><span className="spacer" /><button className="btn small primary" onClick={onClose}>Готово</button></div>
        <div className="chips" aria-label="Прив’язані">
          {chosen.map((e) => (
            <span className="chip" key={e.id}><span className="chip-name">{nameOf(e)}</span><button type="button" className="chip-x" aria-label={`Прибрати: ${nameOf(e)}`} onClick={() => void onRemove(e.id)}>×</button></span>
          ))}
          {!chosen.length && <span className="muted">Ще нічого не прив’язано.</span>}
        </div>
        <div className="row nowrap">
          <input type="search" className="grow-x" autoFocus placeholder="Пошук за назвою" aria-label="Пошук за назвою" value={q} onChange={(e) => setQ(e.target.value)} />
          {types.length > 0 && (
            <select aria-label="Тип" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">усі типи</option>
              {types.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
        </div>
        <div className="pick-list">
          {shown.map((e) => (
            <label key={e.id} className={selected.includes(e.id) ? 'on' : ''}>
              <input type={single ? 'radio' : 'checkbox'} checked={selected.includes(e.id)} onChange={(x) => toggle(e.id, x.target.checked)} />
              <span className="pick-name">{nameOf(e)}</span>
              <span className="muted">{context(e)}</span>
            </label>
          ))}
          {!shown.length && <p className="muted">{all.length ? 'Нічого не знайдено.' : 'Записів ще немає.'}</p>}
        </div>
        <form className="row pick-new" onSubmit={make}>
          <input className="grow-x" aria-label="Назва нового запису" placeholder={kind === 'place' ? 'Нове місце' : 'Нова держава'} value={name} onChange={(e) => setName(e.target.value)} />
          {kind === 'place' && (
            <React.Fragment>
              <input aria-label="Тип нового місця" placeholder="тип" list="place-types" value={newType} onChange={(e) => setNewType(e.target.value)} />
              <datalist id="place-types">{PLACE_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
              <select aria-label="Нове місце входить до" value={parent} onChange={(e) => setParent(e.target.value)}>
                <option value="">ні до чого не входить</option>
                {list('place').sort(byTypeThenName).map((p) => <option key={p.id} value={p.id}>у: {nameOf(p)}</option>)}
              </select>
            </React.Fragment>
          )}
          <button className="btn small" type="submit" disabled={!name.trim()}>Створити й додати</button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
