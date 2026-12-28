// Єдині випадаючі списки програми: вибір зі списку (Select) та поле з підказками (Combo).
// Власне меню замість системного: стоїть впритул під полем або над ним і однаково виглядає в обох темах.
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import { play } from '../lib/sounds';
import { useLeave } from '../lib/motion';

export interface Option { value: string; label: string; add?: boolean; removable?: boolean }

const lower = (s: string) => s.toLocaleLowerCase('uk');
const textOf = (node: React.ReactNode): string =>
  Array.isArray(node) ? node.map(textOf).join('') : typeof node === 'string' || typeof node === 'number' ? String(node) : '';

/** Пункти, записані звичайними <option>, щоб вживати так само, як системний список. */
function optionsOf(children: React.ReactNode): Option[] {
  const out: Option[] = [];
  React.Children.forEach(children, (child) => {
    if (Array.isArray(child)) out.push(...optionsOf(child));
    else if (React.isValidElement<{ value?: string | number; children?: React.ReactNode }>(child)) {
      if (child.type === React.Fragment) out.push(...optionsOf(child.props.children));
      else {
        const label = textOf(child.props.children);
        out.push({ value: child.props.value === undefined ? label : String(child.props.value), label });
      }
    }
  });
  return out;
}

const GAP = 6;
const MAX_HEIGHT = 320;

/** Меню поверх усього: під полем, а якщо внизу тісно — над ним. */
function Popup({ anchor, id, label, items, active, selected, hint, onActive, onPick, onRemove, onClose }: {
  anchor: React.RefObject<HTMLElement | null>; id: string; label?: string; items: Option[]; active: number; selected: string;
  onActive: (i: number) => void; onPick: (o: Option) => void; onClose: () => void; hint?: string; onRemove?: (value: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties & { up?: boolean }>({ visibility: 'hidden', top: 0, left: 0 });

  const place = useCallback(() => {
    const at = anchor.current;
    const el = ref.current;
    if (!at || !el) return;
    const r = at.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return onClose();
    const below = window.innerHeight - r.bottom - GAP;
    const above = r.top - GAP;
    const wanted = Math.min(MAX_HEIGHT, el.scrollHeight + 2);
    const up = below < wanted && above > below;
    el.style.minWidth = `${r.width}px`;
    const width = Math.max(r.width, el.offsetWidth);
    const left = Math.max(GAP, Math.min(r.left, window.innerWidth - width - GAP));
    setPos({
      left, minWidth: r.width, maxHeight: Math.max(80, Math.min(MAX_HEIGHT, up ? above : below)), up,
      ...(up ? { bottom: window.innerHeight - r.top - 1 } : { top: r.bottom - 1 }),
    });
  }, [anchor, onClose]);

  useLeave(ref);
  useEffect(() => { play('menuOpen'); return () => play('menuClose'); }, []);
  useLayoutEffect(place, [place, items.length]);
  useEffect(() => {
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose();
    };
    const moved = (e: Event) => { if (!ref.current?.contains(e.target as Node)) place(); };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', place);
    window.addEventListener('hashchange', onClose);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('hashchange', onClose);
    };
  }, [anchor, onClose, place]);
  // Підсвічений пункт завжди видно.
  useEffect(() => { ref.current?.querySelector('.opt.active')?.scrollIntoView({ block: 'nearest' }); }, [active, pos.maxHeight]);

  const { up, ...style } = pos;
  return createPortal(
    <div ref={ref} id={id} role="listbox" aria-label={label} className={`select-pop ${up ? 'up' : 'down'}`} style={style}
      onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()}>
      {items.map((o, i) => (
        <div key={`${o.value}\u0000${i}`} id={`${id}-${i}`} role="option" aria-selected={o.value === selected}
          className={`opt${i === active ? ' active' : ''}${o.add ? ' add' : ''}${o.removable ? ' removable' : ''}`} onPointerMove={() => i !== active && onActive(i)} onClick={() => onPick(o)}>
          {o.add && <Icon name="add" size={14} />}{o.label || '—'}
          {o.removable && (
            <button type="button" className="opt-x" tabIndex={-1} aria-label={`Прибрати зі списку: ${o.label}`} title="Прибрати зі списку"
              onClick={(e) => { e.stopPropagation(); onRemove?.(o.value); }}><Icon name="close" size={13} /></button>
          )}
        </div>
      ))}
      {!items.length && <div className="opt none">Нічого не знайдено</div>}
      {hint && <div className="opt-hint">{hint}</div>}
    </div>,
    document.body,
  );
}

const step = (i: number, key: string, count: number) =>
  key === 'Home' ? 0 : key === 'End' ? count - 1 : key === 'ArrowDown' ? Math.min(count - 1, i + 1)
    : key === 'ArrowUp' ? Math.max(0, i - 1) : key === 'PageDown' ? Math.min(count - 1, i + 8) : Math.max(0, i - 8);

export default function Select({ value, onChange, children, id, className, disabled, 'aria-label': ariaLabel }: {
  value: string | number; onChange: (e: { target: { value: string } }) => void; children: React.ReactNode;
  id?: string; className?: string; disabled?: boolean; 'aria-label'?: string;
}) {
  const own = useId().replace(/:/g, '');
  const list = `${own}list`;
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = useRef({ text: '', at: 0 });
  const items = optionsOf(children);
  const current = items.findIndex((o) => o.value === String(value));
  const shown = items[current] || items[0];
  const close = useCallback(() => setOpen(false), []);
  const show = () => { if (!disabled) { setActive(Math.max(0, current)); setOpen(true); } };
  const pick = (o: Option) => {
    setOpen(false);
    ref.current?.focus();
    if (o.value !== String(value)) onChange({ target: { value: o.value } });
  };

  const key = (e: React.KeyboardEvent) => {
    const moves = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'];
    if (moves.includes(e.key)) {
      e.preventDefault();
      if (!open) show();
      else setActive((i) => step(i, e.key, items.length));
    } else if (e.key === 'Enter' || (e.key === ' ' && !typed.current.text)) {
      e.preventDefault();
      if (!open) show();
      else if (items[active]) pick(items[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Набір перших літер веде до пункту.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + lower(e.key), at: now };
      const i = items.findIndex((o) => lower(o.label).startsWith(typed.current.text));
      if (i >= 0) { if (!open) show(); setActive(i); }
      setTimeout(() => { if (Date.now() - typed.current.at >= 700) typed.current.text = ''; }, 750);
    }
  };

  return (
    <React.Fragment>
      <button ref={ref} type="button" id={id} role="combobox" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? list : undefined}
        aria-activedescendant={open ? `${list}-${active}` : undefined} disabled={disabled} data-value={String(value)}
        className={`select${className ? ` ${className}` : ''}${open ? ' open' : ''}`} onClick={() => (open ? setOpen(false) : show())} onKeyDown={key}>
        <span className="select-value">{shown?.label || '—'}</span>
      </button>
      {open && <Popup anchor={ref} id={list} label={ariaLabel} items={items} active={active} selected={String(value)} onActive={setActive} onPick={pick} onClose={close} />}
    </React.Fragment>
  );
}

/** Поле, куди можна вписати будь-що, з підказками у тому ж меню. */
export function Combo({ value, onChange, options, id, placeholder, autoFocus, 'aria-label': ariaLabel, onAdd, removable, onRemove, word = 'тип' }: {
  value: string; onChange: (v: string) => void; options: string[]; id?: string; placeholder?: string; autoFocus?: boolean; 'aria-label'?: string;
  /** Дозволяє зберегти вписане як новий пункт списку. */
  onAdd?: (v: string) => void;
  /** Як називати новий пункт: «тип», «категорію». */
  word?: string;
  /** Пункти, які можна прибрати зі списку. */
  removable?: string[]; onRemove?: (v: string) => void;
}) {
  const own = useId().replace(/:/g, '');
  const list = `${own}list`;
  const box = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(-1);
  const q = lower(value.trim());
  const items: Option[] = options.filter((o) => !filtering || !q || lower(o).includes(q)).map((o) => ({ value: o, label: o, removable: removable?.includes(o) }));
  const fresh = !!onAdd && !!q && !options.some((o) => lower(o.trim()) === q);
  if (fresh) items.push({ value: value.trim(), label: `Додати ${word} «${value.trim()}»`, add: true });
  const close = useCallback(() => setOpen(false), []);
  const show = (filter: boolean) => { setFiltering(filter); setActive(filter ? -1 : options.indexOf(value)); setOpen(true); };
  const pick = (o: Option) => { if (o.add) onAdd?.(o.value); onChange(o.value); setOpen(false); input.current?.focus(); };

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) show(false);
      else setActive((i) => step(i, e.key, items.length));
    } else if (e.key === 'Enter' && open && (items[active] || fresh)) {
      e.preventDefault();
      pick(items[active] || items[items.length - 1]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <span className={`combo${open ? ' open' : ''}`} ref={box}>
      <input ref={input} id={id} value={value} placeholder={placeholder} autoFocus={autoFocus} aria-label={ariaLabel} autoComplete="off"
        role="combobox" aria-expanded={open} aria-controls={open ? list : undefined}
        onChange={(e) => { onChange(e.target.value); setFiltering(true); setActive(-1); setOpen(true); }} onKeyDown={key} />
      <button type="button" className="combo-arrow" tabIndex={-1} aria-label="Показати варіанти" onClick={() => { if (open) setOpen(false); else { show(false); input.current?.focus(); } }} />
      {open && items.length > 0 && <Popup anchor={box} id={list} label={ariaLabel} items={items} active={active} selected={value} onActive={setActive} onPick={pick} onClose={close}
        onRemove={onRemove} hint={onAdd && !fresh ? 'Свій варіант: впишіть назву в поле й натисніть «Додати».' : undefined} />}
    </span>
  );
}
