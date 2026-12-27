// Заставка запуску: стара книга відкривається й показує назву. Грає поверх завантаження, нічого не чекає,
// пропускається клацанням чи клавішею і не повторюється при перезавантаженні вікна (зміна акаунта чи всесвіту).
const SEEN = 'edir-intro-shown';
const DURATION = 2400;
const FADE = 320;

let overlay: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function onKey(e: KeyboardEvent) {
  // Літери не з’їдаємо: людина вже могла почати набирати нікнейм.
  if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); }
  endIntro();
}

export function endIntro() {
  if (!overlay) return;
  const el = overlay;
  overlay = null;
  clearTimeout(timer);
  window.removeEventListener('keydown', onKey, true);
  el.classList.add('leaving');
  setTimeout(() => el.remove(), FADE);
}

export function showIntro(wanted: boolean) {
  try {
    if (sessionStorage.getItem(SEEN)) return;
    sessionStorage.setItem(SEEN, '1');
  } catch { return; }
  if (!wanted) return;
  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('role', 'presentation');
  el.innerHTML = `
    <div class="intro-book" aria-hidden="true">
      <div class="intro-page left"></div>
      <div class="intro-page right">
        <span class="intro-seal"></span>
        <span class="intro-title">Едір - Тендаріс</span>
        <span class="intro-rule"></span>
      </div>
      <div class="intro-cover">
        <div class="intro-face front"><span class="intro-seal"></span></div>
        <div class="intro-face back"></div>
      </div>
    </div>
    <p class="intro-hint">Клацніть, щоб пропустити</p>`;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); endIntro(); });
  window.addEventListener('keydown', onKey, true);
  document.body.append(el);
  overlay = el;
  timer = setTimeout(endIntro, DURATION);
}
