// Спільні елементи інтерфейсу.
import React, { useState, useEffect, useRef, useId, useSyncExternalStore } from 'react';
import { getPref, setPref, onPrefs } from './lib/prefs';
import { get, list, create, nameOf, KIND_LABEL } from './lib/store';
import Select, { Combo } from './views/Select';
import PickModal from './views/PickModal';
import RichEditor from './views/RichEditor';
import Icon from './views/Icon';
import { play } from './lib/sounds';
import { useLeave } from './lib/motion';

/* ---------- Навігація через #hash ---------- */
export function useRoute() {
  const read = () => { try { return location.hash.slice(1) || 'home'; } catch (_) { return 'home'; } };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const h = () => setRoute(read());
    window.addEventListener('hashchange', h);
    window.addEventListener('kc-route', h);
    return () => { window.removeEventListener('hashchange', h); window.removeEventListener('kc-route', h); };
  }, []);
  return route;
}
export function go(route) {
  try { location.hash = route; } catch (_) {}
  window.dispatchEvent(new Event('kc-route'));
}
export function hrefFor(e) {
  switch (e.kind) {
    case 'state': return `s-${e.id}-road`;
    case 'event': return get(e.stateId) ? `s-${e.stateId}-road-${e.id}` : `events-${e.id}`;
    case 'character': return `chars-${e.id}`;
    case 'dynasty': return `dyns-${e.id}`;
    case 'religion': return `rels-${e.id}`;
    case 'people': return `peoples-${e.id}`;
    case 'period': return `periods-${e.id}`;
    case 'place': return `places-${e.id}`;
    case 'conflict': return `wars-${e.id}`;
    case 'org': return `orgs-${e.id}`;
    case 'record': return `cat-${e.categoryId}-${e.id}`;
    case 'god': return `gods-${e.id}`;
    case 'creature': return `creatures-${e.id}`;
    case 'artifact': return `artifacts-${e.id}`;
    case 'term': return `terms-${e.id}`;
    case 'rel': return get(e.a) ? hrefFor(get(e.a)) : 'home';
    case 'possession': return `artifacts-${e.artifactId}`;
    case 'link': return `s-${e.from}-links`;
    case 'reign': return `dtree-${e.dynastyId}`;
    case 'kin': return `tree-${e.b}`;
    case 'pantheon': return `pantheon-${e.id}`;
    case 'seat': case 'bond': return `pantheon-${e.pantheonId}`;
    case 'pact': return `politics-${e.a}`;
    case 'mood': case 'polnode': return `politics-${e.stateId}`;
    case 'pactlog': case 'pacttype': return 'politics';
    case 'holding': return `places-${e.placeId}`;
    case 'category': return `cat-${e.id}`;
    default: return 'options';
  }
}

/* ---------- Діалоги та сповіщення ---------- */
let setDialog = null;
let setToast = null;
export function confirmBox(opts) {
  return new Promise((resolve) => setDialog({ ...opts, resolve }));
}
/** @param {string} text @param {{ label: string, run: () => void } | null} [action] */
export function toast(text, action) { setToast({ text, action, key: Date.now() }); }
/** Невдала дія: повідомлення та звук помилки. @param {unknown} e */
export function oops(e) { play('error'); toast(String(e)); }

/** Звук і плавне зникнення вікна поверх сторінки. @param {React.RefObject<HTMLElement | null>} ref @param {unknown} [open] */
export function useWindow(ref, open = true) {
  useLeave(ref, open);
  useEffect(() => {
    if (!open) return;
    play('windowOpen');
    return () => play('windowClose');
  }, [!!open]);
}

/** Створити запис за назвою, але спершу спитати, якщо такий уже є. Порожній рядок — передумали. */
export async function createNamed(kind, name, extra = {}) {
  const wanted = name.trim();
  const same = list(kind).find((e) => nameOf(e).trim().toLocaleLowerCase('uk') === wanted.toLocaleLowerCase('uk'));
  if (same && wanted && kind !== 'event') {
    const answer = await confirmBox({ title: `${KIND_LABEL[kind]} «${nameOf(same)}» уже є`, text: 'Щоб не плодити дублікатів, використайте наявний запис. Якщо це справді інший, створіть окремий.', ok: 'Використати наявний', alt: 'Створити окремий', tone: 'primary' });
    if (answer !== 'alt') return answer ? same.id : '';
  }
  return create(kind, kind === 'event' ? { title: wanted, ...extra } : { name: wanted, ...extra });
}

export function Overlays() {
  const [dlg, sd] = useState(null);
  const [t, st] = useState(null);
  const [typed, setTyped] = useState('');
  setDialog = (d) => { setTyped(''); sd(d); };
  setToast = st;
  useEffect(() => { if (!t) return; const h = setTimeout(() => st(null), t.action ? 9000 : 3500); return () => clearTimeout(h); }, [t]);
  const scrim = useRef(null);
  useWindow(scrim, dlg);
  const close = (v) => { if (v && dlg.tone) play('confirm'); dlg.resolve(v); sd(null); };
  useEffect(() => {
    if (!dlg) return;
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(false); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [dlg]);
  return (
    <React.Fragment>
      {dlg && (
        <div className="scrim dialog-scrim" ref={scrim} onClick={() => close(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-label={dlg.title} onClick={(e) => e.stopPropagation()}>
            <h3>{dlg.title}</h3>
            {dlg.text && <p>{dlg.text}</p>}
            {dlg.requireWord && (
              <label className="field"><span>Щоб підтвердити, введіть {dlg.requireWord}</span>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
              </label>
            )}
            <div className="row end">
              <button className="btn ghost" onClick={() => close(false)} autoFocus={!dlg.requireWord}>Скасувати</button>
              {dlg.alt && <button className="btn" onClick={() => close('alt')}>{dlg.alt}</button>}
              <button className={`btn ${dlg.tone || 'danger'}`} disabled={dlg.requireWord && typed.trim() !== dlg.requireWord} onClick={() => close(true)}>{dlg.ok || 'Видалити'}</button>
            </div>
          </div>
        </div>
      )}
      {t && (
        <div className="toast" role="status" key={t.key}>
          <span>{t.text}</span>
          {t.action && <button className="btn small" onClick={() => { t.action.run(); st(null); }}>{t.action.label}</button>}
        </div>
      )}
    </React.Fragment>
  );
}

/* ---------- Поля ---------- */
export function Field({ label, value, onChange, long = false, suggestions = undefined, placeholder = '', rows = 3, autoFocus = false, type = 'text' }) {
  const id = useId().replace(/:/g, '');
  return (
    <div className={`field${long ? ' wide' : ''}`}>
      <label htmlFor={id} id={`${id}-label`} onClick={long && rows > 1 ? () => document.getElementById(id)?.focus() : undefined}>{label}</label>
      {long && rows > 1 ? (
        <RichEditor id={id} value={value} rows={rows} placeholder={placeholder} labelledBy={`${id}-label`} onChange={onChange} />
      ) : long ? (
        <div className="grow" data-v={value} style={{ minHeight: `${rows * 1.55 + 1.2}em` }}>
          <textarea id={id} value={value} rows={rows} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        </div>
      ) : (
        <React.Fragment>
          {suggestions
            ? <Combo id={id} value={value} options={suggestions} placeholder={placeholder} autoFocus={autoFocus} onChange={onChange} />
            : <input id={id} value={value} type={type || 'text'} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />}
        </React.Fragment>
      )}
    </div>
  );
}

const ADD_WORD = { state: 'державу', character: 'персонажа', dynasty: 'династію', religion: 'релігію', people: 'народ', period: 'період', place: 'місце', conflict: 'конфлікт', org: 'організацію', event: 'подію' };

// Вибір пов'язаних сутностей: чипи + список наявних + створення нової за введеною назвою.
export function Picker({ label, kind, ids, onChange, onRemove = undefined, single = false, exclude = /** @type {string[]} */ ([]), canCreate = true }) {
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(false);
  const chosen = ids.map(get).filter(Boolean);
  const options = list(kind).filter((e) => !ids.includes(e.id) && !exclude.includes(e.id));
  const add = (id) => onChange(single ? [id] : [...ids, id]);
  const submit = async () => {
    const name = (draft || '').trim();
    setDraft(null);
    if (!name) return;
    const id = await createNamed(kind, name);
    if (id && !ids.includes(id)) add(id);
  };
  const remove = async (id) => {
    if (onRemove && !(await onRemove(id))) return;
    onChange(ids.filter((x) => x !== id));
  };
  return (
    <div className="field wide picker">
      <span className="lbl">{label}</span>
      <div className="chips">
        {chosen.map((e) => (
          <span className="chip" key={e.id}>
            <button type="button" className="chip-name" onClick={() => go(hrefFor(e))}>{nameOf(e)}</button>
            <button type="button" className="chip-x" aria-label={`Прибрати зв’язок: ${nameOf(e)}`} onClick={() => remove(e.id)}><Icon name="close" size={13} /></button>
          </span>
        ))}
        {kind === 'character' ? (
          <button type="button" className="btn small picker-open" aria-label={`${label}: обрати`} onClick={() => setOpen(true)}>{single && chosen.length ? 'Замінити…' : 'Обрати…'}</button>
        ) : draft === null ? (
          <Select value="" aria-label={`${label}: додати`} onChange={(e) => { const v = e.target.value; if (v === '+') setDraft(''); else if (v) add(v); }}>
            <option value="">{single && chosen.length ? 'Замінити…' : 'Додати…'}</option>
            {options.map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}
            {canCreate && <option value="+">+ Створити {ADD_WORD[kind]}</option>}
          </Select>
        ) : (
          <span className="inline-create">
            <input autoFocus value={draft} aria-label="Назва нового запису" placeholder="Назва" onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); } }} />
            <button type="button" className="btn small" onClick={submit}>Створити</button>
            <button type="button" className="btn small ghost" onClick={() => setDraft(null)}>Ні</button>
          </span>
        )}
      </div>
      {open && <PickModal kind="character" title={label} selected={ids} exclude={exclude} single={single} replaces={single} onAdd={add} onRemove={remove} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function Empty({ title, children }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>;
}

// Перетягування мишею для переміщення по хронології та схемі; на дотику працює звичайна прокрутка.
export function usePan() {
  const ref = useRef(null);
  const onPointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button,a,input,select,textarea,[data-click]')) return;
    const el = ref.current;
    const s = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop };
    const move = (ev) => { el.scrollLeft = s.l - (ev.clientX - s.x); el.scrollTop = s.t - (ev.clientY - s.y); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); el.classList.remove('grabbing'); };
    el.classList.add('grabbing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  return { ref, onPointerDown };
}

export function Zoom({ z, setZ, min = 0.6, max = 1.6 }) {
  const step = (d) => setZ(Math.min(max, Math.max(min, Math.round((z + d) * 10) / 10)));
  return (
    <div className="seg" role="group" aria-label="Масштаб">
      <button onClick={() => step(-0.2)} disabled={z <= min} aria-label="Зменшити">−</button>
      <button onClick={() => setZ(1)} className="num" title="Скинути масштаб">{Math.round(z * 100)}%</button>
      <button onClick={() => step(0.2)} disabled={z >= max} aria-label="Збільшити">+</button>
    </div>
  );
}

/**
 * @template T
 * @param {string} key
 * @param {T} initial
 * @returns {[T, (next: T) => void]}
 */
export function usePref(key, initial) {
  // Зберігається в акаунті; однаковий параметр у різних місцях оновлюється разом.
  const stored = useSyncExternalStore(onPrefs, () => getPref(key, undefined));
  return [stored === undefined ? initial : stored, (next) => setPref(key, next)];
}
