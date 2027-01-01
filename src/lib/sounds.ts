// Єдине місце, де програма щось відтворює. Решта коду лише каже play('…') або кличе ambient.
import { getPref, setPref, onPrefs, prefsLoaded } from './prefs';
import { PENS, SOUNDS, render, type Cue, type Group, type PenKind, type Sound, type SoundName } from './synth';
import { buildAmbient, type Ambient } from './ambient';
import type { Area, Scene } from './sections';
import { TECH, renderTech } from './synthTech';
import { AMETHYST, amethyst, kitOf, type Kit } from './theme';

export { PENS, SOUNDS, type Cue, type Group, type PenKind, type SoundName };
export const pen = () => getPref<PenKind>('snd-pen', 'quill');
/** Чим зараз «пишемо»: перо або клавіші — і з якого набору решта звуків. */
const voice = () => (kitOf() === 'tech' ? `tech:${amethyst('am-keys')}` : `classic:${pen()}`);
let inked = '', kit: Kit = 'classic';
export const labelOf = (name: SoundName) => (kitOf() === 'tech' && TECH[name].label) || SOUNDS[name].label;
const lengthOf = (name: SoundName) => (kitOf() === 'tech' ? TECH[name].length : SOUNDS[name].length);
/** Гучність теми діє поверх загальної. */
const loud = () => curve(getPref('snd-volume', DEFAULT_VOLUME)) * 3.2 * (kitOf() === 'tech' ? curve(amethyst('am-volume')) / 0.64 : 1);
export const GROUP_PREF: Record<Group, string> = { buttons: 'snd-buttons', interface: 'snd-interface', saves: 'snd-saves', politics: 'snd-politics', game: 'snd-game', typing: 'snd-typing', erasing: 'snd-erasing' };
export const VOLUME_PREF: Record<Group, string> = { buttons: 'snd-vol-buttons', interface: 'snd-vol-interface', saves: 'snd-vol-saves', politics: 'snd-vol-politics', game: 'snd-vol-game', typing: 'snd-vol-typing', erasing: 'snd-vol-erasing' };
export const DEFAULT_GROUP_VOLUME: Record<Group, number> = { buttons: 0.8, interface: 0.8, saves: 0.8, politics: 0.8, game: 0.8, typing: 0.6, erasing: 0.6 };
const GROUPS = Object.keys(GROUP_PREF) as Group[];
/** Хто вимкнув звук набору до появи стирання, не почує й стирання, поки сам його не ввімкне. */
export const groupOn = (g: Group): boolean => getPref(GROUP_PREF[g], g === 'erasing' ? getPref(GROUP_PREF.typing, true) : true);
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
    master.gain.value = loud();
    master.connect(ctx.destination);
    for (const g of GROUPS) { const node = ctx.createGain(); node.gain.value = curve(groupVolume(g)) / 0.64; node.connect(master); groups.set(g, node); }
  }
  clearTimeout(idle);
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx;
}
function rest() {
  clearTimeout(idle);
  idle = setTimeout(() => { if (ctx && !playing && !ambient) void ctx.suspend().catch(() => {}); }, 20000);
}

/** Категорії політичних звуків, які людина вимкнула. */
export const CUES: [Cue, string][] = [['war', 'Війна й мир'], ['ally', 'Союзи'], ['trade', 'Торгівля'], ['vassal', 'Васальний статус'], ['treaty', 'Угоди'], ['influence', 'Ставлення знаті']];
export const cueOff = (): Cue[] => getPref<Cue[]>('snd-politics-off', []);
export function allowed(name: SoundName): boolean {
  const { cue } = SOUNDS[name] as Sound;
  if (cue && cueOff().includes(cue)) return false;
  return prefsLoaded() && getPref('snd', true) && groupOn(SOUNDS[name].group) && getPref('snd-volume', DEFAULT_VOLUME) > 0 && groupVolume(SOUNDS[name].group) > 0;
}

function bufferOf(name: SoundName, c: AudioContext): AudioBuffer {
  // Інша тема — інший набір; інше перо чи клавіші — лише звуки письма.
  const now = voice();
  if (inked !== now) { const next = kitOf(); for (const n of [...buffers.keys()]) if (next !== kit || SOUNDS[n].group === 'typing') buffers.delete(n); inked = now; kit = next; }
  let buffer = buffers.get(name);
  if (!buffer) {
    const data = kit === 'tech' ? renderTech(name, c.sampleRate, amethyst('am-keys')) : render(name, c.sampleRate, pen());
    buffer = c.createBuffer(1, data.length, c.sampleRate);
    buffer.getChannelData(0).set(data);
    buffers.set(name, buffer);
  }
  return buffer;
}
interface Voice { stop(seconds: number): void }
function sound(name: SoundName, rate = 1, gain = 1): Voice | null {
  const c = audio();
  if (!c || !master) return null;
  const buffer = bufferOf(name, c);
  const source = c.createBufferSource(), level = c.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  level.gain.value = gain;
  source.connect(level).connect(groups.get(SOUNDS[name].group)!);
  playing++;
  source.onended = () => { source.disconnect(); level.disconnect(); playing--; if (!playing) rest(); };
  // Щойно розбуджений пристрій ковтає перші миті звуку, тому даємо йому прокинутися.
  if (c.state === 'running') source.start();
  else void c.resume().catch(() => {}).then(() => { try { source.start(c.currentTime + 0.06); } catch { /* вікно вже закривається */ } });
  document.dispatchEvent(new CustomEvent('edir-sound', { detail: name }));
  return { stop: (seconds) => { level.gain.setTargetAtTime(0, c.currentTime, seconds / 3); } };
}

let queued: SoundName | null = null;
/** Одна дія — один звук: якщо клацання відкрило вікно чи створило запис, чути лише головне. */
export function play(name: SoundName) {
  if (!allowed(name) || document.visibilityState === 'hidden') return;
  if (queued) { if (SOUNDS[name].rank > SOUNDS[queued].rank) queued = name; return; }
  queued = name;
  setTimeout(() => { const next = queued; queued = null; if (next && allowed(next)) sound(next); }, 28);
}
/* ---------- Перо й стирання ---------- */
export type Hand = 'write' | 'erase';
/** Що саме пише рука: літеру, проміжок, розділовий знак, новий рядок (або вставлений блок). */
export type Mark = 'letter' | 'space' | 'dot' | 'line';
const LETTERS: SoundName[] = ['quill1', 'quill2', 'quill3', 'quill4', 'quill5', 'quill6', 'quill7', 'quill8', 'quill9'];
const MARKS: Record<Exclude<Mark, 'letter'>, SoundName> = { space: 'quillSpace', dot: 'quillDot', line: 'quillLine' };
const ERASE: SoundName[] = ['erase1', 'erase2', 'erase3'];
type Start = (name: SoundName, rate: number, gain: number) => Voice | null;
/**
 * Рука одна: пише або стирає. Кожна літера — окрема завершена риска, і нова м’яко гасить хвіст попередньої,
 * тож шум не накопичується. Що швидше людина пише, то легша рука: гучність тримається рівною.
 * Стирання — довший рух, який натискання лише підтримують.
 */
export class Scribe {
  private doing: Hand | null = null;
  private until = -Infinity;
  private last: SoundName[] = [];
  private pressed = -Infinity;
  private pace = 260;
  private wordStart = true;
  private voice: Voice | null = null;
  constructor(private start: Start, private random = Math.random) {}
  /** Повертає назву звуку або null, якщо його не потрібно. now — у мілісекундах. */
  move(hand: Hand, now: number, mark: Mark = 'letter'): SoundName | null { return hand === 'write' ? this.write(now, mark) : this.erase(now); }

  private pick(pool: SoundName[], memory: number): SoundName {
    const fresh = pool.filter((n) => !this.last.includes(n)), name = fresh[Math.floor(this.random() * fresh.length)];
    this.last = [name, ...this.last].slice(0, memory);
    return name;
  }
  private write(now: number, mark: Mark): SoundName | null {
    const gap = now - this.pressed;
    // Утримана клавіша й два пальці майже разом: рука не встигла б зробити ще одну риску.
    if (this.doing === 'write' && gap < 62) return null;
    this.pace += (Math.min(260, gap) - this.pace) * 0.35;
    if (gap > 700) this.pace = 260;
    this.voice?.stop(this.doing === 'write' ? 0.045 : 0.12);
    const name = mark === 'letter' ? this.pick(LETTERS, 4) : MARKS[mark];
    // 0 — повільно, 1 — дуже швидко.
    const haste = Math.min(1, Math.max(0, (240 - this.pace) / 160));
    const accent = mark === 'letter' && (this.wordStart || gap > 420) ? 1.12 : 1;
    this.voice = this.start(name, 0.94 + this.random() * 0.12 + haste * 0.04, (1 - 0.42 * haste) * accent * (0.84 + this.random() * 0.26));
    this.wordStart = mark !== 'letter';
    this.doing = 'write'; this.pressed = now; this.until = now + lengthOf(name) * 1000;
    return name;
  }
  private erase(now: number): SoundName | null {
    const same = this.doing === 'erase';
    if (same && now < this.until) return null;
    if (!same && now < this.until) this.voice?.stop(0.12);
    const name = this.pick(ERASE, 1), rate = 0.94 + this.random() * 0.12;
    this.doing = 'erase'; this.wordStart = true;
    this.until = now + (lengthOf(name) / rate) * 1000 - 170 + this.random() * 150;
    this.voice = this.start(name, rate, 1);
    return name;
  }
}
// Після події введення: набір ніколи не чекає на звук.
const later: Start = (name, rate, gain) => { const box: { v: Voice | null } = { v: null }; setTimeout(() => { box.v = sound(name, rate, gain); }, 0); return { stop: (s) => box.v?.stop(s) }; };
const scribe = new Scribe(later);
export function hand(what: Hand, mark: Mark = 'letter', now = performance.now()) {
  if (!allowed(what === 'write' ? 'quill1' : 'erase1') || document.visibilityState === 'hidden') return;
  scribe.move(what, now, mark);
}
/** Як звучить справжній набір: одна літера, кілька слів спокійно, речення швидко. Проміжки в мілісекундах. */
export const REHEARSAL: [number, Mark][] = [[0, 'letter'], [900, 'letter'],
  ...[190, 170, 210, 180].map((g): [number, Mark] => [g, 'letter']), [200, 'space'], ...[240, 165, 185, 200, 170].map((g): [number, Mark] => [g, 'letter']), [190, 'dot'], [420, 'line'],
  ...[300, 95, 88, 104, 92, 110].map((g): [number, Mark] => [g, 'letter']), [90, 'space'], ...[100, 84, 96, 90, 86, 102, 94].map((g): [number, Mark] => [g, 'letter']), [92, 'space'], ...[98, 88, 92, 86].map((g): [number, Mark] => [g, 'letter']), [120, 'dot']];
let rehearsal: ReturnType<typeof setTimeout>[] = [];
export function previewTyping() {
  if (!(getPref('snd-volume', DEFAULT_VOLUME) > 0)) return;
  rehearsal.forEach(clearTimeout);
  const s = new Scribe(sound);
  let at = 60;
  audio();
  rehearsal = REHEARSAL.map(([gap, mark]) => { at += gap; const t = at; return setTimeout(() => s.move('write', t, mark), t); });
}
/** Поле з текстом отримало фокус: розбудити звук заздалегідь, щоб перший штрих не втратив початку. */
export function wakeForTyping() {
  if (!allowed('quill1') && !allowed('erase1')) return;
  audio(); rest();
  // Риски малюються наперед, поки людина ще не пише: перша літера не чекає на обчислення.
  if (!inkwell) inkwell = setTimeout(() => { inkwell = undefined; if (ctx) for (const n of [...LETTERS, ...Object.values(MARKS)]) bufferOf(n, ctx); }, 30);
}
let inkwell: ReturnType<typeof setTimeout> | undefined;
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
  // Аметистова тема має власний фон на всі розділи, якщо людина не попросила «як в інших темах».
  if (kitOf() === 'tech' && amethyst('am-scene') !== 'areas') return amethyst('am-scene') as Scene | 'off';
  if (!getPref('amb-context', true)) return getPref<Scene | 'off'>('amb-scene', 'forest');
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
  const defaults: Record<string, unknown> = { snd: true, 'snd-pen': 'quill', 'snd-volume': DEFAULT_VOLUME, amb: false, 'amb-volume': DEFAULT_AMBIENT_VOLUME, 'amb-auto': true, 'amb-away': 'pause', 'amb-context': true, 'amb-scenes': {}, 'amb-scene': 'forest', 'snd-politics-off': [], 'am-volume': AMETHYST['am-volume'], 'am-keys': AMETHYST['am-keys'], 'am-scene': AMETHYST['am-scene'] };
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
      master.gain.setTargetAtTime(loud(), ctx.currentTime, 0.03);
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
