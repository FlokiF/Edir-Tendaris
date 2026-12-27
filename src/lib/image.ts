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

/** Зображення для тексту: до 2400 px по довшій стороні, щоб база й копії не росли без міри. */
export const INLINE_MAX_SIDE = 2400;
export const INLINE_TYPES = [...ACCEPTED, 'image/gif'];
export async function prepareInline(file: File): Promise<{ mime: string; data: string; name: string }> {
  if (!INLINE_TYPES.includes(file.type)) throw new Error('Підтримуються зображення JPEG, PNG, WebP та GIF.');
  if (file.size > 30 * 1024 * 1024) throw new Error('Зображення завелике (понад 30 МБ).');
  let url = await readDataUrl(file);
  const img = await loadImage(url);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  // GIF не перетискаємо: зникла б анімація.
  if (file.type !== 'image/gif' && (longest > INLINE_MAX_SIDE || file.size > 4 * 1024 * 1024)) {
    const k = Math.min(1, INLINE_MAX_SIDE / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const opaque = file.type === 'image/jpeg' || !canvas.width || !transparent(ctx, canvas.width, canvas.height);
    url = canvas.toDataURL(opaque ? 'image/jpeg' : 'image/png', 0.9);
  }
  const { mime, data } = splitDataUrl(url);
  const base = (file.name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[[\]|()#^\\/:*?"<>]/g, ' ').trim().slice(0, 60);
  const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  // Знімки з буфера обміну звуться однаково («image»), тож дамо їм зрозумілу назву.
  return { mime, data, name: `${!base || base === 'image' ? 'Зображення' : base}.${ext}` };
}
function transparent(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}
