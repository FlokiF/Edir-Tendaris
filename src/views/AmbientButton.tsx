// Швидко стишити чи повернути атмосферу. Видно лише тим, хто її ввімкнув.
import React, { useSyncExternalStore } from 'react';
import { ambientState, onAmbient, setAmbient } from '../lib/sounds';
import { usePref } from '../ui';
import Icon from './Icon';

export default function AmbientButton() {
  const state = useSyncExternalStore(onAmbient, ambientState);
  const [enabled] = usePref('amb', false);
  if (!enabled) return null;
  const on = state === 'on';
  return <button className={`ambient-btn${on ? ' on' : ''}`} aria-pressed={on} title={on ? 'Стишити атмосферу' : 'Увімкнути атмосферу'} aria-label="Фонова атмосфера" onClick={() => setAmbient(!on)}><Icon name="note" size={16} /></button>;
}
