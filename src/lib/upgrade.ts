// Перше відкриття всесвіту у версії 1.1.1: копія бази, потім зіставлення текстових столиць із географією.
// Старий текст лишається; неоднозначні випадки не чіпаються.
import { backend } from './backend';
import { flush, canEdit, settings, setSetting, everything } from './store';
import { capitalMatches, setCapital } from './geo';

export async function upgrade111() {
  if (!canEdit() || settings.upgrade111) return;
  if (everything().length) await backend.snapshotCreate('before-1-1-1');
  const matches = capitalMatches();
  for (const [state, place] of matches) setCapital(state, place);
  await flush();
  await setSetting('upgrade111', { at: Date.now(), capitals: matches.length });
}
