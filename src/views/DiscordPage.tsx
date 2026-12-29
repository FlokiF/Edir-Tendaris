// Discord Rich Presence: рівень, окремі дозволи й точний перегляд того, що піде в Discord.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { usePref } from '../ui';
import { activityFor, DISCORD_APP, discord, discordApp, discordVersion, LEVELS, lookAtDiscord, onDiscord, options, type Level } from '../lib/presence';
import { doing } from '../lib/doing';
import { Choice, Row, Switch } from './SettingRows';

const STATE = { off: 'Discord нічого не отримує.', waiting: '', shown: 'Discord показує вашу активність.', error: '' };
export default function DiscordPage() {
  useSyncExternalStore(onDiscord, discordVersion);
  const [level, setLevel] = usePref<Level>('discord-level', 0);
  const [last, setLast] = usePref<Level>('discord-last', 2);
  const allow = (on: boolean) => { if (on) setLevel(last || 2); else { if (level) setLast(level); setLevel(0); } };
  const [id, setId] = usePref<string>('discord-app', '');
  const [typed, setTyped] = useState(id);
  useEffect(() => { lookAtDiscord(); const t = setInterval(lookAtDiscord, 3000); return () => clearInterval(t); }, []);
  const a = activityFor(options(), doing()), app = discordApp(), good = /^\d{15,22}$/.test(typed.trim());
  const live = !!level && !!app;
  return (
    <React.Fragment>
      <p className="hint">Програма говорить із застосунком Discord на цьому комп’ютері. Заборонене тут не передається зовсім, а не просто ховається.</p>
      <Row label="Дозволити Discord Rich Presence" hint="Вимкнено — Discord не отримує нічого.">
        <input type="checkbox" role="switch" className="switch" aria-label="Дозволити Discord Rich Presence" checked={!!level} onChange={(e) => allow(e.target.checked)} />
      </Row>
      {level > 0 && <Choice<Level> label="Що показувати" hint={LEVELS.find(([l]) => l === level)?.[2]} pref="discord-level" initial={0} options={LEVELS.filter(([l]) => l).map(([l, name]) => [l, `${l} — ${name}`])} />}
      {level >= 2 && <Switch label="Поточна дія" hint="Перегляд чи робота, розділ, а на рівні 4 — поле й режим." pref="discord-action" initial={true} />}
      {level >= 3 && <Switch label="Назва всесвіту" pref="discord-universe" initial={false} />}
      {level >= 3 && <Switch label="Назва персонажа або іншого запису" pref="discord-entity" initial={false} />}
      {level >= 4 && <Switch label="Назва файлу" hint="Файл нотатки в Obsidian, якщо для цього всесвіту підключено Vault." pref="discord-file" initial={false} />}
      {level >= 1 && <Switch label="Тривалість сеансу" pref="discord-time" initial={true} />}
      {level >= 2 && <Switch label="Зображення розділу" pref="discord-image" initial={true} />}
      {level >= 1 && (
        <div className="presence" aria-label="Що побачать друзі">
          <span className="muted">Побачать друзі:</span>
          <strong>Едір - Тендаріс</strong>
          {a?.details && <span>{a.details}</span>}
          {a?.state && <span>{a.state}</span>}
          {a?.start && <span className="muted">час сеансу</span>}
        </div>
      )}
      {level >= 1 && !app && <p className="set-note">Потрібен Application ID: без нього Discord не знає, чию назву показувати. Це публічний номер, а не секрет.</p>}
      {live && <p className={`sync-state ${discord.status.state === 'shown' ? 'ok' : discord.status.state === 'error' ? 'error' : 'off'}`} role="status"><i aria-hidden="true" /> <span>{discord.status.message || STATE[discord.status.state]}</span></p>}
      {level >= 1 && (!DISCORD_APP || id) && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); setId(typed.trim()); }}>
          <label className="field grow-x"><span>Application ID</span><input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="18–19 цифр із discord.com/developers/applications" /></label>
          <button className="btn" type="submit" disabled={typed.trim() === id || (!!typed.trim() && !good)}>Зберегти</button>
        </form>
      )}
    </React.Fragment>
  );
}
