// Перелік всесвітів: створити, відкрити, перейменувати, архівувати, експортувати, видалити, учасники.
import React, { useEffect, useState } from 'react';
import { backend, type Universe, type Member, type Deleted, type Role } from '../lib/backend';
import {
  session, switchUniverse, createUniverse, renameUniverse, archiveUniverse, deleteUniverse, exportText,
  importUniverse, findShared, joinShared, refreshUniverses,
} from '../lib/session';
import { parseBackup } from '../lib/store';
import type { Shared } from '../lib/sync';
import { saveFile } from '../files';
import { confirmBox, toast, oops } from '../ui';
import { when } from './Extras';
import Select from './Select';
import Fold from './Fold';
import { play } from '../lib/sounds';

/** Роль адміністратора вже розуміє база, але пропонувати її почнемо разом зі спільними всесвітами. */
const OFFERED: Role[] = ['owner', 'editor', 'viewer'];
export const ROLE_LABEL: Record<Role, string> = { owner: 'власник', admin: 'адміністратор', editor: 'редактор', viewer: 'лише перегляд' };

const fail = (e: unknown) => oops(e);
const day = () => new Date().toISOString().slice(0, 10);
const fileName = (s: string) => s.replace(/[^\p{L}\p{N} _.-]/gu, ' ').replace(/\s+/g, ' ').trim() || 'Всесвіт';
const exportFile = async (u: Universe) => {
  try { await saveFile(`${fileName(u.name)} ${day()}.json`, await exportText(u)); } catch (e) { fail(e); }
};

function Members({ u }: { u: Universe }) {
  const [list, setList] = useState<Member[]>([]);
  const [who, setWho] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const owner = u.role === 'owner';
  const load = () => backend.library.members(u.id).then(setList, fail);
  useEffect(() => { void load(); }, [u.id]);
  const run = async (f: () => Promise<void>) => { try { await f(); await refreshUniverses(); await load(); } catch (e) { fail(e); } };
  const free = session.accounts.filter((a) => !list.some((m) => m.id === a.id));
  return (
    <div className="sub-panel">
      {list.map((m) => (
        <div className="row member" key={m.id}>
          <span className="grow-x">{m.nickname}{m.id === session.account?.id && <span className="muted"> — це ви</span>}</span>
          {owner ? (
            <React.Fragment>
              <Select aria-label={`Права: ${m.nickname}`} value={m.role} onChange={(e) => void run(() => backend.library.setMember(u.id, m.id, e.target.value as Role))}>
                {[...new Set([...OFFERED, m.role])].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </Select>
              <button className="btn small ghost" onClick={() => void run(() => backend.library.removeMember(u.id, m.id))}>Прибрати</button>
            </React.Fragment>
          ) : <span className="muted">{ROLE_LABEL[m.role]}</span>}
        </div>
      ))}
      {owner && (free.length ? (
        <div className="row">
          <Select aria-label="Кого додати" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Додати учасника…</option>
            {free.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
          </Select>
          <Select aria-label="Права нового учасника" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {OFFERED.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
          <button className="btn small" disabled={!who} onClick={() => void run(async () => { await backend.library.setMember(u.id, who, role); setWho(''); })}>Додати</button>
        </div>
      ) : <p className="hint">Інших акаунтів на цьому комп’ютері немає.</p>)}
      <p className="hint">Права діють для акаунтів на цьому комп’ютері. Коли всесвіт обмінюється через хмарну папку, хто може читати й писати на інших комп’ютерах, визначають права самої папки в OneDrive чи Google Drive.</p>
    </div>
  );
}

function Card({ u }: { u: Universe }) {
  const [panel, setPanel] = useState<'' | 'rename' | 'members' | 'delete'>('');
  const [name, setName] = useState(u.name);
  const [typed, setTyped] = useState('');
  const current = u.id === session.universe?.id;
  const owner = u.role === 'owner';
  const { opened, about } = session.notes[u.id] || {};
  const toggle = (p: typeof panel) => { setPanel(panel === p ? '' : p); setName(u.name); setTyped(''); };
  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await renameUniverse(u, name); setPanel(''); } catch (x) { fail(x); }
  };
  const remove = async () => {
    try { await deleteUniverse(u, typed); play('remove'); toast(`Всесвіт «${u.name}» видалено. Повернути можна внизу цієї сторінки.`); } catch (x) { fail(x); }
  };
  return (
    <div className={`card universe ${current ? 'current' : ''}`} data-universe={u.name}>
      <div className="row">
        <span className="name">{u.name}</span>
        <span className="badge">{ROLE_LABEL[u.role]}</span>
        {current && <span className="badge on">відкритий зараз</span>}
        <span className="spacer" />
        {!current && <button className="btn primary small" onClick={() => void switchUniverse(u.id).catch(fail)}>Відкрити</button>}
      </div>
      {about && <p className="about">{about}</p>}
      {!!opened && !current && <p className="muted opened">Востаннє відкрито: {when(opened)}</p>}
      <div className="row actions">
        {owner && <button className="btn small ghost" aria-expanded={panel === 'rename'} onClick={() => toggle('rename')}>Перейменувати</button>}
        <button className="btn small ghost" aria-expanded={panel === 'members'} onClick={() => toggle('members')}>Учасники</button>
        <button className="btn small ghost" onClick={() => void exportFile(u)}>Експортувати…</button>
        {owner && <button className="btn small ghost" onClick={() => void archiveUniverse(u, true).then(() => play('remove')).catch(fail)}>В архів</button>}
        {owner && <button className="btn small ghost danger" aria-expanded={panel === 'delete'} onClick={() => toggle('delete')}>Видалити…</button>}
      </div>
      {panel === 'rename' && (
        <form className="row sub-panel" onSubmit={rename}>
          <input className="grow-x" aria-label="Нова назва всесвіту" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className="btn small" type="submit">Зберегти назву</button>
        </form>
      )}
      {panel === 'members' && <Members u={u} />}
      {panel === 'delete' && (
        <div className="sub-panel">
          <p>Перед видаленням програма сама зробить копію бази й перенесе всю теку всесвіту в «видалені». За бажанням збережіть ще й файл копії в інше місце.</p>
          <button className="btn small" onClick={() => void exportFile(u)}>Зберегти копію у файл…</button>
          <label className="field"><span>Щоб підтвердити, введіть назву: {u.name}</span><input aria-label="Назва для підтвердження" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
          <button className="btn danger" disabled={typed.trim() !== u.name} onClick={() => void remove()}>Видалити всесвіт</button>
        </div>
      )}
    </div>
  );
}

function ImportFile() {
  const [pending, setPending] = useState<{ text: string; name: string; count: number } | null>(null);
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then((text) => {
      const parsed = parseBackup(text);
      const project = parsed.items.find((x) => x.kind === 'project');
      setPending({ text, name: String(project?.name || file.name.replace(/\.json$/i, '')), count: parsed.items.length });
    }).catch((x) => fail((x as Error).message));
  };
  return (
    <React.Fragment>
      <label className="btn filebtn">Імпортувати з файлу копії…<input type="file" accept=".json,application/json" onChange={onFile} /></label>
      {pending && (
        <div className="row sub-panel">
          <span className="muted">Записів у файлі: {pending.count}</span>
          <input className="grow-x" aria-label="Назва імпортованого всесвіту" value={pending.name} onChange={(e) => setPending({ ...pending, name: e.target.value })} />
          <button className="btn primary small" onClick={() => void importUniverse(pending.name, pending.text).catch(fail)}>Створити всесвіт із файлу</button>
          <button className="btn small ghost" onClick={() => setPending(null)}>Скасувати</button>
        </div>
      )}
    </React.Fragment>
  );
}

function Join() {
  const [folder, setFolder] = useState('');
  const [found, setFound] = useState<Shared[] | null>(null);
  const look = async (path: string) => {
    setFolder(path);
    setFound(null);
    if (!path.trim()) return;
    try { setFound(await findShared(path.trim())); } catch (e) { fail(e); }
  };
  return (
    <Fold id="universes.join" className="join" summary="Підключити всесвіт зі спільної папки">
      <p className="hint">Вкажіть ту саму папку OneDrive, Google Drive чи Dropbox, куди синхронізує власник всесвіту. Тут з’явиться окрема локальна копія.</p>
      <div className="row nowrap">
        <input className="grow-x" aria-label="Спільна папка" value={folder} onChange={(e) => setFolder(e.target.value)} />
        <button className="btn" onClick={async () => { const p = await backend.pickFolder('Спільна папка'); if (p) await look(p); }}>Обрати…</button>
        <button className="btn" onClick={() => void look(folder)}>Шукати</button>
      </div>
      {found && !found.length && <p className="muted">У цій папці всесвітів Едір - Тендаріс немає.</p>}
      {found?.map((s) => {
        const mine = s.uid !== 'legacy' && session.universes.some((u) => u.uid === s.uid);
        return (
          <div className="row member" key={s.uid}>
            <span className="grow-x">{s.name}</span>
            {mine ? <span className="muted">уже підключений</span> : <button className="btn small" onClick={() => void joinShared(folder.trim(), s).catch(fail)}>Підключити</button>}
          </div>
        );
      })}
    </Fold>
  );
}

export default function UniversesPage() {
  return (
    <div className="page narrow">
      <h1>Всесвіти</h1>
      <p className="hint">Кожен всесвіт має власну базу: держави, персонажі, літочислення, копії та налаштування обміну не перетинаються.</p>
      <Shelf />
    </div>
  );
}

/** Усі всесвіти акаунта й дії з ними: у головному меню та на сторінці «Всесвіти». */
export function Shelf() {
  const [name, setName] = useState('');
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const loadDeleted = () => backend.library.deleted().then(setDeleted, () => setDeleted([]));
  useEffect(() => { void loadDeleted(); }, [session.universes.length]);
  const active = session.universes.filter((u) => !u.archived)
    .sort((a, b) => (session.notes[b.id]?.opened || 0) - (session.notes[a.id]?.opened || 0) || b.created - a.created);
  const archived = session.universes.filter((u) => u.archived);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try { play('create'); await createUniverse(name); setName(''); } catch (x) { fail(x); }
  };
  const purge = async (d: Deleted) => {
    if (!(await confirmBox({ title: `Стерти «${d.name}» остаточно?`, text: 'Базу й усі її копії буде стерто з диска. Повернути можна буде лише з файлу копії, якщо ви його зберегли.', requireWord: 'СТЕРТИ', ok: 'Стерти' }))) return;
    try { await backend.library.purge(d.folder); await loadDeleted(); } catch (e) { fail(e); }
  };
  return (
    <React.Fragment>
      {active.length > 0 && <div className="volumes">{active.map((u) => <Card key={u.id + u.name} u={u} />)}</div>}
      {!active.length && <p className="muted">У вас ще немає всесвітів. Створіть перший або підключіть наявний.</p>}
      <h3>Новий всесвіт</h3>
      <form className="row" onSubmit={create}>
        <input className="grow-x" aria-label="Назва нового всесвіту" placeholder="Назва всесвіту" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit" disabled={!name.trim()}>Створити всесвіт</button>
      </form>
      <div className="row"><ImportFile /></div>
      <Join />
      {archived.length > 0 && (
        <React.Fragment>
          <h3>Архів</h3>
          {archived.map((u) => (
            <div className="row member" key={u.id}>
              <span className="grow-x">{u.name}</span>
              <button className="btn small ghost" onClick={() => void exportFile(u)}>Експортувати…</button>
              {u.role === 'owner' && <button className="btn small" onClick={() => void archiveUniverse(u, false).catch(fail)}>Повернути з архіву</button>}
            </div>
          ))}
        </React.Fragment>
      )}
      {deleted.length > 0 && (
        <React.Fragment>
          <h3>Видалені</h3>
          {deleted.map((d) => (
            <div className="row member" key={d.folder}>
              <span className="grow-x">{d.name} <span className="muted">— {when(d.at)}</span></span>
              <button className="btn small" onClick={async () => { try { await backend.library.restore(d.folder); await refreshUniverses(); await loadDeleted(); toast('Всесвіт повернуто'); } catch (e) { fail(e); } }}>Повернути</button>
              <button className="btn small danger ghost" onClick={() => void purge(d)}>Стерти остаточно</button>
            </div>
          ))}
        </React.Fragment>
      )}
    </React.Fragment>
  );
}
