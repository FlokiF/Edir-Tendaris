// Що зараз відкрито: для показу в Discord. Нічого не надсилає — лише збирає для src/lib/presence.ts.
import { canEdit, get, nameOf, onChange, projectName, settings } from './store';
import { CARD_KINDS } from './model';
import { onSession, session } from './session';
import { EDITING_MS, startPresence, type Doing } from './presence';

const started = Date.now();
let typed = 0, field = '';
export function doing(): Doing {
  const world = session.phase === 'ready', route = world ? location.hash.slice(1) || 'home' : 'menu';
  const e = world ? route.split('-').slice(1).map((x) => get(x)).filter((x) => x && CARD_KINDS.includes(x.kind)).at(-1) : null;
  const file = e ? Object.entries(settings.obsFiles).find(([, f]) => f.id === e.id)?.[0] : '';
  return { route, editing: Date.now() - typed < EDITING_MS, universe: world ? projectName() : '', entity: e ? nameOf(e) : '', field, file: file?.split('/').at(-1) || '', readOnly: world && !canEdit(), started };
}
export function installPresence() {
  document.addEventListener('input', (ev) => {
    const el = ev.target as HTMLElement;
    if (session.phase !== 'ready' || el.closest('.settings, .modal, [type="search"]')) return;
    typed = Date.now();
    field = el.closest('.field')?.querySelector('label')?.textContent?.trim().slice(0, 60) || '';
  }, true);
  startPresence(doing, [(f) => window.addEventListener('hashchange', () => { field = ''; typed = 0; f(); }), (f) => window.addEventListener('kc-route', f), (f) => document.addEventListener('input', f, true), (f) => void onSession(f), (f) => void onChange(f)]);
}
