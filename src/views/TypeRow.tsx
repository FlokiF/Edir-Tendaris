// Рядок форми «Тип»: звичні варіанти, свої та вже вжиті в інших записах. Однаковий для всіх видів.
import React, { useId } from 'react';
import { patch, type Entity } from '../lib/store';
import type { TypedKind } from '../lib/typeLists';
import TypeField from './TypeField';

export function TypeRow({ e, label = 'Тип', word }: { e: Entity; label?: string; word?: string }) {
  const id = useId().replace(/:/g, '');
  return <div className="field"><label htmlFor={id}>{label}</label><TypeField kind={e.kind as TypedKind} word={word} id={id} exceptId={e.id} value={e.type} onChange={(v) => patch(e.id, { type: v })} /></div>;
}
