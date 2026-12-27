// Стан оновлення програми. Уся робота з пакетом (завантаження, підпис, встановлення) — у Rust.
import { backend, type UpdateCheck, type UpdateInfo } from './backend';
import { settle } from './session';

export const updateState = {
  info: null as UpdateInfo | null,
  check: null as UpdateCheck | null,
  busy: '' as '' | 'check' | 'backup' | 'download' | 'install',
  progress: null as { downloaded: number; total: number | null } | null,
  error: '',
};
const subs = new Set<() => void>();
let version = 0;
export const updateVersion = () => version;
export const onUpdate = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
const emit = () => { version++; subs.forEach((f) => f()); };

export async function loadInfo() {
  updateState.info = await backend.updates.info();
  emit();
}

export async function checkNow(quiet = false) {
  if (updateState.busy) return;
  updateState.busy = 'check';
  updateState.error = '';
  emit();
  try {
    updateState.check = await backend.updates.check();
    await backend.updates.set('updateChecked', String(Date.now()));
    await loadInfo();
  } catch (e) {
    // Тиха перевірка під час запуску нікого не турбує (наприклад, немає інтернету).
    if (!quiet) updateState.error = String(e);
  }
  updateState.busy = '';
  emit();
}

export async function installNow() {
  if (updateState.busy) return;
  updateState.error = '';
  updateState.progress = null;
  try {
    await settle();
    updateState.busy = 'backup';
    emit();
    await backend.updates.install((e) => {
      if ('stage' in e) updateState.busy = e.stage;
      else updateState.progress = e;
      emit();
    });
  } catch (e) {
    updateState.error = String(e);
  }
  updateState.busy = '';
  emit();
}

/** Під час запуску: лише перевірити. Нічого не завантажується й не встановлюється без згоди. */
export async function autoCheck(found: (version: string) => void) {
  await loadInfo();
  if (!updateState.info?.auto || !updateState.info.endpoint) return;
  await checkNow(true);
  if (updateState.check?.available) found(updateState.check.version || '');
}

export async function setAuto(on: boolean) {
  await backend.updates.set('autoUpdate', String(on));
  await loadInfo();
}
export async function setEndpoint(url: string) {
  await backend.updates.set('updateEndpoint', url.trim());
  updateState.check = null;
  updateState.error = '';
  await loadInfo();
}
