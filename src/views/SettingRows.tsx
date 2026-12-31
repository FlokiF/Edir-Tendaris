// Рядки налаштувань: однаковий вигляд і поведінка в усіх категоріях.
import React from 'react';
import { usePref } from '../ui';
import Select from './Select';

export function Row({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return <div className="set-row"><div className="set-text"><span>{label}</span>{hint && <small>{hint}</small>}</div><div className="set-control">{children}</div></div>;
}
export function Choice<T>({ label, hint, pref, initial, options, after }: { label: string; hint?: React.ReactNode; pref: string; initial: T; options: [T, string][]; after?: () => void }) {
  const [value, set] = usePref<T>(pref, initial);
  return (
    <Row label={label} hint={hint}>
      <Select aria-label={label} value={JSON.stringify(value)} onChange={(e) => { set(JSON.parse(e.target.value)); after?.(); }}>
        {options.map(([v, t]) => <option key={t} value={JSON.stringify(v)}>{t}</option>)}
      </Select>
    </Row>
  );
}
export function Switch({ label, hint, pref, initial, disabled, after }: { label: string; hint?: React.ReactNode; pref: string; initial: boolean; disabled?: boolean; after?: (v: boolean) => void }) {
  const [value, set] = usePref<boolean>(pref, initial);
  return (
    <label className={`set-row${disabled ? ' dim' : ''}`}>
      <span className="set-text"><span>{label}</span>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="switch" aria-label={label} checked={value} disabled={disabled} onChange={(e) => { set(e.target.checked); after?.(e.target.checked); }} />
    </label>
  );
}
export function Volume({ label, hint, pref, initial, disabled, after }: { label: string; hint?: React.ReactNode; pref: string; initial: number; disabled?: boolean; after?: () => void }) {
  const [value, set] = usePref<number>(pref, initial);
  return (
    <Row label={label} hint={hint}>
      <input type="range" min="0" max="100" step="5" aria-label={label} value={Math.round(value * 100)} disabled={disabled}
        onChange={(e) => set(Number(e.target.value) / 100)} onPointerUp={after} onKeyUp={after} />
      <span className="num">{Math.round(value * 100)}%</span>
    </Row>
  );
}
