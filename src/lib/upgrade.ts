// Перше відкриття всесвіту у версії 1.1.1: копія бази, потім зіставлення текстових столиць із географією.
// Старий текст лишається; неоднозначні випадки не чіпаються.
import { backend } from './backend';
import { flush, canEdit, settings, setSetting, everything } from './store';
import { adoptTexts, adoptRefs } from './textLinks';
import { capitalMatches, setCapital } from './geo';

export async function upgrade111() {
  if (!canEdit() || settings.upgrade111) return;
  if (everything().length) await backend.snapshotCreate('before-1-1-1');
  const matches = capitalMatches();
  for (const [state, place] of matches) setCapital(state, place);
  await flush();
  await setSetting('upgrade111', { at: Date.now(), capitals: matches.length });
}

/** Перше відкриття у 1.3.0. Дані не перетворюються, додаються лише нові види записів, але знімок «до» лишаємо. */
export async function upgrade130() {
  if (!canEdit() || settings.upgrade130) return;
  if (everything().length) await backend.snapshotCreate('before-1-3-0');
  await setSetting('upgrade130', Date.now());
}
/** Перше відкриття у 1.4.0: наявні зв'язки братів і сестер читаються як «вид не уточнено», нічого не переписуємо. */
export async function upgrade140() {
  if (!canEdit() || settings.upgrade140) return;
  if (everything().length) await backend.snapshotCreate('before-1-4-0');
  await setSetting('upgrade140', Date.now());
}
/** Перше відкриття у 1.6.0. Нові види записів лише додаються, наявні не змінюються; знімок «до» лишається назавжди. */
export async function upgrade160() {
  if (!canEdit() || settings.upgrade160) return;
  if (everything().length) await backend.snapshotCreate('before-migration-1-6-0');
  await setSetting('upgrade160', Date.now());
}
/**
 * Перше відкриття у 1.7.0: назви богів, засновників, періодів і сторін війни, вписані текстом, стають посиланнями,
 * якщо кожна однозначно відповідає одному запису. Спершу знімок. Невдача не заважає відкрити всесвіт:
 * посилання додається раніше, ніж прибирається текст, тож перерваний перехід нічого не губить і повториться наступного разу.
 */
export async function upgrade170() {
  if (!canEdit() || settings.upgrade170) return;
  try {
    if (everything().length) await backend.snapshotCreate('before-migration-1-7-0');
    const linked = adoptTexts() + adoptRefs();
    await flush();
    await setSetting('upgrade170', { at: Date.now(), linked, seen: !linked });
  } catch (e) { console.error('Перехід на 1.7.0 не завершено:', e); }
}
