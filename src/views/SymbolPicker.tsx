// «Символ замість портрета»: панель із сіткою іконок за групами та пошуком. Перелік — SYMBOLS у src/lib/pantheon.ts.
import React, { useId, useRef, useState } from 'react';
import { patch, type Entity } from '../lib/store';
import { findSymbols, symbolFields, symbolOf } from '../lib/pantheon';
import { play } from '../lib/sounds';
import Icon, { type IconName } from './Icon';

export default function SymbolPicker({ seat, letters }: { seat: Entity; letters: string }) {
  const id = useId(), button = useRef<HTMLButtonElement>(null), grid = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const now = symbolOf(seat), hits = findSymbols(q), groups = [...new Set(hits.map((s) => s.group))];
  const close = () => { setOpen(false); setQ(''); button.current?.focus(); };
  const pick = (icon: string) => { patch(seat.id, symbolFields(icon)); play('pick'); close(); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    const tiles = [...(grid.current?.querySelectorAll('button') || [])], at = tiles.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) { if (e.key === 'ArrowDown') { e.preventDefault(); tiles[0]?.focus(); } else if (e.key === 'Enter' && q.trim() && hits[0]) { e.preventDefault(); pick(hits[0].icon); } return; }
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); tiles[to]?.focus(); }
    // Вгору й униз — до найближчої плитки сусіднього ряду, навіть якщо ряди різної довжини.
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const me = tiles[at].getBoundingClientRect(), down = e.key === 'ArrowDown';
      const next = tiles.map((t) => ({ t, r: t.getBoundingClientRect() })).filter(({ r }) => (down ? r.top > me.top + 4 : r.top < me.top - 4))
        .sort((a, b) => Math.abs(a.r.top - me.top) - Math.abs(b.r.top - me.top) || Math.abs(a.r.left - me.left) - Math.abs(b.r.left - me.left))[0];
      if (next) next.t.focus(); else if (!down) document.getElementById(`${id}q`)?.focus();
    }
  };
  const tile = (icon: string, name: string, face: React.ReactNode) => <button type="button" key={name} className="symbol" aria-pressed={(now?.icon || '') === icon} title={name} onClick={() => pick(icon)}><span className="symbol-face" aria-hidden="true">{face}</span><span>{name}</span></button>;
  return (
    <div className="field symbol-field" onKeyDown={open ? key : undefined}>
      <span className="lbl" id={`${id}l`}>Символ замість портрета</span>
      <button ref={button} type="button" className="symbol-now" aria-labelledby={`${id}l ${id}n`} aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        <span className="symbol-face" aria-hidden="true">{now ? <Icon name={now.icon as IconName} size={20} /> : letters}</span><span id={`${id}n`}>{now?.name || 'Ініціали'}</span><span className="muted">{open ? 'Згорнути' : 'Змінити'}</span>
      </button>
      {open && (
        <div className="symbol-panel">
          <input id={`${id}q`} type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук: лід, кров, влада…" aria-label="Пошук символу" />
          <div className="symbol-list" ref={grid}>
            {!q.trim() && <div className="symbol-grid">{tile('', 'Ініціали', letters)}</div>}
            {groups.map((g) => (
              <section key={g} aria-label={g}><small className="muted">{g}</small>
                <div className="symbol-grid">{hits.filter((s) => s.group === g).map((s) => tile(s.icon, s.name, <Icon name={s.icon as IconName} size={22} />))}</div></section>
            ))}
            {!hits.length && <p className="hint">Такого символу немає. Спробуйте інше слово.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
