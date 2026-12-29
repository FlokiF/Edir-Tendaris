// Полотно для великих схем: перетягування тла, масштаб коліщатком до курсора, «показати все».
// На відміну від Canvas, уміщує звичайні елементи сторінки: портрети, довгі назви, кнопки.
import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon';

interface View { x: number; y: number; z: number }
export interface BoardHandle { toScene(clientX: number, clientY: number): { x: number; y: number }; zoom(): number; show(x: number, y: number): void; fit(): void }
/** Вигляд кожного полотна пам’ятається, поки відкрите вікно програми. */
const views = new Map<string, View>();
const MIN = 0.05, MAX = 2.5;
const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z));

const Board = React.forwardRef<BoardHandle, {
  id: string; width: number; height: number; className?: string; label: string; back?: React.ReactNode; tools?: React.ReactNode; foot?: React.ReactNode; onBlank?: () => void; /** Що показувати цілим: типово весь аркуш. Рядок «x y w h», щоб не переобчислювати без потреби. */ region?: string; children: React.ReactNode;
}>(function Board({ id, width, height, className = '', label, back, tools, foot, onBlank, region, children }, handle) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => views.get(id) || { x: 0, y: 0, z: 0 });
  const now = useRef(view);
  const [glide, setGlide] = useState(false);
  const set = useCallback((v: View, soft = false) => { now.current = v; setGlide(soft); setView(v); }, []);
  /** Людина сама вибрала вигляд: далі не підганяємо його за неї. */
  const keep = useCallback((v: View, soft = false) => { views.set(id, v); set(v, soft); }, [id, set]);

  const fitted = useCallback((): View => {
    const b = box.current;
    if (!b) return { x: 0, y: 0, z: 1 };
    const [rx, ry, rw, rh] = region ? region.split(' ').map(Number) : [0, 0, width, height];
    const z = clamp(Math.min(b.clientWidth / rw, b.clientHeight / rh, 1.15));
    return { x: b.clientWidth / 2 - (rx + rw / 2) * z, y: b.clientHeight / 2 - (ry + rh / 2) * z, z };
  }, [width, height, region]);
  const fit = useCallback((soft = true) => { views.delete(id); set(fitted(), soft); }, [id, fitted, set]);
  // Доки вигляду не чіпали, схема вміщається цілою: і після зміни вікна, і коли на ній більшає місць.
  useLayoutEffect(() => { if (!views.has(id)) set(fitted()); }, [id, fitted, set]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (!views.has(id)) set(fitted()); });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [id, fitted, set]);

  const zoomTo = useCallback((next: number, cx?: number, cy?: number, soft = false) => {
    const v = now.current, b = box.current!, z = clamp(next), x = cx ?? b.clientWidth / 2, y = cy ?? b.clientHeight / 2;
    keep({ x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z, z }, soft);
  }, [keep]);
  useImperativeHandle(handle, () => ({
    toScene: (cx, cy) => { const r = box.current!.getBoundingClientRect(), v = now.current; return { x: (cx - r.left) / v.z * (box.current!.clientWidth / r.width) - v.x / v.z, y: (cy - r.top) / v.z * (box.current!.clientHeight / r.height) - v.y / v.z }; },
    zoom: () => now.current.z,
    show: (x, y) => { const b = box.current!, v = now.current, px = x * v.z + v.x, py = y * v.z + v.y; if (px < 90 || py < 90 || px > b.clientWidth - 90 || py > b.clientHeight - 90) keep({ ...v, x: b.clientWidth / 2 - x * v.z, y: b.clientHeight / 2 - y * v.z }, true); },
    fit: () => fit(),
  }), [keep, fit]);

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.board-over')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomTo(now.current.z * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0014), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoomTo]);

  const down = (e: React.PointerEvent) => {
    if (e.button > 1 || (e.target as Element).closest('.board-over, button, input, [data-grab]')) return;
    const el = box.current!, from = { ...now.current }, sx = e.clientX, sy = e.clientY;
    let moved = false;
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return;
      moved = true;
      el.classList.add('grabbing');
      keep({ ...from, x: from.x + m.clientX - sx, y: from.y + m.clientY - sy });
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.classList.remove('grabbing'); if (!moved) onBlank?.(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const v = now.current, d: Record<string, [number, number]> = { ArrowLeft: [70, 0], ArrowRight: [-70, 0], ArrowUp: [0, 70], ArrowDown: [0, -70] };
    if (d[e.key]) { e.preventDefault(); keep({ ...v, x: v.x + d[e.key][0], y: v.y + d[e.key][1] }, true); }
    else if (e.key === '+' || e.key === '=') zoomTo(v.z * 1.2, undefined, undefined, true);
    else if (e.key === '-') zoomTo(v.z / 1.2, undefined, undefined, true);
    else if (e.key === '0') fit();
  };
  return (
    <div className={`board ${className}`} ref={box} tabIndex={0} role="group" aria-label={label} onPointerDown={down} onKeyDown={key} onScroll={(e) => { e.currentTarget.scrollTop = 0; e.currentTarget.scrollLeft = 0; }}>
      {back}
      <div className={`board-scene${glide ? ' glide' : ''}${view.z < 0.45 ? ' far' : ''}`} style={{ width, height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z || 1})`, visibility: view.z ? 'visible' : 'hidden' }}>{children}</div>
      <div className="board-over board-tools">
        {tools}
        <span className="seg">
          <button aria-label="Зменшити" title="Зменшити" onClick={() => zoomTo(now.current.z / 1.2, undefined, undefined, true)}><Icon name="minus" size={15} /></button>
          <button className="num" title="Звичайний розмір" onClick={() => zoomTo(1, undefined, undefined, true)}>{Math.round(view.z * 100)}%</button>
          <button aria-label="Збільшити" title="Збільшити" onClick={() => zoomTo(now.current.z * 1.2, undefined, undefined, true)}><Icon name="add" size={15} /></button>
          <button aria-label="Показати все" title="Показати все" onClick={() => fit()}><Icon name="fit" size={15} /></button>
        </span>
      </div>
      {foot && <div className="board-over board-foot">{foot}</div>}
    </div>
  );
});
export default Board;
