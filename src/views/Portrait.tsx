// Портрет у картці персонажа: вибрати файл, кадрувати, змінити кадр, прибрати.
import React, { useEffect, useState } from 'react';
import { get, patch, nameOf, addAttachment, attachmentUrl, loadAttachment, type Entity } from '../lib/store';
import { ACCEPTED, prepareOriginal, splitDataUrl } from '../lib/image';
import { toast } from '../ui';
import PortraitEditor, { type CropState } from './PortraitEditor';

interface Editing { src: string; sourceId: string; name: string; initial: CropState | null }

/** onChange — куди записати портрет, якщо c не запис бібліотеки (доповнення тримають його у своїх даних). */
export default function Portrait({ c, word = 'портрет', onChange }: { c: Entity; word?: string; onChange?: (v: { portraitId: string; portraitSourceId: string; portraitCrop: string }) => void }) {
  const put = (v: { portraitId: string; portraitSourceId: string; portraitCrop: string }) => (onChange ? onChange(v) : patch(c.id, v));
  const [edit, setEdit] = useState<Editing | null>(null);
  useEffect(() => { void loadAttachment(c.portraitId); }, [c.portraitId]);
  const url = c.portraitId ? attachmentUrl(c.portraitId) : '';

  const pick = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) return toast('Підтримуються зображення JPEG, PNG та WebP.');
    try { setEdit({ src: await prepareOriginal(file), sourceId: '', name: file.name, initial: null }); }
    catch { toast('Не вдалося прочитати зображення. Спробуйте PNG, JPEG або WebP.'); }
  };
  const recrop = async () => {
    // У портретів із версії 1.0.0 оригіналу немає: кадруємо те, що збережено.
    const sourceId = c.portraitSourceId || c.portraitId;
    await loadAttachment(sourceId);
    const src = attachmentUrl(sourceId);
    if (!src) return toast('Оригінал зображення ще не завантажений на цей комп’ютер.');
    let initial: CropState | null = null;
    try { if (c.portraitSourceId && c.portraitCrop) initial = JSON.parse(c.portraitCrop); } catch { /* почати спочатку */ }
    setEdit({ src, sourceId, name: nameOf(c), initial });
  };
  const save = async (image: string, crop: CropState) => {
    const sourceId = edit!.sourceId || await addAttachment({ ...splitDataUrl(edit!.src), name: edit!.name });
    const portraitId = await addAttachment({ ...splitDataUrl(image), name: edit!.name });
    if (onChange || get(c.id)) put({ portraitId, portraitSourceId: sourceId, portraitCrop: JSON.stringify(crop) });
    setEdit(null);
  };

  return (
    <div className="portrait-row wide">
      {url ? <img src={url} alt={`${word === 'портрет' ? 'Портрет' : 'Зображення'}: ${nameOf(c)}`} /> : <span className="portrait-empty" />}
      <label className="btn small filebtn picker-open">{c.portraitId ? `Замінити ${word}` : `Додати ${word}`}<input type="file" accept={ACCEPTED.join(',')} onChange={pick} /></label>
      {c.portraitId && <button type="button" className="btn small picker-open" onClick={() => void recrop()}>Змінити кадр</button>}
      {c.portraitId && <button type="button" className="btn small ghost picker-open" onClick={() => put({ portraitId: '', portraitSourceId: '', portraitCrop: '' })}>Прибрати</button>}
      {edit && <PortraitEditor src={edit.src} initial={edit.initial} onSave={save} onCancel={() => setEdit(null)} />}
    </div>
  );
}
