// Акаунт: нікнейм, пароль, вихід, папка обміну, типові параметри вигляду, перенесення налаштувань.
import React, { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { session, signOut, applyScale, refreshUniverses } from '../lib/session';
import { getPref, setPref, loadPrefs } from '../lib/prefs';
import { saveFile } from '../files';
import { toast } from '../ui';
import { FolderField } from './ObsidianPage';

const fail = (e: unknown) => toast(String(e));
const TRANSFERABLE = /^(pref:|u:|defaultSyncFolder$)/;

function Choice({ label, pref, initial, options }: { label: string; pref: string; initial: unknown; options: [unknown, string][] }) {
  const [value, set] = useState(() => getPref(pref, initial));
  return (
    <label className="field">
      <span>{label}</span>
      <select value={JSON.stringify(value)} onChange={(e) => { const v = JSON.parse(e.target.value); set(v); setPref(pref, v); if (pref === 'ui-scale') applyScale(); }}>
        {options.map(([v, t]) => <option key={t} value={JSON.stringify(v)}>{t}</option>)}
      </select>
    </label>
  );
}

export default function AccountPage() {
  const me = session.account!;
  const [nick, setNick] = useState(me.nickname);
  const [pass, setPass] = useState({ old: '', next: '', repeat: '' });
  const [folder, setFolder] = useState('');
  const [bound, setBound] = useState<{ name: string; folder: string }[]>([]);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    void backend.settings.all().then((all) => {
      const map = new Map(all);
      const read = (k: string) => { try { return String(JSON.parse(map.get(k) || '""')); } catch { return ''; } };
      setFolder(read('defaultSyncFolder'));
      setBound(session.universes.map((u) => ({ name: u.name, folder: read(`u:${u.uid}:syncFolder`) })).filter((x) => x.folder));
    });
  }, [rev]);

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    try { session.account = await backend.auth.rename(nick); session.accounts = (await backend.auth.state()).accounts; await refreshUniverses(); toast('Нікнейм змінено'); } catch (x) { fail(x); }
  };
  const password = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pass.next !== pass.repeat) return toast('Нові паролі не збігаються.');
    try { await backend.auth.changePassword(pass.old, pass.next); setPass({ old: '', next: '', repeat: '' }); toast('Пароль змінено'); } catch (x) { fail(x); }
  };
  const exportSettings = async () => {
    const settings = Object.fromEntries((await backend.settings.all()).filter(([k]) => TRANSFERABLE.test(k)));
    await saveFile(`Налаштування ${me.nickname}.json`, JSON.stringify({ app: 'edir-tendaris-settings', version: 1, settings }, null, 1));
  };
  const importSettings = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then(async (text) => {
      const data = JSON.parse(text.replace(/^\uFEFF/, ''));
      if (data?.app !== 'edir-tendaris-settings' || typeof data.settings !== 'object') throw new Error('Це не файл налаштувань Едір - Тендаріс.');
      for (const [k, v] of Object.entries(data.settings)) if (TRANSFERABLE.test(k) && typeof v === 'string') await backend.settings.set(k, v);
      loadPrefs(await backend.settings.all(), session.universe?.uid || '');
      applyScale();
      setRev(rev + 1);
      toast('Налаштування імпортовано. Папки обміну почнуть діяти після перезапуску програми.');
    }).catch((x) => fail(x.message || x));
  };

  return (
    <div className="page narrow" key={rev}>
      <h1>Акаунт</h1>
      <form className="row" onSubmit={rename}>
        <label className="field grow-x"><span>Нікнейм</span><input value={nick} onChange={(e) => setNick(e.target.value)} /></label>
        <button className="btn" type="submit" disabled={!nick.trim() || nick === me.nickname}>Змінити нікнейм</button>
      </form>
      <p className="hint">Локальний акаунт цього комп’ютера. Входу через сервер у програмі поки немає, тому на іншому комп’ютері створіть акаунт окремо й підключіть спільну папку на сторінці «Всесвіти».</p>
      <div className="row">
        <button className="btn" onClick={() => void signOut().catch(fail)}>Вийти / змінити акаунт</button>
        <span className="muted">Акаунтів на цьому комп’ютері: {session.accounts.length}</span>
      </div>

      <h3>Змінити пароль</h3>
      <form className="form" onSubmit={password}>
        <label className="field"><span>Поточний пароль</span><input type="password" value={pass.old} onChange={(e) => setPass({ ...pass, old: e.target.value })} /></label>
        <label className="field"><span>Новий пароль</span><input type="password" value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} /></label>
        <label className="field"><span>Новий пароль ще раз</span><input type="password" value={pass.repeat} onChange={(e) => setPass({ ...pass, repeat: e.target.value })} /></label>
        <div className="field"><button className="btn" type="submit" disabled={!pass.old || !pass.next}>Змінити пароль</button></div>
      </form>

      <h3>Хмарні папки</h3>
      <p className="hint">Типова папка акаунта. Для кожного всесвіту її все одно треба підтвердити на сторінці «Синхронізація», щоб нічого не вивантажувалося без вашої згоди.</p>
      <div className="form"><FolderField label="Папка Google Drive / OneDrive" value={folder} onChange={(v) => { setFolder(v); void backend.settings.set('defaultSyncFolder', JSON.stringify(v)); }} /></div>
      {bound.map((b) => <p className="muted" key={b.name}>{b.name}: <span className="path">{b.folder}</span></p>)}

      <h3>Типові параметри вигляду</h3>
      <div className="form">
        <Choice label="Хронологія держави" pref="dir" initial="v" options={[['v', 'вертикальна'], ['h', 'горизонтальна']]} />
        <Choice label="Атлас часу" pref="atlas-dir" initial="h" options={[['h', 'горизонтальний'], ['v', 'вертикальний']]} />
        <Choice label="Сімейні дерева: фон" pref="tree-light" initial={true} options={[[true, 'пергамент'], [false, 'темний']]} />
        <Choice label="Портрети в деревах" pref="tree-portraits" initial={true} options={[[true, 'показувати'], [false, 'сховати']]} />
        <Choice label="Масштаб інтерфейсу" pref="ui-scale" initial={1} options={[[0.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']]} />
      </div>

      <h3>Перенесення налаштувань</h3>
      <p className="hint">Параметри вигляду та шляхи папок цього акаунта. Пароль і записи всесвітів у файл не потрапляють.</p>
      <div className="row">
        <button className="btn" onClick={() => void exportSettings().catch(fail)}>Експортувати налаштування…</button>
        <label className="btn filebtn">Імпортувати налаштування…<input type="file" accept=".json,application/json" onChange={importSettings} /></label>
      </div>
    </div>
  );
}
