import React, { useEffect, useState } from 'react';
import { Combo } from './Select';
import { TYPE_LISTS, type TypedKind } from '../lib/typeLists';
import { list } from '../lib/store';
import { oops } from '../ui';

const failed = () => oops('Не вдалося зберегти список типів.');

/** Поле типу з власними варіантами. exceptId: запис, який редагується (його недописаний тип не є пунктом списку). */
export default function TypeField({ kind, value, onChange, exceptId, id, placeholder = 'Оберіть або впишіть свій', word = 'тип', 'aria-label': ariaLabel }: {
  kind: TypedKind; value: string; onChange: (v: string) => void; exceptId?: string; id?: string; placeholder?: string; word?: string; 'aria-label'?: string;
}) {
  const types = TYPE_LISTS[kind];
  const [, setTick] = useState(0);
  useEffect(() => {
    const off = types.onChange(() => setTick((n) => n + 1));
    void types.load().then(() => setTick((n) => n + 1)).catch(() => {});
    return off;
  }, [types]);
  const used = list(kind).filter((p) => p.id !== exceptId).map((p) => String(p.type || ''));
  return (
    <Combo id={id} aria-label={ariaLabel} placeholder={placeholder} value={value} onChange={onChange} word={word}
      options={types.options(used)} removable={types.custom()}
      onAdd={(v) => void types.add(v).catch(failed)} onRemove={(v) => void types.remove(v).catch(failed)} />
  );
}
