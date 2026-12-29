// Резервні копії, знімки бази, кошик та журнал змін.
import React, { useEffect, useState } from 'react';
import { backend, type Snapshot, type HistoryRow } from '../lib/backend';
import { backup, parseBackup, importBackup, flush, trashed, restore, purge, raw, nameOf, status, KIND_LABEL, type Entity } from '../lib/store';
import { normalize } from '../lib/model';
import { confirmBox, toast, oops } from '../ui';
import { saveFile } from '../files';
import { play } from '../lib/sounds';
import { when, ACTION_LABEL, revert } from './Extras';

const SNAP_LABEL: Record<string, string> = {
  daily: 'щоденний', manual: 'створений вами', 'before-import': 'перед імпортом', 'before-sync': 'перед синхронізацією', 'before-server': 'перед обміном із сервером',
  'before-obsidian-import': 'перед імпортом нотаток', 'before-restore': 'перед відновленням', 'before-migration': 'перед оновленням бази',
  'before-migration-1-1-0': 'стан версії 1.0.0', 'before-migration-110': 'перед виправленням ролей батьків', 'before-1-1-1': 'перед переходом на 1.1.1', 'before-1-3-0': 'перед переходом на 1.3.0', 'before-update': 'перед оновленням програми', 'before-delete': 'перед видаленням',
};
const snapLabel = (name: string) => SNAP_LABEL[name.replace(/^edir-\d+-/, '').replace(/\.db$/, '')] || name;

function title(e: Entity | undefined) {
  if (!e || e.purged) return 'видалений запис';
  const n = (id: string) => (id ? nameOf(raw(id)) : 'невідомий');
  if (e.kind === 'link') return `${e.type}: ${n(e.from)} → ${n(e.to)}`;
  if (e.kind === 'kin') return `${n(e.a)} — ${n(e.b)}`;
  if (e.kind === 'holding') return `${n(e.stateId)}: ${n(e.placeId)}`;
  if (e.kind === 'rel') return `${n(e.a)} — ${n(e.b)}${e.label ? `: ${e.label}` : ''}`;
  if (e.kind === 'possession') return `${n(e.artifactId)}: ${e.ownerId ? n(e.ownerId) : e.ownerText || 'невідомий власник'}`;
  if (e.kind === 'reign') return `${n(e.characterId)} (${n(e.dynastyId)})`;
  return nameOf(e);
}

/** Категорія налаштувань. */
export default function BackupsPage() {
  const [pending, setPending] = useState<ReturnType<typeof parseBackup> | null>(null);
  const [err, setErr] = useState('');
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const [snaps, setSnaps] = useState<Snapshot[]>([]);
  const [journal, setJournal] = useState<HistoryRow[] | null>(null);
  const reload = () => backend.snapshotList().then(setSnaps, (e) => oops(e));
  useEffect(() => { void reload(); }, []);

  const save = async () => { await saveFile(`Едір - Тендаріс ${new Date().toISOString().slice(0, 10)}.json`, await backup()); };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const r = new FileReader();
    r.onload = () => { try { setPending(parseBackup(String(r.result))); setErr(''); } catch (x) { setPending(null); setErr((x as Error).message); } };
    r.onerror = () => setErr('Не вдалося прочитати файл.');
    r.readAsText(file);
  };
  const run = async (mode: 'merge' | 'replace') => {
    if (mode === 'replace' && !(await confirmBox({ title: 'Замінити проєкт копією?', text: 'Усе, чого немає у файлі, піде в кошик. Записи з файлу набудуть стану з файлу. Перед цим буде зроблено знімок бази.', ok: 'Замінити' }))) return;
    try {
      const u = await importBackup(pending!, mode);
      setUndo(() => u);
      toast(`Оброблено записів: ${pending!.items.length}`);
      setPending(null);
      await reload();
    } catch (x) { setErr(`Не вдалося відновити: ${x}`); }
  };
  const fromSnapshot = async (s: Snapshot) => {
    if (!(await confirmBox({ title: 'Повернути проєкт до цього знімка?', text: `Стан на ${when(s.at)}. Створене пізніше піде в кошик. Поточний стан спершу збережеться окремим знімком.`, ok: 'Повернути' }))) return;
    try {
      const data = await backend.snapshotRead(s.name);
      await backend.snapshotCreate('before-restore');
      const items = data.entities.map((x) => normalize(JSON.parse(x))).filter((x) => x && !x.purged) as Entity[];
      const u = await importBackup({ items, attachments: data.attachments }, 'replace');
      setUndo(() => u);
      toast('Проєкт повернуто до знімка');
      await reload();
    } catch (x) { toast(`Не вдалося прочитати знімок: ${x}`); }
  };
  const loadJournal = async () => { await flush(); setJournal(await backend.history(null, 150)); };
  const trash = trashed();
  const count = (k: string) => pending!.items.filter((e) => e.kind === k && !e.del).length;
  return (
    <React.Fragment>
      <p className="hint">Зміни зберігаються в базу самі. Окремий файл копії потрібен, щоб перенести проєкт на інший комп’ютер або пережити поломку диска: зберігайте його деінде.</p>

      <h3>Повна копія в один файл</h3>
      <p className="hint">Усі записи, зв’язки, дати, описи, портрети, власні категорії, назва й літочислення проєкту та кошик.</p>
      <button className="btn primary" onClick={save}>Зберегти повну копію…</button>

      <h3>Відновити з файлу</h3>
      <p className="hint">Підходить копія Едір - Тендаріс або JSON із Kingdom Chronicle. «Додати» не замінює записи, які в програмі новіші за ті, що у файлі. «Замінити» повертає саме те, що у файлі.</p>
      <label className="btn filebtn">Обрати файл .json<input type="file" accept=".json,application/json" onChange={onFile} /></label>
      {err && <p className="warn" role="alert">{err}</p>}
      {pending && (
        <div className="card">
          <h4>{pending.legacy ? 'Копія Kingdom Chronicle' : 'Копія Едір - Тендаріс'}: записів {pending.items.length}</h4>
          <p className="muted">{pending.exportedAt && `Створена ${new Date(pending.exportedAt).toLocaleString('uk')}. `}Держав: {count('state')}, подій: {count('event')}, персонажів: {count('character')}, династій: {count('dynasty')}, портретів: {pending.attachments.length}.{pending.skipped ? ` Пропущено пошкоджених записів: ${pending.skipped}.` : ''}</p>
          <div className="row">
            <button className="btn primary" onClick={() => run('merge')}>Додати до проєкту</button>
            <button className="btn" onClick={() => run('replace')}>Замінити проєкт</button>
            <button className="btn ghost" onClick={() => setPending(null)}>Скасувати</button>
          </div>
        </div>
      )}
      {undo && <div className="row"><button className="btn ghost" onClick={async () => { undo(); await flush(); setUndo(null); toast('Відновлення скасовано'); }}>Скасувати останнє відновлення</button></div>}

      <h3>Знімки бази</h3>
      <p className="hint">Створюються раз на день під час запуску та перед імпортом, синхронізацією й оновленням програми. Лежать поруч із базою, тож від поломки диска не рятують.</p>
      <button className="btn" onClick={async () => { await flush(); await backend.snapshotCreate('manual'); await reload(); play('confirm'); toast('Знімок створено'); }}>Створити знімок зараз</button>
      <div className="table">
        {snaps.slice(0, 30).map((s) => (
          <div key={s.name}>
            <span>{when(s.at)} <span className="muted">— {snapLabel(s.name)}, {Math.max(1, Math.round(s.size / 1024))} КБ</span></span>
            <button className="btn small ghost" onClick={() => fromSnapshot(s)}>Відновити</button>
          </div>
        ))}
        {!snaps.length && <p className="muted">Знімків ще немає.</p>}
      </div>

      <h3>Кошик</h3>
      {!trash.length ? <p className="muted">Кошик порожній.</p> : (
        <div className="table">
          {trash.map((e) => (
            <div key={e.id}>
              <span><span className="muted">{KIND_LABEL[e.kind]}</span> {title(e)}</span>
              <span className="row">
                <button className="btn small" onClick={() => restore(e.id)}>Повернути</button>
                <button className="btn small danger ghost" onClick={async () => { if (await confirmBox({ title: 'Видалити назавжди?', text: `«${title(e)}» разом з історією вже не можна буде повернути з журналу. Зі знімка бази чи файлу копії це все ще можливо.`, ok: 'Видалити назавжди' })) purge(e.id); }}>Назавжди</button>
              </span>
            </div>
          ))}
        </div>
      )}

      <h3>Журнал змін</h3>
      {journal === null ? <button className="btn" onClick={loadJournal}>Показати журнал</button> : (
        <div className="table">
          {!journal.length && <p className="muted">Змін ще немає.</p>}
          {journal.map((r) => (
            <div key={r.seq}>
              <span>{when(r.at)} <span className="muted">— {ACTION_LABEL[r.action] || r.action}:</span> {title(raw(r.entity_id))}</span>
              {r.before && raw(r.entity_id) && !raw(r.entity_id)!.purged && <button className="btn small ghost" onClick={async () => { await revert(r); await loadJournal(); }}>Повернути попереднє</button>}
            </div>
          ))}
        </div>
      )}
      <h3>Де лежать дані</h3>
      <p className="path">{status.dataDir}</p>
    </React.Fragment>
  );
}
