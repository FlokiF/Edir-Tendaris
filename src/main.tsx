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
import './styles.css';
import App from './app';
import { flush, onChange, status, loadAttachment, list, canEdit, onDenied } from './lib/store';
import { startAutoSync } from './lib/sync';
import { backend } from './lib/backend';
import { start, session } from './lib/session';
import { autoCheck } from './lib/updater';
import { confirmBox, toast, go } from './ui';
import { bootLook, introWanted } from './lib/look';
import { showIntro, endIntro } from './lib/intro';
import { getPref, prefsLoaded } from './lib/prefs';

async function main() {
  bootLook();
  showIntro(introWanted());
  createRoot(document.getElementById('root')!).render(<App />);
  onDenied(() => toast('У цьому всесвіті у вас доступ лише для перегляду.'));
  await start();
  // Вибір акаунта, що увійшов, важливіший за запам’ятований з минулого разу; помилку запуску не ховаємо.
  if (session.phase === 'error' || (prefsLoaded() && !getPref('intro', true))) endIntro();

  if (session.phase === 'ready') {
    if (canEdit()) startAutoSync();
    // Портрети підвантажуються в міру появи персонажів.
    const portraits = () => list('character').forEach((c) => void loadAttachment(c.portraitId));
    portraits();
    onChange(portraits);
  }
  // Тиха перевірка оновлень: лише повідомлення, без завантаження.
  if (backend.native) {
    setTimeout(() => void autoCheck((v) => toast(`Доступна нова версія ${v}`, session.phase === 'ready' ? { label: 'Переглянути', run: () => go('updates') } : undefined)).catch(() => {}), 4000);
  }

  // Перед закриттям вікна дописуємо все незбережене.
  if (backend.native) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    await win.onCloseRequested(async (event) => {
      event.preventDefault();
      await flush();
      if (status.error && !(await confirmBox({ title: 'Зміни не записані', text: `${status.error} Якщо закрити зараз, останні правки буде втрачено.`, ok: 'Закрити попри це' }))) return;
      await win.destroy();
    });
  }
  window.addEventListener('beforeunload', () => void flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
}
void main();
