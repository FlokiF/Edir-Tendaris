// На повному екрані рамки вікна немає, тож згорнути, вийти з нього й закрити програму можна тут.
import React, { useSyncExternalStore } from 'react';
import { close, isFull, minimize, onWindow, toggleFull } from '../lib/window';
import Icon from './Icon';

export default function WindowButtons() {
  if (!useSyncExternalStore(onWindow, isFull)) return null;
  return (
    <div className="window-buttons" role="group" aria-label="Вікно">
      <button aria-label="Згорнути" title="Згорнути" onClick={() => void minimize()}><Icon name="minus" size={16} /></button>
      <button aria-label="Вийти з повного екрана" title="Звичайне вікно (F11)" onClick={() => void toggleFull()}><Icon name="unfull" size={15} /></button>
      <button className="shut" aria-label="Закрити програму" title="Закрити" onClick={() => void close()}><Icon name="close" size={16} /></button>
    </div>
  );
}
