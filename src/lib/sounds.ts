// Єдине місце, де програма щось відтворює. Решта коду лише каже play('…') або кличе ambient.
import { getPref, setPref, onPrefs, prefsLoaded } from './prefs';
import { SOUNDS, render, type Group, type SoundName } from './synth';
import { buildAmbient, type Ambient } from './ambient';
import type { Area, Scene } from './sections';

export { SOUNDS, type Group, type SoundName };
export const GROUP_PREF: Record<Group, string> = { buttons: 'snd-buttons', interface: 'snd-interface', saves: 'snd-saves', typing: 'snd-typing' };
export const VOLUME_PREF: Record<Group, string> = { buttons: 'snd-vol-buttons', interface: 'snd-vol-interface', saves: 'snd-vol-saves', typing: 'snd-vol-typing' };
export const DEFAULT_GROUP_VOLUME: Record<Group, number> = { buttons: 0.8, interface: 0.8, saves: 0.8, typing: 0.5 };
const GROUPS = Object.keys(GROUP_PREF) as Group[];
const groupVolume = (g: Group) => getPref(VOLUME_PREF[g], DEFAULT_GROUP_VOLUME[g]);
/** Яка сцена звучить у якій області програми. */
export const DEFAULT_SCENES: Record<Area, Scene | 'off'> = { menu: 'forest', realm: 'castle', trees: 'parchment', myth: 'mystic', history: 'pages', library: 'library' };
export const DEFAULT_VOLUME = 0.5;
export const DEFAULT_AMBIENT_VOLUME = 0.4;

const curve = (v: number) => { const x = Math.min(1, Math.max(0, Number(v) || 0)); return x * x; };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const groups = new Map<Group, GainNode>();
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
    for (const g of GROUPS) { const node = ctx.createGain(); node.gain.value = curve(groupVolume(g)) / 0.64; node.connect(master); groups.set(g, node); }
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
  return prefsLoaded() && getPref('snd', true) && getPref(GROUP_PREF[SOUNDS[name].group], true) && getPref('snd-volume', DEFAULT_VOLUME) > 0 && groupVolume(SOUNDS[name].group) > 0;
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
  source.connect(groups.get(SOUNDS[name].group)!);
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
const QUILLS: SoundName[] = ['quill1', 'quill2', 'quill3', 'quill4', 'quill5'];
let lastQuill = -1, quillAt = -Infinity;
/** Тихий дотик пера під час набору: не на кожну літеру, щоразу інший, поза загальною чергою звуків. */
export function quill(now = performance.now(), chance = Math.random()) {
  if (now - quillAt < 95 || (now - quillAt < 170 && chance < 0.35) || !allowed('quill1') || document.visibilityState === 'hidden') return;
  quillAt = now;
  let i = Math.floor(Math.random() * QUILLS.length);
  if (i === lastQuill) i = (i + 1) % QUILLS.length;
  lastQuill = i;
  // Після події введення: набір ніколи не чекає на звук.
  setTimeout(() => sound(QUILLS[i]), 0);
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
let previewScene: Scene = 'forest';
export function previewAmbient(scene: Scene = 'forest') {
  if (previewing && previewScene === scene) { stopPreview(); sync(); return; }
  clearTimeout(previewing);
  previewScene = scene;
  previewing = setTimeout(() => { previewing = undefined; sync(); }, 12000);
  sync();
}
export function stopPreview() { if (previewing) { clearTimeout(previewing); previewing = undefined; subs.forEach((f) => f()); } }

let area: Area = 'menu';
let areaTimer: ReturnType<typeof setTimeout> | undefined;
/** Розділ змінився. null — лишити те, що звучить (налаштування, пошук). Швидке гортання вкладок не смикає фон. */
export function setArea(next: Area | null) {
  clearTimeout(areaTimer);
  if (!next || next === area) return;
  areaTimer = setTimeout(() => { area = next; sync(); }, 450);
}
/** Початкова область, ще до запуску фону. */
export const openArea = (a: Area) => { clearTimeout(areaTimer); area = a; };
export function sceneFor(a: Area): Scene | 'off' {
  if (!getPref('amb-context', true)) return 'forest';
  return getPref<Partial<Record<Area, Scene | 'off'>>>('amb-scenes', {})[a] ?? DEFAULT_SCENES[a];
}
export const ambientScene = () => ambient?.scene ?? null;

function sync() {
  if (!prefsLoaded()) return;
  const enabled = getPref('amb', false) && !!wanted;
  if (wanted !== null && owner) flag(`${owner}:${enabled ? 'on' : 'off'}`);
  const silent = away && getPref<string>('amb-away', 'pause') === 'pause';
  const volume = curve(getPref('amb-volume', DEFAULT_AMBIENT_VOLUME));
  const scene = previewing ? previewScene : sceneFor(area);
  const should = (enabled || !!previewing) && !silent && volume > 0 && scene !== 'off';
  // Та сама сцена не перезапускається; інша — згасає під новою.
  if (ambient && (!should || ambient.scene !== scene)) {
    const old = ambient;
    ambient = null;
    void old.stop(should ? 2 : 0.9).then(rest);
  }
  if (should && !ambient) {
    const c = audio();
    if (c) ambient = buildAmbient(c, scene as Scene, volume, previewing ? 0.6 : 2.5);
  } else if (should) ambient?.volume(volume);
  document.documentElement.dataset.ambient = ambient ? 'on' : 'off';
  document.documentElement.dataset.scene = ambient?.scene ?? '';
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
  ctx = null; master = null; groups.clear(); buffers.clear();
}

/** Усі параметри звуку й атмосфери — до типових. */
export function resetSounds() {
  const defaults: Record<string, unknown> = { snd: true, 'snd-volume': DEFAULT_VOLUME, amb: false, 'amb-volume': DEFAULT_AMBIENT_VOLUME, 'amb-auto': true, 'amb-away': 'pause', 'amb-context': true, 'amb-scenes': {} };
  for (const g of GROUPS) { defaults[GROUP_PREF[g]] = true; defaults[VOLUME_PREF[g]] = DEFAULT_GROUP_VOLUME[g]; }
  stopPreview();
  for (const [k, v] of Object.entries(defaults)) setPref(k, v);
}

let installed = false;
export function installSounds() {
  if (installed) return;
  installed = true;
  onPrefs(() => {
    if (ctx && master) {
      master.gain.setTargetAtTime(curve(getPref('snd-volume', DEFAULT_VOLUME)) * 3.2, ctx.currentTime, 0.03);
      for (const [g, node] of groups) node.gain.setTargetAtTime(curve(groupVolume(g)) / 0.64, ctx.currentTime, 0.03);
    }
    sync();
  });
  document.addEventListener('visibilitychange', () => setAway(document.visibilityState === 'hidden'));
  // Якщо система не дозволила звук до першого дотику, пробуємо з ним.
  const wake = () => { if (ambient && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {}); };
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('keydown', wake, true);
}
