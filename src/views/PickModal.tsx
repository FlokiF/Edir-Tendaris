// Вікно вибору: пошук, фільтр за типом, кілька записів одразу, створення нового, перегляд і прибирання зв'язків.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { get, list, nameOf, attachmentUrl, loadAttachment, KIND_LABEL, type Entity, type Kind } from '../lib/store';
import { PLACE_TYPES, pathOf, byTypeThenName, ownerIds } from '../lib/geo';
import { createNamed, useWindow } from '../ui';
import Select from './Select';
import TypeField from './TypeField';
import Icon, { type IconName } from './Icon';
import { iconOf } from '../lib/sections';

export interface PickProps {
  /** Один вид або кілька: тоді вид стає фільтром, а для нового запису його вибирають. */
  kind: Kind | Kind[];
  title: string;
  /** Уже прив'язані записи. */
  selected: string[];
  exclude?: string[];
  single?: boolean;
  /** onAdd сам замінює попередній вибір (прибирати його окремо не треба). */
  replaces?: boolean;
  /** Що одразу вписати в пошук (наприклад, стара текстова назва столиці). */
  search?: string;
  /** Які записи взагалі можна вибрати. */
  accept?: (e: Entity) => boolean;
  /** Типовий тип нового місця. */
  newPlaceType?: string;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void | Promise<void>;
  onClose: () => void;
}

const lower = (s: string) => s.toLocaleLowerCase('uk');
const NEW_LABEL: Partial<Record<Kind, string>> = { place: 'Нове місце', state: 'Нова держава', character: 'Новий персонаж', god: 'Нове божество', creature: 'Нова сутність', artifact: 'Новий артефакт', term: 'Новий термін', religion: 'Нова релігія', people: 'Новий народ', event: 'Нова подія', dynasty: 'Нова династія', org: 'Нова організація', conflict: 'Нова війна чи конфлікт', period: 'Новий період' };
const FACES: Kind[] = ['character', 'god', 'creature', 'artifact'];
/** Запису власної категорії потрібна категорія, тож тут його не створюємо. */
const CREATABLE = (k: Kind) => k !== 'record';
/** Скільки рядків показувати за раз: пошук працює по всіх. */
const PAGE = 200;

function Face({ e }: { e: Entity }) {
  const url = e.portraitId ? attachmentUrl(e.portraitId) : '';
  return url ? <img className="face" src={url} alt="" loading="lazy" /> : <span className="face blank" aria-hidden="true">{nameOf(e).slice(0, 1)}</span>;
}

export default function PickModal({ kind: wanted, title, selected, exclude = [], single, replaces, search = '', accept, newPlaceType = '', onAdd, onRemove, onClose }: PickProps) {
  const scrim = useRef<HTMLDivElement>(null);
  useWindow(scrim);
  const kinds = Array.isArray(wanted) ? wanted : [wanted];
  const many = kinds.length > 1;
  const kind = kinds[0];
  const [newKind, setNewKind] = useState<Kind>(kinds.find(CREATABLE) || kind);
  const [q, setQ] = useState(search);
  const [limit, setLimit] = useState(PAGE);
  const [type, setType] = useState('');
  const [name, setName] = useState(search);
  const [newType, setNewType] = useState(newPlaceType);
  const [parent, setParent] = useState('');
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dialog-scrim, .select-pop')) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

  const all = kinds.flatMap((k) => list(k)).filter((e) => !exclude.includes(e.id) && (!accept || accept(e) || selected.includes(e.id)));
  const types = many ? kinds.map((k) => KIND_LABEL[k]) : [...new Set([...(kind === 'place' ? PLACE_TYPES : []), ...all.map((e) => e.type as string).filter(Boolean)])];
  const context = (e: Entity) => (many ? [KIND_LABEL[e.kind], e.type] : !['place', 'state', 'character'].includes(kind) ? [e.type || e.domain || [e.start || e.dateStart, e.end || e.dateEnd].filter(Boolean).join(' — ')] : kind === 'place'
    ? [e.type, pathOf(e), ownerIds(e.id).map((s) => nameOf(get(s))).join(', ')]
    : kind === 'state' ? [e.type, e.status]
      : [String(e.titles).split('\n')[0], [e.born, e.died].filter(Boolean).join(' — '), (e.stateIds as string[]).map((s) => get(s) && nameOf(get(s))).filter(Boolean).join(', ')]
  ).filter(Boolean).join(' · ');
  const shown = all
    .filter((e) => (!type || (many ? KIND_LABEL[e.kind] : e.type) === type) && (!q.trim() || lower(`${nameOf(e)} ${e.altNames || ''} ${e.nicknames || ''} ${e.titles || ''}`).includes(lower(q.trim()))))
    .sort(kind === 'place' ? byTypeThenName : (a, b) => nameOf(a).localeCompare(nameOf(b), 'uk'));
  const chosen = selected.map(get).filter(Boolean) as Entity[];
  const page = shown.slice(0, limit);
  const withFace = !many && FACES.includes(kind);
  const faces = withFace ? [...chosen, ...page].map((e) => e.portraitId as string).filter(Boolean).join() : '';
  useEffect(() => { faces.split(',').forEach((id) => void loadAttachment(id)); }, [faces]);
  const toggle = (id: string, on: boolean) => {
    if (on) { if (single && !replaces) selected.forEach((x) => void onRemove(x)); onAdd(id); } else void onRemove(id);
  };
  const make = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = await createNamed(newKind, name, newKind === 'place' ? { type: newType.trim(), parentId: parent } : {});
    if (!id) return;
    if (!selected.includes(id)) toggle(id, true);
    setName('');
  };

  // У кінець body: вікно не повинно обрізатися панеллю, з якої його відкрили.
  return createPortal(
    <div className="scrim pick-scrim" ref={scrim} onClick={onClose}>
      <div className="dialog pick" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row"><h3>{title}</h3><span className="spacer" /><button className="btn small primary" onClick={onClose}>Готово</button></div>
        <div className="chips" aria-label="Прив’язані">
          {chosen.map((e) => (
            <span className="chip" key={e.id}>{withFace && <Face e={e} />}<span className="chip-name">{nameOf(e)}</span><button type="button" className="chip-x" aria-label={`Прибрати: ${nameOf(e)}`} onClick={() => void onRemove(e.id)}><Icon name="close" size={13} /></button></span>
          ))}
          {!chosen.length && <span className="muted">Ще нічого не вибрано.</span>}
        </div>
        <div className="row nowrap">
          <input type="search" className="grow-x" autoFocus placeholder={!many && kind === 'character' ? 'Пошук за іменем' : 'Пошук за назвою'} aria-label={!many && kind === 'character' ? 'Пошук за іменем' : 'Пошук за назвою'} value={q}
            onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
          {types.length > 0 && (
            <Select aria-label={many ? 'Вид запису' : 'Тип'} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">{many ? 'усі види' : 'усі типи'}</option>
              {types.map((t) => <option key={t}>{t}</option>)}
            </Select>
          )}
        </div>
        <div className="pick-list">
          {page.map((e) => (
            <label key={e.id} className={`${selected.includes(e.id) ? 'on' : ''}${withFace || many ? ' with-face' : ''}`}>
              <input type={single ? 'radio' : 'checkbox'} checked={selected.includes(e.id)} onChange={(x) => toggle(e.id, x.target.checked)} />
              {withFace ? <Face e={e} /> : many && <Icon name={iconOf(e.kind) as IconName} size={17} />}
              <span className="pick-name">{nameOf(e)}</span>
              <span className="muted">{context(e)}</span>
            </label>
          ))}
          {shown.length > page.length && <button type="button" className="btn small" onClick={() => setLimit(limit + PAGE)}>Показати ще ({shown.length - page.length})</button>}
          {!shown.length && <p className="muted">{all.length ? 'Нічого не знайдено.' : 'Записів ще немає.'}</p>}
        </div>
        <form className="row pick-new" onSubmit={make}>
          {many && (
            <Select aria-label="Вид нового запису" value={newKind} onChange={(e) => setNewKind(e.target.value as Kind)}>
              {kinds.filter(CREATABLE).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </Select>
          )}
          <input className="grow-x" aria-label="Назва нового запису" placeholder={many ? 'Назва нового запису' : NEW_LABEL[kind] || 'Новий запис'} value={name} onChange={(e) => setName(e.target.value)} />
          {newKind === 'place' && !many && (
            <React.Fragment>
              <TypeField kind="place" aria-label="Тип нового місця" placeholder="тип" value={newType} onChange={setNewType} />
              <Select aria-label="Нове місце входить до" value={parent} onChange={(e) => setParent(e.target.value)}>
                <option value="">ні до чого не входить</option>
                {list('place').sort(byTypeThenName).map((p) => <option key={p.id} value={p.id}>у: {nameOf(p)}</option>)}
              </Select>
            </React.Fragment>
          )}
          <button className="btn small" type="submit" disabled={!name.trim()}>Створити й додати</button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
