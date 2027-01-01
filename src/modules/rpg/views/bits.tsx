// Спільні частини сторінок Zerra RPG. Кнопки, поля, списки, вікна, вибір записів — із самої програми; тут лише ігрове.
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { attachmentUrl, get, loadAttachment, nameOf } from '../../../lib/store';
import { animate } from '../../../lib/motion';
import { go, Picker, usePref, useWindow } from '../../../ui';
import Icon, { iconOr, type IconName } from '../../../views/Icon';
import type { Kind } from '../../../lib/model';
import { MODULE } from '../manifest';
import { ELEMENTS } from '../rules/tables';
import { edgeOf, type D20, type Edge } from '../rules/dice';
import type { Hero, Link } from '../model';
import type { Derived } from '../rules/hero';

export const to = (view: string, id = '', tab = '') => go(['mod', MODULE, view, id, tab].filter((x, i) => i < 3 || x).join('-'));
export const useMetres = () => usePref<boolean>(`mod:${MODULE}:account:metres`, true)[0];
export const useRealDice = () => usePref<boolean>(`mod:${MODULE}:account:realDice`, false)[0];
export const num = (n: number) => String(n).replace('.', ',').replace('-', '−');
export const sign = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
/** «5 кл. (10 м)» або лише клітини. */
export function Cells({ n }: { n: number }) { const m = useMetres(); return <React.Fragment>{n} кл.{m ? <span className="muted"> ({n * 2} м)</span> : null}</React.Fragment>; }

export function Modal({ title, children, onClose, wide, foot }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean; foot?: React.ReactNode }) {
  const scrim = useRef<HTMLDivElement>(null);
  useWindow(scrim);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dialog-scrim, .select-pop, .pick-scrim, .portrait-scrim') && [...document.querySelectorAll('.rpg-scrim')].at(-1) === scrim.current) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return createPortal(
    <div className="scrim rpg-scrim" ref={scrim}>
      <div className={`dialog rpg-window${wide ? ' rpg-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row"><h3>{title}</h3><span className="spacer" /><button type="button" className="icon-btn" aria-label="Закрити" onClick={onClose}><Icon name="close" size={18} /></button></div>
        <div className="rpg-window-body">{children}</div>
        {foot && <div className="row end">{foot}</div>}
      </div>
    </div>, document.body);
}
/** Поле числа: поки людина друкує, порожнє чи «−» не перетворюється на нуль. */
export function Num({ label, value, onChange, min = 0, max = 1e9, step = 1, hint, disabled, bare }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; hint?: string; disabled?: boolean; bare?: boolean }) {
  const [text, setText] = useState<string | null>(null), id = useId();
  const put = (t: string) => { const n = Number(t.replace(',', '.').replace('−', '-')); if (t.trim() !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, step === 1 ? Math.round(n) : n))); };
  const input = <input id={id} className="rpg-num" inputMode="decimal" aria-label={bare ? label : undefined} disabled={disabled} value={text ?? num(value)} onFocus={(e) => { setText(num(value)); e.target.select(); }} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); put(e.target.value); }} onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0; if (d) { e.preventDefault(); const n = Math.min(max, Math.max(min, value + d)); onChange(n); setText(num(n)); } }} />;
  return bare ? input : <div className="field rpg-numfield"><label htmlFor={id}>{label}</label>{input}{hint && <small className="hint">{hint}</small>}</div>;
}
export const Chips = ({ label, options, value, onPick, disabled }: { label: string; options: [string, React.ReactNode, string?][]; value: string | string[]; onPick: (k: string) => void; disabled?: boolean }) => (
  <div className="chips" role="group" aria-label={label}>{options.map(([k, t, hint]) => <button type="button" key={k} className="chip toggle" title={hint} disabled={disabled} aria-pressed={Array.isArray(value) ? value.includes(k) : value === k} onClick={() => onPick(k)}>{t}</button>)}</div>
);
export function Element({ k, size = 15 }: { k: string; size?: number }) { const e = ELEMENTS[k]; return e ? <span className="rpg-element" style={{ '--el': e.color } as React.CSSProperties}><Icon name={iconOr(e.icon)} size={size} /> {e.name}</span> : null; }

/** Смуга ресурсу. Колір — власний ігровий, решта вигляду — від теми. */
export function Bar({ kind, label, now, max, blocked = 0, text }: { kind: 'hp' | 'mana' | 'soul' | 'xp'; label: string; now: number; max: number; blocked?: number; text?: string }) {
  const k = max > 0 ? Math.min(1, now / max) : 0, ref = useRef<HTMLDivElement>(null), was = useRef(now);
  useEffect(() => { if (was.current !== now) { animate(ref.current, now < was.current ? [{ filter: 'brightness(1.7)' }, { filter: 'none' }] : [{ filter: 'brightness(1.35)' }, { filter: 'none' }], 420); was.current = now; } }, [now]);
  return (
    <div className={`rpg-bar rpg-${kind}${k <= 0.25 && kind !== 'xp' ? ' rpg-low' : ''}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={now}>
      <div className="row"><span>{label}</span><span className="spacer" /><strong>{text || `${num(now)} / ${num(max)}`}</strong></div>
      <div className="rpg-track" ref={ref}><i style={{ width: `${k * 100}%` }} />{blocked > 0 && <b style={{ left: `${((now - blocked) / max) * 100}%`, width: `${(blocked / max) * 100}%` }} title={`Запечатано ${blocked} МН`} />}</div>
    </div>
  );
}
export function Bars({ h, d, small }: { h: Hero; d: Derived; small?: boolean }) {
  return (
    <div className={`rpg-bars${small ? ' rpg-small' : ''}`}>
      <Bar kind="hp" label={small ? 'ЗД' : `Здоров’я · ${d.hpState}`} now={h.hp} max={d.hpMax} />
      <Bar kind="soul" label={small ? 'ЖЕ' : `Життєва енергія · ${d.soulState.name}`} now={h.soul} max={100} text={`${num(h.soul)}%`} />
      {small ? <Bar kind="mana" label="МН" now={d.mana.now} max={d.mana.max} blocked={d.mana.sealed} /> : d.mana.pools.map((p, i) => <Bar key={i} kind="mana" label={`Мана · ${ELEMENTS[p.element].name}${i ? '' : ` · ${d.manaState.name}`}`} now={p.now} max={p.max} blocked={p.sealed} text={p.sealed ? `${p.free} доступно, ${p.now} / ${p.max}` : undefined} />)}
    </div>
  );
}
export function Face({ h, size = 56 }: { h: Pick<Hero, 'name' | 'portraitId'>; size?: number }) {
  useEffect(() => { if (h.portraitId) void loadAttachment(h.portraitId); }, [h.portraitId]);
  const url = h.portraitId ? attachmentUrl(h.portraitId) : '';
  return url ? <img className="rpg-face" src={url} alt="" style={{ width: size, height: size }} /> : <span className="rpg-face rpg-blank" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.45 }}>{h.name.slice(0, 1) || '?'}</span>;
}
export const Tile = ({ label, value, hint, onClick, warn }: { label: string; value: React.ReactNode; hint?: string; onClick?: () => void; warn?: boolean }) => {
  const body = <React.Fragment><span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</React.Fragment>, cls = `rpg-tile${warn ? ' rpg-warn' : ''}`;
  return onClick ? <button type="button" className={cls} onClick={onClick}>{body}</button> : <div className={cls}>{body}</div>;
};
export const Section = ({ title, icon, tools, children }: { title: string; icon?: IconName; tools?: React.ReactNode; children: React.ReactNode }) => <section className="card rpg-section" aria-label={title}><div className="row">{icon && <Icon name={icon} size={18} />}<h4>{title}</h4><span className="spacer" />{tools}</div>{children}</section>;
export const Demo = ({ on }: { on: boolean }) => (on ? <span className="badge rpg-demo">демонстраційний</span> : null);

/* ---------- Кидки ---------- */
export interface RollOptions { edge: Edge; extra: number; given: number[] }
export function useRoll(start: { adv?: boolean; dis?: boolean } = {}) {
  const real = useRealDice(), [adv, setAdv] = useState(!!start.adv), [dis, setDis] = useState(!!start.dis), [extra, setExtra] = useState(0), [own, setOwn] = useState(real), [given, setGiven] = useState(['', '']);
  const edge = edgeOf(adv, dis), need = edge === 'none' ? 1 : 2, values = given.slice(0, need).map(Number), ready = !own || values.every((n) => Number.isInteger(n) && n >= 1 && n <= 20);
  const view = (
    <div className="rpg-roll">
      <div className="chips"><button type="button" className="chip toggle" aria-pressed={adv} onClick={() => setAdv(!adv)}>Перевага</button><button type="button" className="chip toggle" aria-pressed={dis} onClick={() => setDis(!dis)}>Перешкода</button><button type="button" className="chip toggle" aria-pressed={own} onClick={() => setOwn(!own)}>Свій кубик</button>{adv && dis && <span className="muted">скасовують одна одну</span>}</div>
      <div className="row"><Num label="Інший модифікатор" value={extra} min={-100} max={100} onChange={setExtra} />
        {own && given.slice(0, need).map((g, i) => <div className="field rpg-numfield" key={i}><label>Випало на к20{need > 1 ? `, ${i + 1}` : ''}</label><input className="rpg-num" inputMode="numeric" aria-label={`Випало на к20${need > 1 ? `, ${i + 1}` : ''}`} value={g} onChange={(e) => setGiven(given.map((x, j) => (j === i ? e.target.value.replace(/\D/g, '').slice(0, 2) : x)))} /></div>)}</div>
    </div>
  );
  return { view, ready, options: { edge, extra, given: own ? values : [] } as RollOptions };
}
/** Кубик, що лягає на стіл. key змінюється з кожним новим кидком, тож рух починається знову. */
export function Die({ value, dim, sides = 20 }: { value: number; dim?: boolean; sides?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { animate(ref.current, [{ transform: 'rotate(-220deg) scale(.4)', opacity: 0 }, { transform: 'rotate(18deg) scale(1.12)', opacity: 1, offset: 0.7 }, { transform: 'none' }], 460); }, []);
  return <span ref={ref} className={`rpg-die${dim ? ' rpg-dim' : ''}${sides === 20 && value === 20 ? ' rpg-best' : ''}${sides === 20 && value === 1 ? ' rpg-worst' : ''}`}><svg viewBox="0 0 40 44" aria-hidden="true">{sides === 20 ? <path d="M20 2 37 12v20L20 42 3 32V12ZM20 2 9 29h22ZM3 12l6 17-6 3M37 12l-6 17 6 3M9 29l11 13 11-13M20 2 3 12M20 2l17 10" /> : <rect x="5" y="7" width="30" height="30" rx="6" />}</svg><em>{value}</em></span>;
}
export function DiceRow({ r }: { r: D20 }) { let kept = false; return <span className="rpg-dice">{r.dice.map((v, i) => { const on = !kept && v === r.kept; if (on) kept = true; return <Die key={i} value={v} dim={!on} />; })}</span>; }

/* ---------- Посилання на бібліотеку ---------- */
/** Той самий вибір, що й у всій програмі. Зберігається сталий id і назва; зниклий запис лишається підписом, а не зникає. */
export function Links({ label, kind, links, onChange, single, hint }: { label: string; kind: Kind | Kind[]; links: Link[]; onChange: (l: Link[]) => void; single?: boolean; hint?: string }) {
  const kinds = Array.isArray(kind) ? kind : [kind], mine = links.filter((l) => kinds.includes(l.kind as Kind)), lost = mine.filter((l) => !get(l.id));
  const change = (ids: string[]) => onChange([...links.filter((l) => !kinds.includes(l.kind as Kind) || (lost.includes(l) && !single)), ...ids.map((id) => get(id)).filter(Boolean).map((e) => ({ kind: e!.kind as Link['kind'], id: e!.id, name: nameOf(e) }))]);
  return (
    <React.Fragment>
      <Picker label={label} kind={kind} ids={mine.map((l) => l.id).filter((id) => get(id))} single={single} onChange={change} hint={hint} />
      {lost.map((l) => <span key={l.id} className="chip wide rpg-lost"><span className="chip-name" title="Запису немає в цьому всесвіті або він у кошику">{l.name || 'запис без назви'} <span className="muted">· немає в бібліотеці</span></span><button type="button" className="chip-x" aria-label={`Прибрати посилання: ${l.name}`} onClick={() => onChange(links.filter((x) => x !== l))}><Icon name="close" size={13} /></button></span>)}
    </React.Fragment>
  );
}
export const linkNames = (links: Link[], ...kinds: string[]) => links.filter((l) => kinds.includes(l.kind)).map((l) => nameOf(get(l.id)) && get(l.id) ? nameOf(get(l.id)) : l.name).filter(Boolean);
