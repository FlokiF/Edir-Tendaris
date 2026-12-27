// Акаунт: нікнейм, пароль, вихід, папка обміну, типові параметри вигляду, перенесення налаштувань.
import React, { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import { session, signOut, applyScale, refreshUniverses } from '../lib/session';
import { loadPrefs, touchPrefs } from '../lib/prefs';
import { writeSettingsFile, readSettingsFile, compareSettings } from '../lib/settingsFile';
import { saveFile } from '../files';
import { toast, oops, confirmBox, go } from '../ui';
import { play } from '../lib/sounds';
import { FolderField } from './ObsidianPage';

const fail = (e: unknown) => oops(e);

export default function AccountPage() {
  return (
    <div className="page narrow">
      <h1>Акаунт</h1>
      <Account />
      <h3>Перенесення налаштувань</h3>
      <SettingsTransfer />
      <p className="hint">Вигляд, звуки, анімації та поведінка меню — у <button className="linklike" onClick={() => go('options')}>налаштуваннях</button>.</p>
    </div>
  );
}

/** Нікнейм, вихід, пароль, папка обміну: на сторінці «Акаунт» і в налаштуваннях. */
export function Account() {
  const me = session.account!;
  const [nick, setNick] = useState(me.nickname);
  const [pass, setPass] = useState({ old: '', next: '', repeat: '' });
  const [folder, setFolder] = useState('');
  const [bound, setBound] = useState<{ name: string; folder: string }[]>([]);

  useEffect(() => {
    void backend.settings.all().then((all) => {
      const map = new Map(all);
      const read = (k: string) => { try { return String(JSON.parse(map.get(k) || '""')); } catch { return ''; } };
      setFolder(read('defaultSyncFolder'));
      setBound(session.universes.map((u) => ({ name: u.name, folder: read(`u:${u.uid}:syncFolder`) })).filter((x) => x.folder));
    });
  }, []);

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    try { session.account = await backend.auth.rename(nick); session.accounts = (await backend.auth.state()).accounts; await refreshUniverses(); play('confirm'); toast('Нікнейм змінено'); } catch (x) { fail(x); }
  };
  const password = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pass.next !== pass.repeat) return oops('Нові паролі не збігаються.');
    try { await backend.auth.changePassword(pass.old, pass.next); setPass({ old: '', next: '', repeat: '' }); play('confirm'); toast('Пароль змінено'); } catch (x) { fail(x); }
  };
  return (
    <React.Fragment>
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
    </React.Fragment>
  );
}

/** Файл з особистими налаштуваннями акаунта. */
export function SettingsTransfer() {
  const me = session.account!;
  const exportSettings = async () => {
    await saveFile(`Налаштування ${me.nickname}.json`, writeSettingsFile(me, await backend.settings.all()));
  };
  const importSettings = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then(async (text) => {
      const data = readSettingsFile(text);
      const { changed, replaced } = compareSettings(data, await backend.settings.all());
      if (!changed.length) return toast('Ці налаштування вже застосовані.');
      const foreign = data.account && data.account.id !== me.id;
      // Без підтвердження не чіпаємо чужими чи іншими значеннями те, що вже налаштовано в цьому акаунті.
      if ((foreign || replaced || !data.account) && !(await confirmBox({
        title: foreign ? `Це налаштування іншого акаунта («${data.account!.nickname}»)` : 'Замінити налаштування?',
        text: `В акаунті «${me.nickname}» зміниться параметрів: ${changed.length}, з них буде замінено наявні: ${replaced}. Інші акаунти не зміняться.`,
        ok: 'Застосувати',
      }))) return;
      for (const [k, v] of changed) await backend.settings.set(k, v);
      loadPrefs(await backend.settings.all(), session.universe?.uid || '');
      touchPrefs(changed.map(([k]) => k).filter((k) => k.startsWith('pref:')));
      applyScale();
      toast('Налаштування імпортовано. Папки обміну почнуть діяти після перезапуску програми.');
    }).catch((x) => fail(x.message || x));
  };

  return (
    <React.Fragment>
      <p className="hint">Вигляд, звуки, анімації, стан категорій і шляхи папок цього акаунта. Пароль і записи всесвітів у файл не потрапляють.</p>
      <div className="row">
        <button className="btn" onClick={() => void exportSettings().catch(fail)}>Експортувати налаштування…</button>
        <label className="btn filebtn">Імпортувати налаштування…<input type="file" accept=".json,application/json" onChange={importSettings} /></label>
      </div>
    </React.Fragment>
  );
}
