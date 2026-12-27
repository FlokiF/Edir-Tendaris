// Особисті параметри вигляду поточного акаунта (на сторінках «Налаштування» та «Акаунт»).
import React from 'react';
import { applyScale } from '../lib/session';
import { usePref } from '../ui';
import Select from './Select';

function Choice<T>({ label, pref, initial, options, after }: { label: string; pref: string; initial: T; options: [T, string][]; after?: () => void }) {
  const [value, set] = usePref<T>(pref, initial);
  return (
    <label className="field">
      <span>{label}</span>
      <Select aria-label={label} value={JSON.stringify(value)} onChange={(e) => { set(JSON.parse(e.target.value)); after?.(); }}>
        {options.map(([v, t]) => <option key={t} value={JSON.stringify(v)}>{t}</option>)}
      </Select>
    </label>
  );
}

export default function Appearance() {
  return (
    <div className="form">
      <Choice label="Тема" pref="theme" initial="dark" options={[['dark', 'темна'], ['parchment', 'пергаментна']]} />
      <Choice label="Анімація запуску" pref="intro" initial={true} options={[[true, 'увімкнена'], [false, 'вимкнена']]} />
      <Choice label="Масштаб інтерфейсу" pref="ui-scale" initial={1} after={applyScale} options={[[0.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']]} />
      <Choice label="Хронологія держави" pref="dir" initial="v" options={[['v', 'вертикальна'], ['h', 'горизонтальна']]} />
      <Choice label="Атлас часу" pref="atlas-dir" initial="h" options={[['h', 'горизонтальний'], ['v', 'вертикальний']]} />
      <Choice label="Сімейні дерева: фон" pref="tree-light" initial={true} options={[[true, 'пергамент'], [false, 'темний']]} />
      <Choice label="Портрети в деревах" pref="tree-portraits" initial={true} options={[[true, 'показувати'], [false, 'сховати']]} />
    </div>
  );
}
