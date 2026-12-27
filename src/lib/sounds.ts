// Єдине місце, де програма щось відтворює. Решта коду лише каже play('…') або кличе ambient.
import { getPref, onPrefs, prefsLoaded } from './prefs';
import { SOUNDS, render, type Group, type SoundName } from './synth';
import { buildAmbient, type Ambient } from './ambient';

export { SOUNDS, type Group, type SoundName };
export const GROUP_PREF: Record<Group, string> = { buttons: 'snd-buttons', interface: 'snd-interface', saves: 'snd-saves' };
export const DEFAULT_VOLUME = 0.5;
export const DEFAULT_AMBIENT_VOLUME = 0.4;

const curve = (v: number) => { const x = Math.min(1, Math.max(0, Number(v) || 0)); return x * x; };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<SoundName, AudioBuffer>();
let playing = 0;
let idle: ReturnType<typeof setTimeout> | undefined;

/** Звукова система створюється з першим звуком і засинає, коли звучати нічому. */
function audio(): AudioContext | null {
  if (!ctx) {
    if (typeof AudioContext === 'undefined') return null;
    try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return null; }
    master = ctx.createGain();
    master.gain.value = curve(getPref('snd-volume', DEFAULT_VOLUME)) * 3.2;
    master.connect(ctx.destination);
  }
  clearTimeout(idle);
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx;
}
function rest() {
  clearTimeout(idle);
  idle = setTimeout(() => { if (ctx && !playing && !ambient) void ctx.suspend().catch(() => {}); }, 6000);
}

export function allowed(name: SoundName): boolean {
  return prefsLoaded() && getPref('snd', true) && getPref(GROUP_PREF[SOUNDS[name].group], true) && getPref('snd-volume', DEFAULT_VOLUME) > 0;
}

function sound(name: SoundName) {
  const c = audio();
  if (!c || !master) return;
  let buffer = buffers.get(name);
  if (!buffer) {
    const data = render(name, c.sampleRate);
    buffer = c.createBuffer(1, data.length, c.sampleRate);
    buffer.getChannelData(0).set(data);
    buffers.set(name, buffer);
  }
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.connect(master);
  playing++;
  source.onended = () => { source.disconnect(); playing--; if (!playing) rest(); };
  source.start();
  document.dispatchEvent(new CustomEvent('edir-sound', { detail: name }));
}

let queued: SoundName | null = null;
/** Одна дія — один звук: якщо клацання відкрило вікно чи створило запис, чути лише головне. */
export function play(name: SoundName) {
  if (!allowed(name) || document.visibilityState === 'hidden') return;
  if (queued) { if (SOUNDS[name].rank > SOUNDS[queued].rank) queued = name; return; }
  queued = name;
  setTimeout(() => { const next = queued; queued = null; if (next && allowed(next)) sound(next); }, 28);
}
/** Прослухати в налаштуваннях: працює, навіть якщо групу вимкнено. */
export function preview(name: SoundName) { if (getPref('snd-volume', DEFAULT_VOLUME) > 0) { queued = null; sound(name); } }

/* ---------- Ambient ---------- */
const FLAG = 'edir-ambient';
let ambient: Ambient | null = null;
/** Чи має атмосфера звучати в цьому сеансі. null — ще не вирішено (щойно запустилися). */
let wanted: boolean | null = null;
let previewing: ReturnType<typeof setTimeout> | undefined;
let away = false;
const subs = new Set<() => void>();
export const onAmbient = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export const ambientState = () => (previewing ? 'preview' : ambient ? 'on' : 'off');

const flag = (set?: string | null) => {
  try {
    if (set === undefined) return sessionStorage.getItem(FLAG);
    if (set === null) sessionStorage.removeItem(FLAG); else sessionStorage.setItem(FLAG, set);
  } catch { /* без пам’яті вікна просто почнемо спочатку */ }
  return null;
};

let owner = '';
/** Після входу чи перезавантаження вікна: продовжити, якщо звучало, або почати за вибором акаунта. */
export function startAmbient(account: string) {
  owner = account;
  const before = flag();
  wanted = before === `${account}:on` || (before !== `${account}:off` && getPref('amb-auto', true));
  sync();
}
export function setAmbient(on: boolean) { wanted = on; stopPreview(); sync(); }
export function previewAmbient() {
  if (previewing) { stopPreview(); sync(); return; }
  previewing = setTimeout(() => { previewing = undefined; sync(); }, 12000);
  sync();
}
export function stopPreview() { if (previewing) { clearTimeout(previewing); previewing = undefined; subs.forEach((f) => f()); } }

function sync() {
  if (!prefsLoaded()) return;
  const enabled = getPref('amb', false) && !!wanted;
  if (wanted !== null && owner) flag(`${owner}:${enabled ? 'on' : 'off'}`);
  const silent = away && getPref<string>('amb-away', 'pause') === 'pause';
  const volume = curve(getPref('amb-volume', DEFAULT_AMBIENT_VOLUME));
  const should = (enabled || !!previewing) && !silent && volume > 0;
  if (should && !ambient) {
    const c = audio();
    if (c) ambient = buildAmbient(c, volume, previewing ? 0.6 : 2.5);
  } else if (!should && ambient) {
    const old = ambient;
    ambient = null;
    void old.stop(0.9).then(rest);
  } else ambient?.volume(volume);
  document.documentElement.dataset.ambient = ambient ? 'on' : 'off';
  subs.forEach((f) => f());
}

export function setAway(next: boolean) { if (away !== next) { away = next; sync(); } }

/** Перед закриттям або перезавантаженням вікна: тихо стихнути, а не обірватися. */
export async function hush(ms = 260) {
  if (!ctx || ctx.state !== 'running') return;
  const old = ambient;
  ambient = null;
  master?.gain.setTargetAtTime(0, ctx.currentTime, ms / 4000);
  await Promise.race([old ? old.stop(ms / 1000) : new Promise((r) => setTimeout(r, playing ? ms : 0)), new Promise((r) => setTimeout(r, ms + 200))]);
  await ctx.close().catch(() => {});
  ctx = null; master = null; buffers.clear();
}

let installed = false;
export function installSounds() {
  if (installed) return;
  installed = true;
  onPrefs(() => {
    if (ctx && master) master.gain.setTargetAtTime(curve(getPref('snd-volume', DEFAULT_VOLUME)) * 3.2, ctx.currentTime, 0.03);
    sync();
  });
  document.addEventListener('visibilitychange', () => setAway(document.visibilityState === 'hidden'));
  // Якщо система не дозволила звук до першого дотику, пробуємо з ним.
  const wake = () => { if (ambient && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {}); };
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('keydown', wake, true);
}
