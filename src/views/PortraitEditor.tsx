// Вікно кадрування портрета. Нічого не зберігається, доки кадр не підтверджено.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Cropper from 'react-easy-crop';
import { cropImage, type Area } from '../lib/image';
import { oops, useWindow } from '../ui';

export interface CropState { rotation: number; area: Area; percent: Area }

export default function PortraitEditor({ src, initial, onSave, onCancel }: {
  src: string; initial?: CropState | null; onSave: (image: string, crop: CropState) => Promise<void>; onCancel: () => void;
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(initial?.rotation || 0);
  // Початковий кадр застосовується лише до натискання «Скинути».
  const [start, setStart] = useState(initial?.percent);
  const [area, setArea] = useState<{ percent: Area; pixels: Area } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState(0);
  const scrim = useRef<HTMLDivElement>(null);
  useWindow(scrim);
  const done = useCallback((percent: Area, pixels: Area) => setArea({ percent, pixels }), []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onCancel]);

  const turn = (d: number) => { setRotation((rotation + d + 360) % 360); setCrop({ x: 0, y: 0 }); setStart(undefined); };
  const restart = () => { setCrop({ x: 0, y: 0 }); setZoom(1); setRotation(0); setStart(undefined); setReset(reset + 1); };
  const confirm = async () => {
    if (!area) return;
    setBusy(true);
    try {
      await onSave(await cropImage(src, area.pixels, rotation), { rotation, area: area.pixels, percent: area.percent });
    } catch (e) { oops(e); setBusy(false); }
  };

  return createPortal(
    <div className="scrim portrait-scrim" ref={scrim}>
      <div className="dialog portrait-editor" role="dialog" aria-modal="true" aria-label="Кадрування портрета">
        <h3>Портрет</h3>
        <p className="hint">Перетягніть зображення мишею. Коліщатко змінює масштаб.</p>
        <div className="crop-area">
          <Cropper key={reset} image={src} crop={crop} zoom={zoom} rotation={rotation} aspect={1} minZoom={1} maxZoom={6} showGrid={false}
            onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={done} initialCroppedAreaPercentages={start} />
        </div>
        <label className="row nowrap zoom-row"><span className="muted">Масштаб</span>
          <input type="range" className="grow-x" aria-label="Масштаб зображення" min={1} max={6} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
        <div className="row">
          <button type="button" className="btn small" onClick={() => turn(-90)}>⟲ 90°</button>
          <button type="button" className="btn small" onClick={() => turn(90)}>⟳ 90°</button>
          <button type="button" className="btn small ghost" onClick={restart}>Скинути</button>
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onCancel}>Скасувати</button>
          <button type="button" className="btn primary" disabled={!area || busy} onClick={() => void confirm()}>{busy ? 'Зберігаю…' : 'Зберегти кадр'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
