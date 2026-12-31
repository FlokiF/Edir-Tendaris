// Синхронізація та розв'язання конфліктів.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../lib/backend';
import { settings, setSetting, raw, nameOf, resolveConflict, create, flush, canEdit, projectName, restoreVersion, KIND_LABEL, SCHEMA, type Entity, type Conflict } from '../lib/store';
import { api, online, onOnline, onlineVersion } from '../lib/online/online';
import { detachWorld, pending, serverStatus, shareWorld, syncServer, waitingText, world } from '../lib/online/world';
import type { HistoryItem } from '../lib/online/contracts';
import { ROLE_LABEL } from '../lib/roles';
import Fold from './Fold';
import { hasModules } from './Modules';
import { syncNow, syncState, SYNC_GROUPS } from '../lib/sync';
import { FolderField } from './ObsidianPage';
import { confirmBox, go, oops, toast } from '../ui';
import { when, ACTION_LABEL } from './Extras';
import { title } from '../lib/describe';

const FIELD: Record<string, string> = {
  name: 'Назва', title: 'Назва', altNames: 'Інші назви', nicknames: 'Прізвища та інші імена', desc: 'Опис', notes: 'Нотатки', history: 'Історія', bio: 'Біографія',
  born: 'Народження', died: 'Смерть', origin: 'Походження', titles: 'Титули', gender: 'Стать', type: 'Тип', status: 'Статус', summary: 'Короткий опис', capital: 'Столиця (напис)', capitalId: 'Столиця',
  territory: 'Територія', start: 'Початок', end: 'Кінець', dateStart: 'Дата', dateEnd: 'Дата завершення', del: 'Кошик', purged: 'Видалення',
  memberIds: 'Представники', founderId: 'Засновник', stateIds: 'Держави', characterIds: 'Персонажі', dynastyIds: 'Династії', religions: 'Релігії', order: 'Порядок',
  godId: 'Божество', levelId: 'Рівень', levels: 'Рівні', form: 'Форма', bg: 'Тло', side: 'Бік', value: 'Значення', date: 'Дата', reason: 'Причина', ended: 'Завершено', a: 'Перша сторона', b: 'Друга сторона', conflictId: 'Війна чи конфлікт', founderIds: 'Засновники', founder: 'Засновник (напис)', deities: 'Божества (напис)', period: 'Період (напис)', periodId: 'Історичний період', fPeriod: 'Період заснування (напис)', fPeriodId: 'Період заснування', fFounders: 'Засновники (напис)', fFounderIds: 'Засновники', sideA: 'Одна сторона (напис)', sideB: 'Інша сторона (напис)', sideAIds: 'Одна сторона', sideBIds: 'Інша сторона', refIds: 'Пов’язані записи', rulerId: 'Правитель', portraitId: 'Зображення',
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

export function ConflictCard({ id, c }: { id: string; c: Conflict }) {
  const mine = raw(id)!;
  const theirs = c.remote;
  const keys = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
    .filter((k) => !META.has(k) && JSON.stringify(mine[k]) !== JSON.stringify(theirs[k]));
  // Поле, яке змінив лише хтось один, наперед стоїть за ним: ніхто не втратить правки, про яку не було суперечки.
  const only = (k: string): 'mine' | 'theirs' | null => { if (!c.base) return null; const was = JSON.stringify(c.base[k]); return JSON.stringify(mine[k]) === was ? 'theirs' : JSON.stringify(theirs[k]) === was ? 'mine' : null; };
  const [picks, setPicks] = useState<Record<string, Pick>>(() => Object.fromEntries(keys.filter((k) => only(k) === 'theirs').map((k) => [k, 'theirs'])));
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
  const copyable = !['project', 'kin', 'reign', 'link', 'holding', 'seat', 'bond', 'pact', 'pactlog', 'polnode', 'mood'].includes(mine.kind) && !theirs.purged && !theirs.del;
  return (
    <div className="card conflict">
      <h4>{KIND_LABEL[mine.kind]}: {title(mine.purged ? theirs : mine)}</h4>
      <p className="hint">Змінено і тут, і на «{c.from}». Ваша версія: {when(mine.u)}. Інша: {when(theirs.u)}.</p>
      {keys.map((k) => (
        <div className="conflict-row" key={k} role="radiogroup" aria-label={FIELD[k] || k}>
          <span className="lbl">{FIELD[k] || k}{only(k) && <small className="muted"> змінено лише {only(k) === 'mine' ? 'тут' : 'там'}</small>}</span>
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

/** Запасний шлях: папка, яку возить хмара. Для тих, хто не користується сервером, і як ще одна копія. */
function FolderSync() {
  const [busy, setBusy] = useState(false);
  // Папка хмари, вказана на сторінці акаунта, пропонується й тут.
  const [cloud, setCloud] = useState('');
  useEffect(() => { void backend.settings.all().then((all) => { try { setCloud(String(JSON.parse(new Map(all).get('defaultSyncFolder') || '""'))); } catch { setCloud(''); } }); }, []);
  const run = async () => { setBusy(true); await flush(); await syncNow(); setBusy(false); };
  return (
    <React.Fragment>
      <p className="hint">Програма кладе в папку файл зі своїми записами, а чужі читає й зливає по записах. Папку возить OneDrive, Google Drive для комп’ютера, Dropbox або мережевий диск. Ролей і перевірки прав тут немає: їх визначає сама папка.</p>
      <div className="form">
        <FolderField label="Папка синхронізації" value={settings.syncFolder} onChange={(v) => void setSetting('syncFolder', v)} placeholder="C:\Users\…\OneDrive\Документи" />
        {cloud && cloud !== settings.syncFolder && <div className="field wide"><button type="button" className="btn small" onClick={() => void setSetting('syncFolder', cloud)}>Використати папку акаунта: {cloud}</button></div>}
      </div>
      <h4>Що класти в папку</h4>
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
    </React.Fragment>
  );
}

/** Обмін відкритого всесвіту із сервером: стан, черга, дії. */
function WorldSync() {
  useSyncExternalStore(onOnline, onlineVersion);
  const [busy, setBusy] = useState(false);
  const s = serverStatus(), n = pending(), l = world.link;
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { oops((e as Error).message || e); } setBusy(false); };
  const share = () => run(async () => {
    if (!(await confirmBox({ title: 'Зробити всесвіт спільним?', text: `Усі записи, зображення й кошик «${projectName() || 'цього всесвіту'}» буде вивантажено на сервер ${online.address}. Бачитимуть їх лише ті, кого запросять. Локальна база лишиться головною на цьому комп’ютері.`, ok: 'Вивантажити', tone: 'primary' }))) return;
    await shareWorld();
  });
  const detach = () => run(async () => {
    if (await confirmBox({ title: 'Від’єднати від сервера?', text: n ? `${waitingText(n)}: на сервер вони не потраплять. Записи лишаться на цьому комп’ютері, на сервері нічого не зміниться.` : 'Записи лишаться на цьому комп’ютері, на сервері нічого не зміниться.', ok: 'Від’єднати' })) await detachWorld();
  });
  return (
    <React.Fragment>
      <p className={`sync-state ${s.state}`} role="status"><i aria-hidden="true" /> <span>{s.text}</span></p>
      {l ? (
        <React.Fragment>
          <dl className="facts">
            <dt>Чекають на відправлення</dt><dd>{n}</dd>
            <dt>Ваша роль на сервері</dt><dd>{ROLE_LABEL[l.role]}</dd>
            <dt>Останнє підтвердження</dt><dd>{world.confirmed ? when(world.confirmed) : 'у цьому сеансі ще не було'}</dd>
            {world.lostFiles > 0 && <React.Fragment><dt>Немає зображень</dt><dd>{world.lostFiles}: їх немає ні тут, ні на сервері</dd></React.Fragment>}
            {world.unknown > 0 && <React.Fragment><dt>Записи з новішої версії</dt><dd>{world.unknown}: оновіть програму, щоб їх побачити</dd></React.Fragment>}
          </dl>
          <div className="row">
            <button className="btn primary" disabled={busy || world.running || online.phase !== 'signed'} onClick={() => void run(syncServer)}>{world.running ? 'Синхронізую…' : 'Синхронізувати зараз'}</button>
            <button className="btn ghost" disabled={busy} onClick={() => void detach()}>Від’єднати від сервера…</button>
          </div>
        </React.Fragment>
      ) : online.phase === 'signed' ? (
        <div className="row"><button className="btn primary" disabled={busy || !canEdit()} onClick={() => void share()}>{busy ? 'Вивантажую…' : 'Зробити цей всесвіт спільним…'}</button></div>
      ) : <p className="hint">Щоб працювати над усесвітом разом, спершу увійдіть на сервер. <button className="linklike" onClick={() => go('server')}>Сервер і учасники</button></p>}
      {l && online.phase !== 'signed' && <div className="row"><button className="btn" onClick={() => go('server')}>Увійти на сервер</button></div>}
    </React.Fragment>
  );
}

/** Хто, коли й що змінив — за журналом сервера. Підряд ідучі правки одного запису однією людиною — один рядок. */
function SharedHistory() {
  const [rows, setRows] = useState<HistoryItem[]>([]), [end, setEnd] = useState(false), [err, setErr] = useState('');
  const more = async (before: number) => {
    try { const r = await api.sync.history(world.link!.uid, null, before, 100); setRows((old) => (before ? [...old, ...r] : r)); setEnd(r.length < 100); setErr(''); } catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { void more(0); }, []);
  const joined = rows.filter((r, i) => { const n = rows[i - 1]; return !(n && n.id === r.id && n.by === r.by && n.device === r.device && n.action === 'update' && r.action === 'update' && Date.parse(n.at) - Date.parse(r.at) < 600_000); });
  const back = async (r: HistoryItem) => {
    if (!(await confirmBox({ title: 'Повернути цю версію?', text: `«${r.title || KIND_LABEL[r.kind as Entity['kind']]}» стане таким, як був ${when(Date.parse(r.at))}. Нинішня версія лишиться в журналі, а зміну отримають усі учасники.`, ok: 'Повернути', tone: 'primary' }))) return;
    try { const v = await api.sync.version(world.link!.uid, r.id, r.seq); if (v && restoreVersion(JSON.stringify(v))) toast('Версію повернуто'); else oops('Цю версію вже не збережено.'); } catch (e) { oops((e as Error).message); }
  };
  return (
    <div className="shared-log">
      {err && <p className="muted">{err}</p>}
      {!err && !rows.length && <p className="muted">Змін ще немає.</p>}
      {joined.map((r) => (
        <div className="row member" key={r.seq}>
          <span className="muted">{when(Date.parse(r.at))}</span>
          <span className="grow-x">{r.by}: {ACTION_LABEL[r.action]} {(KIND_LABEL[r.kind as Entity['kind']] || r.kind).toLocaleLowerCase('uk')}{r.title ? ` «${r.title}»` : ''} <span className="muted">— {r.device}</span></span>
          {r.kept && r.action !== 'purge' && canEdit() && <button className="btn small ghost" onClick={() => void back(r)}>Повернути</button>}
        </div>
      ))}
      <div className="row"><button className="btn small" onClick={() => void more(0)}>Оновити</button>{!end && rows.length > 0 && <button className="btn small ghost" onClick={() => void more(rows.at(-1)!.seq)}>Давніші</button>}</div>
    </div>
  );
}

/** Категорія налаштувань. */
export default function SyncPage() {
  const [name, setName] = useState(settings.deviceName);
  const conflicts = Object.entries(settings.conflicts).filter(([id]) => raw(id));
  return (
    <React.Fragment>
      <p className="hint">Головна база завжди на цьому комп’ютері, і без зв’язку все працює. Правки чекають тут і самі йдуть на сервер, щойно він відповість.</p>
      <WorldSync />
      <h3>Конфлікти {conflicts.length ? `(${conflicts.length})` : ''}</h3>
      {!conflicts.length && <p className="muted">Конфліктів немає. Різні поля одного запису об’єднуються самі; сюди потрапляє лише те, де двоє змінили те саме.</p>}
      {canEdit() ? conflicts.map(([id, c]) => <ConflictCard key={id + c.remote.u} id={id} c={c} />) : conflicts.length > 0 && <p className="muted">Вирішити їх може той, хто має право редагувати.</p>}
      {conflicts.length > 0 && <p className="hint">Поки конфлікт не розв’язано, на кожному пристрої залишається своя версія.</p>}
      {world.link && online.phase === 'signed' && <Fold id="sync.history" lazy summary="Хто й що змінив"><SharedHistory /></Fold>}
      <div className="form">
        <div className="field wide">
          <label htmlFor="devname">Назва цього пристрою</label>
          <input id="devname" value={name} onChange={(e) => { setName(e.target.value); void setSetting('deviceName', e.target.value); }} />
        </div>
      </div>
      <Fold id="sync.folder" initial={!!settings.syncFolder} summary="Запасний шлях: спільна папка"><FolderSync /></Fold>
    </React.Fragment>
  );
}
