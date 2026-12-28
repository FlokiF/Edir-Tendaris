// Синхронізація та розв'язання конфліктів.
import React, { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { settings, setSetting, raw, nameOf, resolveConflict, create, flush, KIND_LABEL, SCHEMA, type Entity, type Conflict } from '../lib/store';
import { hasModules } from './Modules';
import { syncNow, syncState, SYNC_GROUPS } from '../lib/sync';
import { FolderField } from './ObsidianPage';
import { confirmBox, toast } from '../ui';
import { when } from './Extras';

const FIELD: Record<string, string> = {
  name: 'Назва', title: 'Назва', altNames: 'Інші назви', nicknames: 'Прізвища та інші імена', desc: 'Опис', notes: 'Нотатки', history: 'Історія', bio: 'Біографія',
  born: 'Народження', died: 'Смерть', origin: 'Походження', titles: 'Титули', gender: 'Стать', type: 'Тип', status: 'Статус', summary: 'Короткий опис', capital: 'Столиця (напис)', capitalId: 'Столиця',
  territory: 'Територія', start: 'Початок', end: 'Кінець', dateStart: 'Дата', dateEnd: 'Дата завершення', del: 'Кошик', purged: 'Видалення',
  memberIds: 'Представники', founderId: 'Засновник', stateIds: 'Держави', characterIds: 'Персонажі', dynastyIds: 'Династії', religions: 'Релігії', order: 'Порядок',
};
const META = new Set(['id', 'kind', 'u', 'c', 'vv']);

const fmt = (v: unknown): string => {
  if (v === undefined || v === '' || v === null) return '—';
  if (Array.isArray(v)) return v.length ? v.map(fmt).join(', ') : '—';
  if (typeof v === 'object') return Object.values(v as object).map(fmt).join(' · ');
  if (typeof v === 'string' && raw(v)) return nameOf(raw(v));
  return String(v).replace(/!\[([^\]|]*)[^\]]*\]\(att:\w+\)/g, '[зображення «$1»]');
};
type Pick = 'mine' | 'theirs' | 'both';
const canCombine = (a: unknown, b: unknown) => (typeof a === 'string' && typeof b === 'string' && !!a && !!b) || (Array.isArray(a) && Array.isArray(b));
function combine(a: any, b: any) {
  if (Array.isArray(a)) { const seen = new Set(a.map((x) => JSON.stringify(x?.id ?? x))); return [...a, ...b.filter((x: any) => !seen.has(JSON.stringify(x?.id ?? x)))]; }
  return `${a}\n\n${b}`;
}

function ConflictCard({ id, c }: { id: string; c: Conflict }) {
  const mine = raw(id)!;
  const theirs = c.remote;
  const keys = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
    .filter((k) => !META.has(k) && JSON.stringify(mine[k]) !== JSON.stringify(theirs[k]));
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const merged = (): Entity => {
    const out: Entity = { ...mine };
    for (const k of keys) {
      const p = picks[k] || 'mine';
      const v = p === 'theirs' ? theirs[k] : p === 'both' ? combine(mine[k], theirs[k]) : mine[k];
      if (v === undefined) delete out[k]; else out[k] = v;
    }
    return out;
  };
  const done = async (result: Entity) => { await resolveConflict(id, result); toast('Конфлікт розв’язано'); };
  const keepBoth = async () => {
    const field = theirs.kind === 'event' ? 'title' : 'name';
    const data: Record<string, unknown> = {};
    for (const k of Object.keys(SCHEMA[theirs.kind])) data[k] = theirs[k];
    create(theirs.kind, { ...data, [field]: `${nameOf(theirs)} (версія з «${c.from}»)` });
    await done(mine);
  };
  const copyable = !['project', 'kin', 'reign', 'link', 'holding'].includes(mine.kind) && !theirs.purged && !theirs.del;
  return (
    <div className="card conflict">
      <h4>{KIND_LABEL[mine.kind]}: {nameOf(mine.purged ? theirs : mine)}</h4>
      <p className="hint">Змінено і тут, і на «{c.from}». Ваша версія: {when(mine.u)}. Інша: {when(theirs.u)}.</p>
      {keys.map((k) => (
        <div className="conflict-row" key={k} role="radiogroup" aria-label={FIELD[k] || k}>
          <span className="lbl">{FIELD[k] || k}</span>
          {(['mine', 'theirs'] as const).map((side) => (
            <label key={side} className={(picks[k] || 'mine') === side ? 'on' : ''}>
              <input type="radio" name={`${id}-${k}`} checked={(picks[k] || 'mine') === side} onChange={() => setPicks({ ...picks, [k]: side })} />
              <span className="muted">{side === 'mine' ? 'тут' : c.from}</span>
              <span className="value">{k === 'del' ? ((side === 'mine' ? mine : theirs)[k] ? 'у кошику' : 'активний') : k === 'purged' ? ((side === 'mine' ? mine : theirs)[k] ? 'видалено' : 'є') : fmt((side === 'mine' ? mine : theirs)[k])}</span>
            </label>
          ))}
          {canCombine(mine[k], theirs[k]) && (
            <label className={picks[k] === 'both' ? 'on' : ''}><input type="radio" name={`${id}-${k}`} checked={picks[k] === 'both'} onChange={() => setPicks({ ...picks, [k]: 'both' })} /><span>об’єднати обидва</span></label>
          )}
        </div>
      ))}
      <div className="row">
        <button className="btn primary" onClick={() => done(merged())}>Зберегти вибране</button>
        <button className="btn" onClick={() => done(mine)}>Лишити все моє</button>
        <button className="btn" onClick={async () => { if (await confirmBox({ title: `Взяти версію з «${c.from}»?`, text: 'Ваша версія залишиться в історії змін.', ok: 'Взяти' })) await done({ ...theirs }); }}>Взяти все звідти</button>
        {copyable && <button className="btn ghost" onClick={keepBoth}>Зберегти обидві (копією)</button>}
      </div>
    </div>
  );
}

/** Категорія налаштувань. */
export default function SyncPage() {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(settings.deviceName);
  // Папка хмари, вказана на сторінці акаунта, пропонується й тут.
  const [cloud, setCloud] = useState('');
  useEffect(() => { void backend.settings.all().then((all) => { try { setCloud(String(JSON.parse(new Map(all).get('defaultSyncFolder') || '""'))); } catch { setCloud(''); } }); }, []);
  const conflicts = Object.entries(settings.conflicts).filter(([id]) => raw(id));
  const run = async () => { setBusy(true); await flush(); await syncNow(); setBusy(false); };
  return (
    <React.Fragment>
      <p className="hint">Головна база завжди на цьому комп’ютері, і без інтернету все працює. Для обміну з іншими пристроями вкажіть папку, яку синхронізує OneDrive, Google Drive для комп’ютера, Dropbox або мережевий диск. Програма кладе туди файл зі своїми записами, а чужі читає й зливає по записах. Файл бази туди не копіюється.</p>
      <div className="form">
        <FolderField label="Папка синхронізації" value={settings.syncFolder} onChange={(v) => void setSetting('syncFolder', v)} placeholder="C:\Users\…\OneDrive\Документи" />
        {cloud && cloud !== settings.syncFolder && <div className="field wide"><button type="button" className="btn small" onClick={() => void setSetting('syncFolder', cloud)}>Використати папку акаунта: {cloud}</button></div>}
        <div className="field wide">
          <label htmlFor="devname">Назва цього пристрою</label>
          <input id="devname" value={name} onChange={(e) => { setName(e.target.value); void setSetting('deviceName', e.target.value); }} />
        </div>
      </div>
      <h3>Що синхронізувати</h3>
      {SYNC_GROUPS.filter((g) => g.id !== 'modules' || hasModules()).map((g) => (
        <label className="check" key={g.id}>
          <input type="checkbox" checked={!settings.syncSkip.includes(g.id)} onChange={(e) => void setSetting('syncSkip', e.target.checked ? settings.syncSkip.filter((x) => x !== g.id) : [...settings.syncSkip, g.id])} /> {g.label}
        </label>
      ))}
      <label className="check"><input type="checkbox" checked={settings.syncAuto} onChange={(e) => void setSetting('syncAuto', e.target.checked)} /> синхронізувати автоматично (після запуску, після змін і кожні 3 хвилини)</label>
      <div className="row">
        <button className="btn primary" disabled={!settings.syncFolder || busy} onClick={run}>{busy ? 'Синхронізую…' : 'Синхронізувати зараз'}</button>
        <span className="muted">Остання успішна синхронізація: {settings.lastSync ? when(settings.lastSync) : 'ще не було'}</span>
      </div>
      {syncState.message && <p role="status">{syncState.message}</p>}
      {syncState.error && <p className="warn" role="alert">{syncState.error}</p>}
      <p className="hint">«Успішна» означає, що файл записано у вказану папку. Чи вже вивантажила його хмара, показує сам OneDrive або Google Drive.</p>

      <h3>Конфлікти {conflicts.length ? `(${conflicts.length})` : ''}</h3>
      {!conflicts.length && <p className="muted">Конфліктів немає. Вони з’являються, коли один запис змінили на двох пристроях до обміну.</p>}
      {conflicts.map(([id, c]) => <ConflictCard key={id + c.remote.u} id={id} c={c} />)}
      {conflicts.length > 0 && <p className="hint">Поки конфлікт не розв’язано, на кожному пристрої залишається своя версія.</p>}
    </React.Fragment>
  );
}
