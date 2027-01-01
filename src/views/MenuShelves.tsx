// Стелажі головного меню. Звичайні книги — нерухоме тло; серед них стоять книги доповнень, які можна висунути.
// У вузькому вікні стелажів збоку немає, тож ті самі книги стають окремою полицею під усесвітами.
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { books, opens, STATUS_LABEL, type Book } from '../lib/modules/catalog';
import { session, switchUniverse } from '../lib/session';
import { play } from '../lib/sounds';
import { animate } from '../lib/motion';
import { go, oops, toast } from '../ui';
import { useModules } from './Modules';
import Icon, { iconOr } from './Icon';

const W = 300, ROWS = 5, STEP = 172, FLOOR = 158, BOOK_W = 34, BOOK_H = 136;
/** Де на стелажі стоять книги доповнень: ближче до краю вікна, у середніх рядах, які видно за будь-яких пропорцій. */
const SLOTS: { side: 'left' | 'right'; row: number; x: number }[] = [56, 112].flatMap((x) => [1, 2, 3].flatMap((row) => (['left', 'right'] as const).map((side) => ({ side, row, x: x + (row === 2 ? 20 : row === 3 ? -14 : 0) }))));

interface Still { x: number; y: number; w: number; h: number; tone: number; band: number; tilt: number; row: number }
/** Малюнок стелажа однаковий щоразу. taken — місця, які лишаємо для книг доповнень. */
function still(taken: { row: number; x: number }[]): Still[] {
  const out: Still[] = [];
  let seed = 1187;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let row = 0; row < ROWS; row++) {
    const slots = taken.filter((t) => t.row === row);
    for (let x = 6; x < 292;) {
      const w = 9 + Math.floor(next() * 13), h = 92 + Math.floor(next() * 44);
      if (next() < 0.1) { x += 12 + next() * 16; continue; }
      if (x + w > 296) break;
      const tone = Math.floor(next() * 5), band = next(), tilt = next() < 0.07 ? 5 : 0;
      const hit = slots.find((s) => x < s.x + BOOK_W + 3 && x + w > s.x - 3);
      if (hit) { x = hit.x + BOOK_W + 4; continue; }
      const near = slots.some((s) => Math.abs(x + w / 2 - s.x - BOOK_W / 2) < 40);
      out.push({ x, y: row * STEP + FLOOR - h, w, h, tone, band, tilt: near ? 0 : tilt, row });
      x += w + 1.5;
    }
  }
  return out;
}

/** Корінець: обкладинка, назва, знак. Невідома книга скута ланцюгами. */
/** На корінці — лише головна назва: «Zerra RPG — Character Manager» стоїть на полиці як «Zerra RPG». */
const short = (name: string) => name.split(' — ')[0];
function Spine({ b }: { b: Book }) {
  const secret = b.status === 'unknown', cx = BOOK_W / 2;
  const chain = (y1: number, y2: number, key: string) => {
    const n = 6, dx = (BOOK_W + 8) / n, dy = (y2 - y1) / n, angle = (Math.atan2(y2 - y1, BOOK_W + 8) * 180) / Math.PI;
    return Array.from({ length: n }, (_, i) => <ellipse key={`${key}${i}`} cx={-4 + dx * (i + 0.5)} cy={y1 + dy * (i + 0.5)} rx={i % 2 ? 4.6 : 4.2} ry={i % 2 ? 1.5 : 2.7} transform={`rotate(${angle} ${-4 + dx * (i + 0.5)} ${y1 + dy * (i + 0.5)})`} />);
  };
  return (
    <React.Fragment>
      <g className="tome-body">
        <rect className="tome-cover" width={BOOK_W} height={BOOK_H} rx="2.5" />
        <rect className="tome-shine" width={BOOK_W} height={BOOK_H} rx="2.5" />
        <path className="tome-band" d={`M2 9h${BOOK_W - 4}M2 13h${BOOK_W - 4}M2 ${BOOK_H - 13}h${BOOK_W - 4}M2 ${BOOK_H - 9}h${BOOK_W - 4}M2 ${BOOK_H - 38}h${BOOK_W - 4}`} />
        {secret
          ? <text className="tome-mark" x={cx} y="50" textAnchor="middle">?</text>
          : <text className="tome-name" transform={`translate(${cx + 3.6} ${BOOK_H - 44}) rotate(-90)`} textLength={short(b.name).length > 15 ? BOOK_H - 66 : undefined} lengthAdjust="spacingAndGlyphs">{short(b.name).length > 20 ? `${short(b.name).slice(0, 19)}…` : short(b.name)}</text>}
        <g transform={`translate(${cx - 8} ${BOOK_H - 33.5})`} className="tome-icon"><Icon name={iconOr(b.icon)} size={16} /></g>
      </g>
      {secret && (
        <g className="tome-chain">
          {chain(26, 92, 'a')}{chain(92, 26, 'b')}
          <path className="tome-shackle" d={`M${cx - 5} 57v-5a5 5 0 0 1 10 0v5`} />
          <rect className="tome-lock" x={cx - 8} y="56" width="16" height="13" rx="2" />
          <path className="tome-hole" d={`M${cx} 60.5v4`} />
        </g>
      )}
    </React.Fragment>
  );
}

function useTomes() {
  const [shown, setShown] = useState<{ b: Book; at: DOMRect } | null>(null);
  const last = session.universes.filter((u) => !u.archived).sort((a, b) => (session.notes[b.id]?.opened || 0) - (session.notes[a.id]?.opened || 0))[0];
  const act = (b: Book, el: Element) => {
    if (!opens(b)) {
      // Скута чи майбутня книга не вдає, що відкривається: ланцюг лише ворухнеться.
      play('off');
      animate(el.querySelector('.tome-chain') || el.querySelector('.tome-body'), [{ transform: 'translateX(0)' }, { transform: 'translateX(-1.6px)' }, { transform: 'translateX(1.6px)' }, { transform: 'translateX(0)' }], 260);
      return;
    }
    if (b.status !== 'active') return go('options-modules');
    if (!last) return toast('Доповнення працює всередині всесвіту: спершу створіть його.');
    void switchUniverse(last.id, `mod-${b.id}-${b.view}`).catch(oops);
  };
  const props = (b: Book) => {
    const show = (e: { currentTarget: Element }) => setShown({ b, at: e.currentTarget.getBoundingClientRect() });
    const hide = () => setShown((s) => (s?.b.id === b.id ? null : s));
    return {
      role: 'button', tabIndex: 0, 'data-book': b.id, 'data-status': b.status, 'data-silent': true, 'aria-disabled': !opens(b),
      'aria-label': `${b.name}: ${STATUS_LABEL[b.status]}. ${b.about}`,
      onPointerEnter: show, onPointerLeave: hide, onFocus: show, onBlur: hide,
      onClick: (e: React.MouseEvent<Element>) => { show(e); if (opens(b)) play('tab'); act(b, e.currentTarget); },
      onKeyDown: (e: React.KeyboardEvent<Element>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(b, e.currentTarget); } if (e.key === 'Escape') hide(); },
    };
  };
  return { shown, props };
}

function Note({ b, at }: { b: Book; at: DOMRect }) {
  const wide = 270, right = at.right + 14 + wide < innerWidth, top = Math.max(12, Math.min(at.top, innerHeight - 250));
  return createPortal(
    <div className={`tome-note ${right ? 'from-left' : 'from-right'}`} role="tooltip" data-status={b.status} style={{ top, width: wide, ...(right ? { left: at.right + 14 } : { left: Math.max(12, at.left - 14 - wide) }) }}>
      <div className="row"><strong>{b.name}</strong><span className="badge">{STATUS_LABEL[b.status]}{b.version ? ` · ${b.version}` : ''}</span></div>
      {b.about && <p>{b.about}</p>}
      {b.plans.length > 0 && <React.Fragment><small className="muted">Що потенційно матиме:</small><ul>{b.plans.map((x) => <li key={x}>{x}</li>)}</ul></React.Fragment>}
      {b.problems.map((x) => <p className="warn" key={x}>{x}</p>)}
      {b.status === 'installed' || b.status === 'available' ? <small className="muted">Натисніть, щоб {b.status === 'installed' ? 'увімкнути' : 'встановити'} в налаштуваннях.</small> : b.status === 'future' ? <small className="muted">Ще не створено.</small> : null}
    </div>, document.body);
}

export default function MenuShelves() {
  useModules();
  const all = useRef<Book[]>([]);
  all.current = books();
  const { shown, props } = useTomes();
  const placed = all.current.slice(0, SLOTS.length).map((b, i) => ({ b, ...SLOTS[i] }));
  return (
    <React.Fragment>
      {(['left', 'right'] as const).map((side) => {
        const mine = placed.filter((p) => p.side === side), items = still(mine), flip = side === 'right';
        // Правий стелаж — дзеркальний, але написи на корінцях мають читатися, тож віддзеркалюємо координати, а не малюнок.
        const fx = (x: number, w: number) => (flip ? W - x - w : x);
        return (
          <svg key={side} className={`shelves ${side}`} viewBox={`0 0 ${W} 860`} preserveAspectRatio={flip ? 'xMaxYMid slice' : 'xMinYMid slice'} role="group" aria-label="Книги доповнень">
            <defs><linearGradient id="tome-shine"><stop offset="0" stopColor="#000" stopOpacity=".42" /><stop offset=".22" stopColor="#fff" stopOpacity=".13" /><stop offset=".55" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".4" /></linearGradient></defs>
            <g className="shelf-still" aria-hidden="true">
              {Array.from({ length: ROWS }, (_, row) => (
                <g key={row} className="shelf-row" style={{ '--i': row } as React.CSSProperties}>
                  {items.filter((b) => b.row === row).map((b, i) => {
                    const x = fx(b.x, b.w), band = b.y + 12 + b.band * 10;
                    return (
                      <g key={i} transform={b.tilt ? `rotate(${flip ? -b.tilt : b.tilt} ${flip ? x : x + b.w} ${b.y + b.h})` : undefined}>
                        <rect className={`book t${b.tone}`} x={x} y={b.y} width={b.w} height={b.h} rx="1.5" />
                        <path className="band" d={`M${x + 1} ${band}h${b.w - 2}M${x + 1} ${band + 5}h${b.w - 2}${b.band > 0.45 ? `M${x + 1} ${b.y + b.h - 16}h${b.w - 2}` : ''}`} />
                      </g>
                    );
                  })}
                </g>
              ))}
              {Array.from({ length: ROWS }, (_, r) => <rect key={r} className="plank" x="0" y={r * STEP + FLOOR} width={W} height="9" />)}
            </g>
            {mine.map(({ b, row, x }, i) => (
              <g key={b.id} transform={`translate(${fx(x, BOOK_W)} ${row * STEP + FLOOR - BOOK_H})`}>
                <g className={`tome c-${b.cover}`} style={{ '--i': row + i } as React.CSSProperties} {...props(b)}><rect className="tome-hit" x="-4" y="-8" width={BOOK_W + 8} height={BOOK_H + 8} /><g className="tome-in"><Spine b={b} /></g></g>
              </g>
            ))}
          </svg>
        );
      })}
      {shown && <Note b={shown.b} at={shown.at} />}
    </React.Fragment>
  );
}

/** Та сама полиця для вузького вікна, де стелажів збоку немає. */
export function ModuleRow() {
  useModules();
  const { shown, props } = useTomes();
  const all = books();
  return (
    <section className="menu-panel tome-row" aria-label="Доповнення">
      <h2>Доповнення</h2>
      <div className="tome-shelf">
        {all.map((b, i) => <svg key={b.id} viewBox={`-8 -12 ${BOOK_W + 16} ${BOOK_H + 12}`} width="50" height="148" className={`tome c-${b.cover}`} style={{ '--i': i } as React.CSSProperties} {...props(b)}><g className="tome-in"><Spine b={b} /></g></svg>)}
      </div>
      {shown && <Note b={shown.b} at={shown.at} />}
    </section>
  );
}
