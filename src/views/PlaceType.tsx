import React, { useEffect, useState } from 'react';
import { Combo } from './Select';
import { addPlaceType, removePlaceType, customPlaceTypes, loadPlaceTypes, onPlaceTypes, placeTypeOptions } from '../lib/placeTypes';
import { list } from '../lib/store';
import { toast } from '../ui';

const failed = () => toast('Не вдалося зберегти список типів.');

/** Поле «Тип» місця зі своїми типами. exceptId: місце, яке редагується (його недописаний тип не є пунктом списку). */
export default function PlaceType({ value, onChange, exceptId, id, placeholder = 'Оберіть або впишіть свій', 'aria-label': ariaLabel }: {
  value: string; onChange: (v: string) => void; exceptId?: string; id?: string; placeholder?: string; 'aria-label'?: string;
}) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const off = onPlaceTypes(() => setTick((n) => n + 1));
    void loadPlaceTypes().then(() => setTick((n) => n + 1)).catch(() => {});
    return off;
  }, []);
  const used = list('place').filter((p) => p.id !== exceptId).map((p) => String(p.type || ''));
  return (
    <Combo id={id} aria-label={ariaLabel} placeholder={placeholder} value={value} onChange={onChange}
      options={placeTypeOptions(used)} removable={customPlaceTypes()}
      onAdd={(v) => void addPlaceType(v).catch(failed)} onRemove={(v) => void removePlaceType(v).catch(failed)} />
  );
}
