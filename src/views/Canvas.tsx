// Полотно з масштабуванням (кнопки, Ctrl+колесо) і переміщенням мишею; праворуч — шкала років.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Zoom, usePan } from '../ui';
import { animate, moving } from '../lib/motion';

export default function Canvas({ width, height, zoom, setZoom, ruler, children, className, tools, focus }: {
  /** Вузол, який має лишатися на видноті (вибраний персонаж). */
  focus?: { id: string; x: number; y: number } | null;
  width: number; height: number; zoom: number; setZoom: (z: number) => void; className?: string;
  ruler?: { ticks: { y: number; label: string }[]; title: string } | null; tools?: React.ReactNode; children: React.ReactNode;
}) {
  const pan = usePan();
  const [top, setTop] = useState(0);
  const [h, setH] = useState(600);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const svg = useRef<SVGSVGElement>(null);
  const before = useRef(zoom);
  useLayoutEffect(() => {
    if (before.current !== zoom) animate(svg.current, [{ transform: `scale(${before.current / zoom})`, transformOrigin: '50% 0' }, { transform: 'none', transformOrigin: '50% 0' }], 170);
    before.current = zoom;
  }, [zoom]);
  useEffect(() => {
    if (!focus) return;
    // Спершу поруч відкривається картка й полотно вужчає, тому чекаємо кадр.
    const frame = requestAnimationFrame(() => {
      const el = pan.ref.current as HTMLDivElement | null, art = svg.current;
      if (!el || !art) return;
      const a = art.getBoundingClientRect(), b = el.getBoundingClientRect();
      const x = a.left - b.left + focus.x * zoom, y = a.top - b.top + focus.y * zoom, m = 90;
      const dx = x < m || x > el.clientWidth - 220 ? x - el.clientWidth / 2 : 0, dy = y < m || y > el.clientHeight - m ? y - el.clientHeight / 2 : 0;
      if (dx || dy) el.scrollBy({ left: dx, top: dy, behavior: moving() ? 'smooth' : 'auto' });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus?.id]);
  useEffect(() => {
    const el = pan.ref.current as HTMLDivElement | null;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(Math.min(2, Math.max(0.3, Math.round((zoomRef.current - Math.sign(e.deltaY) * 0.1) * 10) / 10)));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    return () => { el.removeEventListener('wheel', wheel); ro.disconnect(); };
  }, []);
  return (
    <div className={`canvas ${className || ''}`}>
      <div className="canvas-tools">{tools}<span className="spacer" /><Zoom z={zoom} setZ={setZoom} min={0.3} max={2} /></div>
      <div className="canvas-body">
        <div className="canvas-scroll" {...pan} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
          <svg ref={svg} width={width * zoom} height={height * zoom} viewBox={`0 0 ${width} ${height}`}>{children}</svg>
        </div>
        {ruler && (
          <svg className="ruler" width="92" height={h} aria-hidden="true">
            <line x1="68" x2="68" y1="8" y2={h - 8} />
            {ruler.ticks.map((t) => {
              const y = t.y * zoom - top + Math.max(0, 0);
              return y > 10 && y < h - 6 ? <g key={t.label}><line x1="62" x2="68" y1={y} y2={y} /><text x="56" y={y + 4} textAnchor="end">{t.label}</text></g> : null;
            })}
            <text className="era" transform={`translate(75 ${h / 2}) rotate(90)`} textAnchor="middle">{ruler.title}</text>
          </svg>
        )}
      </div>
    </div>
  );
}
