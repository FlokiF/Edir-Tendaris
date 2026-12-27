// Обробка портретів: квадратний кадр без розтягування, поворот на 90°, мінімум повторного стискання.
export interface Area { x: number; y: number; width: number; height: number }
export const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
export const OUTPUT_MAX = 1024;
/** Оригінал зберігається без змін, доки він не надто великий. */
export const ORIGINAL_MAX_SIDE = 4096;
export const ORIGINAL_MAX_BYTES = 12 * 1024 * 1024;

export const rotatedSize = (width: number, height: number, rotation: number) => (((rotation % 180) + 180) % 180 === 90 ? { width: height, height: width } : { width, height });
/** Не збільшуємо: дрібний кадр лишається дрібним, а не розмитим. */
export const outputSide = (area: Area) => Math.max(1, Math.min(OUTPUT_MAX, Math.round(Math.min(area.width, area.height))));

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Не вдалося прочитати зображення.'));
    img.src = src;
  });
}
export function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Не вдалося прочитати файл.'));
    r.readAsDataURL(file);
  });
}
export function splitDataUrl(url: string) {
  const m = url.match(/^data:([^;,]+);base64,(.*)$/s);
  if (!m) throw new Error('Некоректні дані зображення.');
  return { mime: m[1], data: m[2] };
}

function hasTransparency(ctx: CanvasRenderingContext2D, side: number) {
  const data = ctx.getImageData(0, 0, side, side).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}
const encode = (canvas: HTMLCanvasElement, transparent: boolean) => canvas.toDataURL(transparent ? 'image/png' : 'image/jpeg', 0.92);

/** Вирізає обраний кадр (координати — у вже повернутому зображенні). */
export async function cropImage(src: string, area: Area, rotation: number): Promise<string> {
  const img = await loadImage(src);
  const box = rotatedSize(img.naturalWidth, img.naturalHeight, rotation);
  const side = outputSide(area);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(side / area.width, side / area.height);
  ctx.translate(box.width / 2 - area.x, box.height / 2 - area.y);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return encode(canvas, !/^data:image\/jpe?g/.test(src) && hasTransparency(ctx, side));
}

/** Оригінал для повторного кадрування: як є, або зменшений, якщо величезний. */
export async function prepareOriginal(file: File): Promise<string> {
  const url = await readDataUrl(file);
  const img = await loadImage(url);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  if (longest <= ORIGINAL_MAX_SIDE && file.size <= ORIGINAL_MAX_BYTES) return url;
  const k = Math.min(1, ORIGINAL_MAX_SIDE / longest);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * k);
  canvas.height = Math.round(img.naturalHeight * k);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
}
