// Копіювання та збереження файлів через системне вікно «Зберегти як».
import React, { useRef, useState } from 'react';
import { backend } from './lib/backend';
import { toast, oops } from './ui';
import { play } from './lib/sounds';

export async function saveFile(filename, data) {
  try {
    if (await backend.saveAs(filename, data)) { play('confirm'); toast(`Файл ${filename} збережено`); return true; }
  } catch (e) { oops(`Не вдалося зберегти файл: ${e}`); }
  return false;
}

export function ExportBox({ text, filename, copyLabel, saveLabel, onSave = /** @type {any} */ (undefined) }) {
  const ref = useRef(null);
  const [manual, setManual] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Скопійовано в буфер обміну');
    } catch (_) {
      setManual(true);
      ref.current.focus();
      ref.current.select();
      toast('Автокопіювання не спрацювало. Текст виділено: натисніть Ctrl + C.');
    }
  };
  return (
    <div className="exportbox">
      <div className="row">
        <button className="btn primary" onClick={copy}>{copyLabel}</button>
        <button className="btn" onClick={() => (onSave ? onSave() : saveFile(filename, text))}>{saveLabel}</button>
      </div>
      {manual && <p className="hint">Текст виділено, скопіюйте його сполученням Ctrl + C.</p>}
      <textarea ref={ref} readOnly value={text} rows={16} aria-label="Текст для експорту" />
    </div>
  );
}
