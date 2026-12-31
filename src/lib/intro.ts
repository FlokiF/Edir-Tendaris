// Заставка запуску: стара книга відкривається й показує назву. Грає поверх завантаження, нічого не чекає,
// пропускається клацанням чи клавішею і не повторюється при перезавантаженні вікна (зміна акаунта чи всесвіту).
const SEEN = 'edir-intro-shown';
const DURATION = 2400;
const FADE = 320;
/** Скільки щонайбільше чекати, поки вікно стане на весь екран і намалюється. */
const SETTLE = 1200;

let overlay: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const root = document.documentElement;

/** Книга рушає, коли вікно вже видно і його розмір не міняється: інакше початок руху минув би, поки програма займає екран. */
function whenSteady(go: () => void) {
  const from = performance.now();
  let size = '', since = from, done = false;
  const start = () => { if (!done) { done = true; go(); } };
  const look = () => {
    if (done) return;
    const now = performance.now(), next = `${innerWidth}x${innerHeight}`;
    if (next !== size) { size = next; since = now; }
    if (now - since >= 90) start(); else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  setTimeout(start, SETTLE);
}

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
  // Головне меню чекало під заставкою: його книги стають на полиці лише тепер, коли їх видно.
  delete root.dataset.intro;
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
      <div class="intro-page intro-left"></div>
      <div class="intro-page intro-right">
        <span class="intro-seal"></span>
        <span class="intro-title">Едір - Тендаріс</span>
        <span class="intro-rule"></span>
      </div>
      <div class="intro-cover">
        <div class="intro-face intro-front"><span class="intro-seal"></span></div>
        <div class="intro-face intro-inside"></div>
      </div>
    </div>
    <p class="intro-hint">Клацніть, щоб пропустити</p>`;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); endIntro(); });
  window.addEventListener('keydown', onKey, true);
  document.body.append(el);
  overlay = el;
  root.dataset.intro = 'on';
  whenSteady(() => { if (overlay !== el) return; el.classList.add('playing'); timer = setTimeout(endIntro, DURATION); });
}
