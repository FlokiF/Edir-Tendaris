// Коли який звук: одне місце слухає дії в усьому вікні, тож кнопкам не треба знати про звуки.
import { play, quill } from './sounds';
import { onAct, onSaved } from './store';
import type { SoundName } from './synth';

let gesture = -Infinity;
/** Звук лише на дію людини: синхронізація, імпорт чи перенесення даних працюють мовчки. */
const byHand = () => performance.now() - gesture < 1500;

export function soundFor(target: Element): SoundName | null {
  const el = target.closest('button, summary, [role="option"], [data-click], .filebtn, input');
  if (!el || el.closest('[data-silent]') || (el as HTMLButtonElement).disabled) return null;
  // Прапорці озвучує подія change, списки — саме меню.
  if (el.matches('input, .select, .combo-arrow, .opt.none')) return null;
  if (el.matches('[role="option"]')) return 'pick';
  if (el.matches('summary')) return (el.parentElement as HTMLDetailsElement).open ? 'menuClose' : 'menuOpen';
  if (el.matches('.tabs button, .nav, .subnav button, .jumps button, .world, .settings-nav button, .indicator, .letters button')) return 'tab';
  if (el.matches('[aria-pressed], .list > button, .card, [data-click], .chip-name, .chip.solo, .rel-name, .lex, .annal')) return 'pick';
  return 'tap';
}

const editable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])'));

/** Літера, набрана рукою в довгому тексті. Вставлення, автозаміна й зміни самою програмою мовчать. */
export function typedByHand(e: Pick<InputEvent, 'isTrusted' | 'inputType' | 'data' | 'target'>): boolean {
  const t = e.target;
  if (!e.isTrusted || !(t instanceof HTMLElement) || !(t.isContentEditable || t instanceof HTMLTextAreaElement)) return false;
  if (e.inputType === 'insertText' || e.inputType === 'insertCompositionText') return (e.data ?? '').length <= 2;
  return e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak';
}

/**
 * Звук «збережено» — на завершення думки, а не на кожен автозапис: коли вийшли з поля або зробили паузу,
 * один раз на підхід до поля й не частіше, ніж раз на кілька секунд.
 */
export class SaveCue {
  private edited = 0;
  private saved = 0;
  private left = 0;
  private paused = false;
  private last = -Infinity;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private cue: () => void, private now = () => performance.now(), private pause = 4000, private gap = 3000) {}
  enter() { this.paused = false; }
  edit() { this.edited = this.now(); this.left = 0; clearTimeout(this.timer); if (!this.paused) this.timer = setTimeout(() => { if (this.done()) { this.paused = true; this.ring(); } }, this.pause); }
  leave() { clearTimeout(this.timer); if (!this.edited) return; if (this.done()) this.ring(); else this.left = this.now(); }
  save() { this.saved = this.now(); if (this.left && this.now() - this.left < 2000) this.ring(); this.left = 0; }
  private done() { return this.edited > 0 && this.saved >= this.edited; }
  private ring() {
    this.edited = 0; this.left = 0;
    if (this.now() - this.last < this.gap) return;
    this.last = this.now();
    this.cue();
  }
}

export function installFeedback() {
  const mark = () => { gesture = performance.now(); };
  window.addEventListener('pointerdown', mark, true);
  window.addEventListener('keydown', mark, true);
  window.addEventListener('click', (e) => {
    if (e.detail > 1 && !(e.target as Element).closest?.('button')) return;
    const name = e.target instanceof Element ? soundFor(e.target) : null;
    if (name) { mark(); play(name); }
  }, true);
  window.addEventListener('change', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && (t.type === 'checkbox' || t.type === 'radio')) play(t.checked ? 'on' : 'off');
  }, true);

  const cue = new SaveCue(() => play('save'));
  window.addEventListener('focusin', (e) => { if (editable(e.target)) cue.enter(); }, true);
  window.addEventListener('input', (e) => {
    if (!editable(e.target)) return;
    cue.edit();
    if (typedByHand(e as InputEvent)) quill();
  }, true);
  window.addEventListener('focusout', (e) => { if (editable(e.target)) cue.leave(); }, true);
  onSaved(() => cue.save());

  onAct((what, kind) => {
    if (!byHand()) return;
    if (what === 'remove') play('remove');
    else play(kind === 'character' ? 'createCharacter' : kind === 'state' ? 'createState' : kind === 'place' ? 'createPlace' : 'create');
  });
}
