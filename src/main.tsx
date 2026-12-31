import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/alegreya/400.css';
import '@fontsource/alegreya/400-italic.css';
import '@fontsource/alegreya/500.css';
import '@fontsource/alegreya/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/alegreya-sc/400.css';
import '@fontsource/alegreya-sc/500.css';
import '@fontsource/cormorant-sc/500.css';
import '@fontsource/cormorant-sc/600.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/exo-2/300.css';
import '@fontsource/exo-2/500.css';
import '@fontsource/exo-2/600.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/700.css';
import './styles.css';
import App from './app';
import { flush, onChange, status, loadAttachment, list, canEdit, onDenied } from './lib/store';
import { startAutoSync } from './lib/sync';
import { startKeeper } from './lib/online/keeper';
import { installPresence } from './lib/doing';
import { backend } from './lib/backend';
import { KIN_KINDS } from './lib/model';
import { applyScale, start, session } from './lib/session';
import { autoCheck } from './lib/updater';
import { confirmBox, toast, go } from './ui';
import { bootLook, introWanted } from './lib/look';
import { showIntro, endIntro } from './lib/intro';
import { getPref, setPref, prefsLoaded } from './lib/prefs';
import { installMotion, introAllowed, systemReduced } from './lib/motion';
import { installSounds, setAway, hush } from './lib/sounds';
import { installFeedback } from './lib/feedback';
import { installWindow } from './lib/window';

async function main() {
  bootLook();
  installMotion();
  installSounds();
  installFeedback();
  installWindow();
  showIntro(introWanted());
  createRoot(document.getElementById('root')!).render(<App />);
  onDenied(() => toast('У цьому всесвіті у вас доступ лише для перегляду.'));
  await start();
  // Вибір акаунта, що увійшов, важливіший за запам’ятований з минулого разу; помилку запуску не ховаємо.
  if (session.phase === 'error' || (prefsLoaded() && !(getPref('intro', true) && introAllowed()))) endIntro();

  if (session.phase === 'ready') {
    if (canEdit()) startAutoSync();
    // Портрети підвантажуються в міру появи персонажів.
    const portraits = () => KIN_KINDS.forEach((k) => list(k).forEach((c) => void loadAttachment(c.portraitId)));
    portraits();
    onChange(portraits);
  }
  // Анімації поважають системне налаштування, але про це варто один раз сказати: інакше здається, що вони зламані.
  if ((session.phase === 'ready' || session.phase === 'menu') && systemReduced() && getPref('motion', '') === '' && !getPref('motion-asked', false)) {
    setPref('motion-asked', true);
    toast('У Windows вимкнено «Ефекти анімації», тому програма теж не показує рухів.', { label: 'Увімкнути в програмі', run: () => setPref('motion', 'on') });
  }

  if (session.phase === 'ready' || session.phase === 'menu') { startKeeper(applyScale); if (backend.native) installPresence(); }

  // Тиха перевірка оновлень: лише повідомлення, без завантаження.
  if (backend.native) {
    setTimeout(() => void autoCheck((v) => toast(`Доступна нова версія ${v}`, session.phase === 'ready' || session.phase === 'menu' ? { label: 'Переглянути', run: () => go('updates') } : undefined)).catch(() => {}), 4000);
  }

  // Перед закриттям вікна дописуємо все незбережене.
  if (backend.native) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    await win.onCloseRequested(async (event) => {
      event.preventDefault();
      await flush();
      if (status.error && !(await confirmBox({ title: 'Зміни не записані', text: `${status.error} Якщо закрити зараз, останні правки буде втрачено.`, ok: 'Закрити попри це' }))) return;
      await hush();
      await win.destroy();
    });
    // Згорнуте вікно не завжди повідомляє сторінці, що його не видно, тож питаємо саме вікно.
    await win.onResized(() => void win.isMinimized().then((min) => setAway(min || document.visibilityState === 'hidden')).catch(() => {}));
  }
  window.addEventListener('beforeunload', () => void flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
}
void main();
