// Аркушик під іменем у дереві. Видно лише в пергаментній темі (див. styles.css): відділяє персонажа від тла.
import React, { useEffect, useState } from 'react';
import type { Box } from '../lib/tree';
import { usePref } from '../ui';

/** Аркушики є лише в пергаментній темі; в інших випадках дерево малюється як раніше. */
export const useSheets = () => usePref<string>('theme', 'dark')[0] === 'parchment';

const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null | undefined;
function measure(text: string, font: string, spacing: number): number {
  const key = `${font}|${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d');
  if (pen) pen.font = font;
  const w = (pen ? pen.measureText(text).width : text.length * 9) + text.length * spacing;
  widths.set(key, w);
  return w;
}

/** Після довантаження шрифтів ширина імен інша: перемальовуємо один раз. */
export function useFontsReady() {
  const [, set] = useState(0);
  useEffect(() => {
    let live = true;
    const fonts = ["600 17px 'Cormorant SC'", "italic 14px 'Cormorant Garamond'"];
    // Уже довантажені: виміряно правильно, другий раз розкладати дерево не треба.
    if (!document.fonts || fonts.every((f) => document.fonts.check(f, 'Ії'))) return;
    void Promise.all(fonts.map((f) => document.fonts.load(f, 'Ії'))).then(() => { if (live) { widths.clear(); set(1); } }).catch(() => {});
    return () => { live = false; };
  }, []);
}

interface Sheet { name: string; lines?: string[]; r: number; textAt: number; nameY?: number }
/** Розміри аркушика від вузла: за ними ж дерево розсуває сусідів. */
export function plateBox({ name, lines = [], r, textAt, nameY = 5 }: Sheet): Box {
  const small = lines.filter(Boolean);
  const text = Math.max(measure(name, "600 17px 'Cormorant SC'", 1.53), ...small.map((l) => measure(l, "italic 14px 'Cormorant Garamond'", 0)));
  return { near: r + 7, far: Math.round(textAt + text + 13), top: Math.max(r + 6, 21 - nameY), bottom: Math.max(r + 6, nameY + 10 + small.length * 18) };
}

export default function Plate({ left, ...sheet }: Sheet & { left: boolean }) {
  const { near, far, top, bottom } = plateBox(sheet);
  const box = { x: left ? -far : -near, y: -top, width: near + far, height: bottom + top, rx: 5 };
  return (
    <g className="plate" aria-hidden="true">
      <rect className="under" {...box} x={box.x + 1.5} y={box.y + 3} />
      <rect className="sheet" {...box} />
      <rect className="rim" x={box.x + 3} y={box.y + 3} width={box.width - 6} height={box.height - 6} rx="3" />
    </g>
  );
}
