// Сервер групи: вхід, спільні всесвіти, учасники, запрошення, пристрої, а для власника — люди й копії.
// Кнопки ховаються за роллю лише для зручності: кожну дію однаково перевіряє сам сервер.
import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { backend, type EnterKind, type ServerCopy } from '../lib/backend';
import { settings, universe } from '../lib/store';
import { joinOnline, session } from '../lib/session';
import { api, enterServer, leaveServer, online, onOnline, onlineVersion, probe, refreshUser, tell } from '../lib/online/online';
import { checkOpen, keeper, pullCopy } from '../lib/online/keeper';
import { inviteLink, readInvite } from '../lib/online/invites';
import { syncServer, world } from '../lib/online/world';
import { can, canAssign, ROLE_LABEL, type Role } from '../lib/roles';
import type { Device, Invite, ServerInfo } from '../lib/online/contracts';
import { confirmBox, go, oops, toast } from '../ui';
import { saveFile } from '../files';
import Fold from './Fold';
import Select from './Select';
import { Switch } from './SettingRows';
import { when } from './Extras';

const text = (e: unknown) => String((e as Error)?.message || e);
const at = (iso: string) => when(Date.parse(iso));
const size = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} ГБ` : n > 1e6 ? `${(n / 1e6).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1000))} КБ`);
const useOnline = () => useSyncExternalStore(onOnline, onlineVersion);
/** Дані з сервера: перше читання, повторне після дії, зрозуміла помилка на місці. */
function useServer<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState('');
  const reload = useCallback(async () => { try { setData(await load()); setError(''); } catch (e) { setError(text(e)); } }, deps);
  // Поки список перед очима, він має бути свіжим: хтось міг прийняти запрошення.
  useEffect(() => { void reload(); const t = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 12_000); return () => clearInterval(t); }, [reload]);
  const act = async (f: () => Promise<unknown>, done = '') => { try { await f(); if (done) toast(done); } catch (e) { oops(text(e)); } await reload(); };
  return { data, error, reload, act };
}
const State = ({ data, error }: { data: unknown; error: string }) => (error ? <p className="muted" role="status">{error}</p> : data === null ? <p className="muted">Завантажую…</p> : null);
async function copy(value: string) { try { await navigator.clipboard.writeText(value); toast('Скопійовано'); } catch { oops('Не вдалося скопіювати. Виділіть текст і натисніть Ctrl+C.'); } }

/** Код відновлення показують один раз; далі його не знає ніхто, крім людини. */
function Recovery({ code, next, onDone }: { code: string; next?: string; onDone: () => void }) {
  return (
    <div className="set-note" role="alert">
      <p><strong>Код відновлення:</strong> <code className="secret">{code}</code></p>
      <p>Збережіть його там, де тримаєте паролі. Якщо забудете пароль, цей код — єдиний спосіб зайти без допомоги власника сервера. Більше програма його не покаже.</p>
      <div className="row">
        <button className="btn small" onClick={() => void copy(code)}>Скопіювати</button>
        <button className="btn small" onClick={() => void saveFile('Код відновлення Едір - Тендаріс.txt', `Сервер: ${online.address}\nЛогін: ${online.user?.login || ''}\nКод відновлення: ${code}\n`).catch(oops)}>Зберегти у файл…</button>
        <button className="btn small primary" onClick={onDone}>{next ? 'Код збережено, відкрити всесвіт' : 'Код збережено'}</button>
      </div>
    </div>
  );
}

/* ---------- Вхід ---------- */
type Way = EnterKind | 'recover' | 'restore';
const WAYS: Record<Way, string> = { setup: 'Налаштувати новий сервер', restore: 'Відновити з копії', login: 'Увійти', register: 'Маю запрошення', recover: 'Забули пароль?' };
/** Усесвіт, до якого щойно запросили: завантажується сам. */
interface Next { uid: string; name: string; role: Role }
const download = (n: Next) => joinOnline(n.uid, n.name, n.role).catch((e) => oops(text(e)));
function Connect({ onRecovery }: { onRecovery: (code: string, next?: Next) => void }) {
  const [address, setAddress] = useState(online.address);
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [way, setWay] = useState<Way>('login');
  const [f, setF] = useState({ login: online.user?.login || session.account?.nickname || '', password: '', repeat: '', code: '' });
  const [copies, setCopies] = useState<ServerCopy[]>([]), [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { void backend.server.copies().then((c) => { setCopies(c); setChosen(c[0]?.name || ''); }, () => {}); }, []);
  const run = async (g: () => Promise<void>) => { setBusy(true); setError(''); try { await g(); } catch (e) { setError(text(e)); } setBusy(false); };
  const [invited, setInvited] = useState('');
  const look = (where: string, code = '') => void run(async () => {
    setInfo(null); setInvited('');
    const r = await probe(where);
    setAddress(r.address); setInfo(r.info); setWay(r.info.setup ? 'setup' : code ? 'register' : 'login');
    if (code) { setF((x) => ({ ...x, code })); const p = await backend.server.preview(r.address, code); setInvited(`${p.from} запрошує вас${p.name ? ` до всесвіту «${p.name}», роль: ${ROLE_LABEL[p.role]}` : ' на сервер'}.`); }
  });
  const find = (e?: React.FormEvent) => { e?.preventDefault(); const i = readInvite(address); look(i?.address || address, i?.code); };
  // Вставлене запрошення не потребує навіть кнопки.
  const paste = (e: React.ClipboardEvent) => { const i = readInvite(e.clipboardData.getData('text')); if (i) { e.preventDefault(); setAddress(i.address); look(i.address, i.code); } };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const fresh = way !== 'login';
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fresh && way !== 'restore' && f.password !== f.repeat) { setError('Паролі не збігаються.'); return; }
    void run(async () => {
      if (way === 'restore') {
        await backend.server.copyRestore(address, f.code, chosen);
        toast('Сервер відновлено з копії. Увійдіть зі своїм паролем.');
        const r = await probe(address); setInfo(r.info); setWay('login'); setF({ ...f, code: '' });
      } else if (way === 'recover') {
        const r = await backend.server.recover(address, f.login, f.code, f.password);
        await enterServer(address, 'login', { login: f.login, password: f.password }, settings.deviceName);
        onRecovery(r.recovery);
      } else {
        const code = await enterServer(address, way, { login: f.login.trim(), password: f.password, ...(way === 'setup' ? { code: f.code } : way === 'register' ? { invite: f.code } : {}) }, settings.deviceName);
        const got = way === 'register' ? (await api.universes.list().catch(() => [])).find((x) => !x.universe.deletedAt) : undefined;
        if (code) onRecovery(code, got && { uid: got.universe.uid, name: got.universe.name, role: got.membership.role }); else toast('Ви увійшли на сервер');
        void syncServer();
      }
    });
  };
  const ways: Way[] = info?.setup ? (copies.length ? ['setup', 'restore'] : ['setup']) : ['login', 'register', 'recover'];
  return (
    <React.Fragment>
      <p className="hint">Вас запросили? Вставте сюди все повідомлення із запрошенням. Без сервера програма працює так само: усі записи лежать на цьому комп’ютері.</p>
      {online.phase === 'expired' && <p className="set-note">Сервер більше не приймає збережений вхід{online.user ? ` «${online.user.login}»` : ''}. Увійдіть знову: записи й черга змін на місці. <button className="linklike" onClick={() => void leaveServer().catch(oops)}>Забути цей сервер</button></p>}
      <form className="row" onSubmit={find}>
        <label className="field grow-x"><span>Запрошення або адреса сервера</span><input value={address} onPaste={paste} onChange={(e) => { setAddress(e.target.value); setInfo(null); }} placeholder="https://…ts.net:8443#XXXX-XXXX-…" spellCheck={false} data-silent /></label>
        <button className="btn" type="submit" disabled={busy || !address.trim()}>{busy && !info ? 'Шукаю…' : 'Знайти сервер'}</button>
      </form>
      {error && <p className="warn" role="alert">{error}</p>}
      {info && (
        <form className="form" onSubmit={submit} data-silent>
          <div className="field wide">
            <p className="muted">{info.setup ? 'Сервер знайдено, він ще порожній: перший, хто введе код налаштування з журналу HomeDroid, стане його власником.' : invited || 'Сервер знайдено.'}</p>
            {!(invited && way === 'register') && <div className="row" role="tablist" aria-label="Спосіб входу">{ways.map((w) => <button key={w} type="button" role="tab" className="chip toggle" aria-selected={way === w} aria-pressed={way === w} onClick={() => { setWay(w); setError(''); }}>{WAYS[w]}</button>)}</div>}
            {invited && way === 'register' && <button type="button" className="linklike" onClick={() => setInvited('')}>У мене вже є акаунт на цьому сервері</button>}
          </div>
          {fresh && !(invited && way === 'register') && <label className="field"><span>{way === 'setup' || way === 'restore' ? 'Код налаштування' : way === 'register' ? 'Код запрошення' : 'Код відновлення або код від власника'}</span><input value={f.code} onChange={set('code')} autoComplete="off" spellCheck={false} /></label>}
          {way === 'restore' ? (
            <label className="field"><span>Копія на цьому комп’ютері</span><Select aria-label="Копія на цьому комп’ютері" value={chosen} onChange={(e) => setChosen(e.target.value)}>{copies.map((c) => <option key={c.name} value={c.name}>{copyLabel(c.name)}, {size(c.size)}</option>)}</Select></label>
          ) : (
            <React.Fragment>
              <label className="field"><span>Логін на сервері</span><input value={f.login} onChange={set('login')} autoComplete="username" spellCheck={false} /></label>
              <label className="field"><span>{fresh ? 'Новий пароль (від 10 знаків)' : 'Пароль'}</span><input type="password" value={f.password} onChange={set('password')} autoComplete={fresh ? 'new-password' : 'current-password'} /></label>
              {fresh && <label className="field"><span>Пароль ще раз</span><input type="password" value={f.repeat} onChange={set('repeat')} autoComplete="new-password" /></label>}
            </React.Fragment>
          )}
          <div className="field"><button className="btn primary" type="submit" disabled={busy || (fresh && !f.code.trim()) || (way !== 'restore' && (!f.login.trim() || !f.password))}>{busy ? 'Зачекайте…' : way === 'restore' ? 'Відновити сервер' : way === 'setup' ? 'Стати власником сервера' : way === 'register' ? 'Приєднатися' : way === 'recover' ? 'Змінити пароль і увійти' : 'Увійти'}</button></div>
          {way === 'recover' && <p className="hint">Немає коду? Власник сервера може видати одноразовий код на добу: розділ «Люди на сервері». Нового пароля він не побачить.</p>}
        </form>
      )}
    </React.Fragment>
  );
}
const copyLabel = (name: string) => { const ms = Number(/^edir-server-(\d+)-/.exec(name)?.[1]); return ms ? when(ms) : name; };

/* ---------- Всесвіти ---------- */
function Worlds() {
  const { data, error, reload, act } = useServer(() => api.universes.list(), [world.link?.uid]);
  const [code, setCode] = useState('');
  const here = (uid: string) => session.universes.find((u) => { const n = session.notes[u.id]?.online; return (n && n.uid === uid && n.server === online.serverId) || (u.id === session.universe?.id && world.link?.uid === uid); });
  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const given = readInvite(code)?.code || code, p = await api.invites.preview(given);
      if (!(await confirmBox({ title: `Приєднатися до «${p.name || 'всесвіту'}»?`, text: `Запрошує ${p.from}. Ваша роль: ${ROLE_LABEL[p.role]}.`, ok: 'Приєднатися', tone: 'primary' }))) return;
      await api.invites.accept(given); setCode(''); toast('Доступ отримано'); await reload();
      if (p.universe && !here(p.universe)) await download({ uid: p.universe, name: p.name || 'Всесвіт', role: p.role });
    } catch (x) { oops(text(x)); }
  };
  return (
    <React.Fragment>
      <State data={data} error={error} />
      {data?.length === 0 && <p className="muted">Спільних усесвітів поки немає. Відкрийте свій усесвіт і зробіть його спільним у категорії «Синхронізація» або прийміть запрошення.</p>}
      {data?.map(({ universe: u, membership: m, members }) => {
        const local = here(u.uid);
        return (
          <div className="row member" key={u.uid}>
            <span className="grow-x">{u.name} <span className="muted">— {ROLE_LABEL[m.role]}, учасників: {members}{u.deletedAt ? `, у кошику сервера з ${at(u.deletedAt)}` : ''}</span></span>
            {u.deletedAt ? <button className="btn small" onClick={() => void act(() => api.universes.restore(u.uid), 'Всесвіт повернуто')}>Повернути</button> : (
              <React.Fragment>
                {local ? <span className="muted">{local.id === session.universe?.id ? 'відкритий зараз' : 'є на цьому комп’ютері'}</span>
                  : <button className="btn small primary" onClick={() => void download({ uid: u.uid, name: u.name, role: m.role })}>Завантажити сюди</button>}
                {m.role === 'owner'
                  ? <button className="btn small ghost danger" onClick={async () => { if (await confirmBox({ title: `Прибрати «${u.name}» із сервера?`, text: 'Обмін зупиниться для всіх учасників, але копії на їхніх комп’ютерах лишаться. Повернути всесвіт із кошика сервера можна тут само.', ok: 'Прибрати' })) await act(() => api.universes.remove(u.uid)); }}>Прибрати…</button>
                  : <button className="btn small ghost" onClick={async () => { if (await confirmBox({ title: `Вийти з «${u.name}»?`, text: 'Нових змін ви більше не отримаєте. Ваша локальна копія лишиться.', ok: 'Вийти' })) await act(() => api.members.remove(u.uid, online.user!.id)); }}>Вийти</button>}
              </React.Fragment>
            )}
          </div>
        );
      })}
      <form className="row" onSubmit={accept}>
        <input className="grow-x" aria-label="Код запрошення до всесвіту" placeholder="Код запрошення до всесвіту" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} data-silent />
        <button className="btn" type="submit" disabled={!code.trim()}>Прийняти запрошення</button>
      </form>
    </React.Fragment>
  );
}

/* ---------- Учасники й запрошення ---------- */
const HOURS: [number, string][] = [[24, 'добу'], [72, '3 дні'], [168, 'тиждень'], [720, '30 днів']];
function People() {
  const worlds = useServer(() => api.universes.list().then((l) => l.filter((x) => !x.universe.deletedAt)), [world.link?.uid]);
  const [uid, setUid] = useState(world.link?.uid || '');
  const list = worlds.data || [], cur = list.find((x) => x.universe.uid === uid) || list[0];
  return (
    <React.Fragment>
      <State {...worlds} />
      {worlds.data && !cur && <p className="muted">Спершу зробіть усесвіт спільним у категорії «Синхронізація».</p>}
      {list.length > 1 && <div className="row"><span className="muted">Всесвіт:</span><Select aria-label="Всесвіт" value={cur?.universe.uid || ''} onChange={(e) => setUid(e.target.value)}>{list.map((x) => <option key={x.universe.uid} value={x.universe.uid}>{x.universe.name}</option>)}</Select></div>}
      {cur && <Members key={cur.universe.uid} uid={cur.universe.uid} name={cur.universe.name} mine={cur.membership.role} />}
    </React.Fragment>
  );
}
function Members({ uid, name, mine }: { uid: string; name: string; mine: Role }) {
  const { data, error, act } = useServer(() => api.members.list(uid), [uid]);
  const roles = (['owner', 'admin', 'editor', 'viewer'] as Role[]);
  return (
    <React.Fragment>
      <State data={data} error={error} />
      {data?.map((m) => {
        const me = m.userId === online.user?.id, open = !me && canAssign(mine, m.role, null);
        return (
          <div className="row member" key={m.userId}>
            <span className="grow-x">{m.login}{me && <span className="muted"> — це ви</span>} <span className="muted">з {at(m.joinedAt)}</span></span>
            {open ? <Select aria-label={`Роль: ${m.login}`} value={m.role} onChange={(e) => { const role = e.target.value as Role; void act(() => api.members.set(uid, m.userId, role), `${m.login}: ${ROLE_LABEL[role]}`); }}>{roles.filter((r) => r === m.role || canAssign(mine, m.role, r)).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select> : <span className="muted">{ROLE_LABEL[m.role]}</span>}
            {open && <button className="btn small ghost" onClick={async () => { if (await confirmBox({ title: `Закрити доступ для «${m.login}»?`, text: 'Сервер одразу перестане віддавати й приймати зміни. Те, що вже завантажено на комп’ютер цієї людини, у неї лишиться.', ok: 'Закрити доступ' })) await act(() => api.members.remove(uid, m.userId)); }}>Закрити доступ</button>}
          </div>
        );
      })}
      <p className="hint">Власник і адміністратор керують учасниками, редактор змінює записи, переглядач лише читає. Права перевіряє сервер.</p>
      {can(mine, 'invite') && online.user?.canInvite ? <Invites uid={uid} name={name} mine={mine} /> : can(mine, 'invite') && <p className="hint">Запрошувати нових людей може власник сервера й ті, кому він це дозволив.</p>}
    </React.Fragment>
  );
}
/** uid = null — лише акаунт на сервері, без усесвіту. */
function Invites({ uid, name, mine }: { uid: string | null; name: string; mine: Role }) {
  const { data, error, act } = useServer(() => api.invites.list(uid), [uid]);
  const [role, setRole] = useState<Role>('editor'), [hours, setHours] = useState(72), [uses, setUses] = useState(1), [who, setWho] = useState('');
  const [made, setMade] = useState<{ code: string; invite: Invite } | null>(null);
  const make = () => act(async () => setMade(await api.invites.create({ universe: uid, role, hours, maxUses: uses, forLogin: who.trim() || null })));
  const open = keeper.open.address;
  const letter = made && [`Запрошення до ${uid ? `всесвіту «${name}»` : 'сервера'} в Едір - Тендаріс${uid ? ` (роль: ${ROLE_LABEL[made.invite.role]})` : ''}.`, '', inviteLink(open || online.address, made.code), '',
    ...(open ? [] : ['Спершу ввімкніть Tailscale і прийміть доступ до сервера за посиланням, яке я надішлю.']),
    'У програмі: Налаштування → Сервер і учасники → вставте це повідомлення.', `Діє до ${at(made.invite.expiresAt)}.`].join('\n');
  const live = data?.filter((i) => !i.revokedAt && Date.parse(i.expiresAt) > Date.now() && i.uses < i.maxUses) || [];
  return (
    <React.Fragment>
      <h4>Запросити</h4>
      <div className="row">
        {uid && <Select aria-label="Роль за запрошенням" value={role} onChange={(e) => setRole(e.target.value as Role)}>{(['admin', 'editor', 'viewer'] as Role[]).filter((r) => canAssign(mine, null, r)).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>}
        <Select aria-label="Скільки діє запрошення" value={hours} onChange={(e) => setHours(Number(e.target.value))}>{HOURS.map(([h, l]) => <option key={h} value={h}>діє {l}</option>)}</Select>
        <Select aria-label="Скільком людям" value={uses} onChange={(e) => setUses(Number(e.target.value))}>{[1, 2, 5, 10].map((n) => <option key={n} value={n}>{n === 1 ? 'для однієї людини' : `до ${n} людей`}</option>)}</Select>
        <input aria-label="Лише для логіна (необов’язково)" placeholder="лише для логіна (необов’язково)" value={who} onChange={(e) => setWho(e.target.value)} data-silent />
        <button className="btn primary" onClick={() => void make()}>Створити запрошення</button>
      </div>
      {letter && <div className="set-note"><pre className="letter">{letter}</pre><div className="row"><button className="btn small" onClick={() => void copy(letter)}>Скопіювати</button><button className="btn small ghost" onClick={() => setMade(null)}>Сховати</button></div><p className="hint">Код видно лише зараз: сервер зберігає тільки його відбиток.</p></div>}
      <State data={data} error={error} />
      {live.map((i) => (
        <div className="row member" key={i.id}>
          <span className="grow-x">{uid ? ROLE_LABEL[i.role] : 'акаунт на сервері'}{i.forLogin ? `, для «${i.forLogin}»` : ''} <span className="muted">— використано {i.uses} з {i.maxUses}, діє до {at(i.expiresAt)}</span></span>
          <button className="btn small ghost" onClick={() => void act(() => api.invites.revoke(i.id), 'Запрошення скасовано')}>Скасувати</button>
        </div>
      ))}
    </React.Fragment>
  );
}

/* ---------- Свій акаунт ---------- */
function Devices() {
  const { data, error, act } = useServer(() => api.devices.list(), []);
  const live = data?.filter((d) => !d.revokedAt) || [];
  const cut = async (d: Device) => { if (await confirmBox({ title: `Від’єднати «${d.name}»?`, text: 'Щоб знову обмінюватися, на тому комп’ютері доведеться ввести пароль.', ok: 'Від’єднати' })) await act(() => api.devices.revoke(d.id)); };
  return (
    <React.Fragment>
      <State data={data} error={error} />
      {live.map((d) => (
        <div className="row member" key={d.id}>
          <span className="grow-x">{d.name}{d.current && <span className="muted"> — цей комп’ютер</span>} <span className="muted">версія {d.appVersion}, був на зв’язку {at(d.lastSeenAt)}</span></span>
          {!d.current && <button className="btn small ghost" onClick={() => void cut(d)}>Від’єднати</button>}
        </div>
      ))}
    </React.Fragment>
  );
}
function Password({ onRecovery }: { onRecovery: (code: string) => void }) {
  const [p, setP] = useState({ old: '', next: '', repeat: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (p.next !== p.repeat) return oops('Нові паролі не збігаються.');
    try { onRecovery((await api.changePassword(p.old, p.next)).recovery); setP({ old: '', next: '', repeat: '' }); toast('Пароль змінено, на інших пристроях треба увійти знову'); } catch (x) { oops(text(x)); }
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field"><span>Поточний пароль на сервері</span><input type="password" value={p.old} onChange={(e) => setP({ ...p, old: e.target.value })} autoComplete="current-password" /></label>
      <label className="field"><span>Новий пароль</span><input type="password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} autoComplete="new-password" /></label>
      <label className="field"><span>Новий пароль ще раз</span><input type="password" value={p.repeat} onChange={(e) => setP({ ...p, repeat: e.target.value })} autoComplete="new-password" /></label>
      <div className="field"><button className="btn" type="submit" disabled={!p.old || !p.next}>Змінити пароль і код відновлення</button></div>
    </form>
  );
}

/* ---------- Для власника ---------- */
const FUNNEL = 'tailscale funnel --bg --yes --https=8443 8790';
/** Адреса https, за якою друзі дістаються сервера без Tailscale. */
function Open() {
  const guess = (() => { try { const u = new URL(online.address); return u.hostname.endsWith('.ts.net') ? `https://${u.hostname}:8443` : ''; } catch { return ''; } })();
  const [address, setAddress] = useState(keeper.open.address || guess), [busy, setBusy] = useState(false);
  const now = keeper.open.address;
  useEffect(() => { void checkOpen().then(() => { if (keeper.open.address) setAddress(keeper.open.address); tell(); }, () => {}); }, []);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); await checkOpen(); tell(); } catch (e) { oops(text(e)); } setBusy(false); };
  const save = () => run(async () => {
    const r = await probe(address);
    if (!r.address.startsWith('https://')) throw new Error('Публічна адреса має починатися з https://.');
    if (r.info.id !== online.serverId) throw new Error('За цією адресою відповідає інший сервер.');
    await api.admin.setPublic(r.address);
    toast('Нові запрошення міститимуть цю адресу');
  });
  return (
    <React.Fragment>
      <p className="hint">Щоб друзям не потрібен був Tailscale, сервер можна відкрити за адресою https. Увійти однаково можна лише за запрошенням, але саму адресу зможе знайти будь-хто, тому обирайте довгий пароль.</p>
      <p>1. HomeDroid → Terminal → виконайте команду. Якщо з’явиться посилання, відкрийте його, дозвольте Funnel і повторіть.</p>
      <div className="row"><code className="secret">{FUNNEL}</code><button className="btn small" onClick={() => void copy(FUNNEL)}>Скопіювати</button></div>
      <p>2. Перевірте адресу й збережіть її.</p>
      <div className="row">
        <input className="grow-x" aria-label="Публічна адреса" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://edir-server.….ts.net:8443" spellCheck={false} data-silent />
        <button className="btn primary" disabled={busy || !address.trim()} onClick={() => void save()}>{busy ? 'Перевіряю…' : 'Перевірити й зберегти'}</button>
        {now && <button className="btn ghost" disabled={busy} onClick={() => void run(() => api.admin.setPublic(null))}>Не використовувати</button>}
      </div>
      {now && <p className={`sync-state ${keeper.open.error ? 'error' : 'ok'}`} role="status"><i aria-hidden="true" /> <span>{keeper.open.error ? `Адреса не відповідає: ${keeper.open.error}` : 'Адреса відповідає, у нових запрошеннях буде вона.'}</span></p>}
      <p className="hint">Після перезапуску телефона HomeDroid скидає цю адресу. Програма помітить і нагадає: повторіть команду. Щоб закрити доступ: tailscale funnel --https=8443 off</p>
    </React.Fragment>
  );
}
function Users() {
  const { data, error, act } = useServer(() => api.admin.users(), []);
  const [reset, setReset] = useState<{ login: string; code: string; expiresAt: string } | null>(null);
  return (
    <React.Fragment>
      <State data={data} error={error} />
      {data?.map((u) => (
        <div className="row member" key={u.id}>
          <span className="grow-x">{u.login} <span className="muted">— {u.owner ? 'власник сервера' : u.status === 'suspended' ? 'доступ призупинено' : u.lastSeenAt ? `на зв’язку ${at(u.lastSeenAt)}` : 'ще не заходив'}</span></span>
          {!u.owner && (
            <React.Fragment>
              <label className="check"><input type="checkbox" checked={u.canInvite} onChange={(e) => { const v = e.target.checked; void act(() => api.admin.setUser(u.id, { canInvite: v })); }} /> може запрошувати</label>
              <button className="btn small ghost" onClick={() => void act(async () => setReset(await api.admin.resetUser(u.id)))}>Код для нового пароля</button>
              <button className="btn small ghost" onClick={async () => { const stop = u.status === 'active'; if (!stop || (await confirmBox({ title: `Призупинити «${u.login}»?`, text: 'Сервер перестане пускати цю людину до всіх усесвітів. Повернути доступ можна будь-коли.', ok: 'Призупинити' }))) await act(() => api.admin.setUser(u.id, { status: stop ? 'suspended' : 'active' })); }}>{u.status === 'active' ? 'Призупинити' : 'Повернути доступ'}</button>
            </React.Fragment>
          )}
        </div>
      ))}
      {reset && <div className="set-note"><p>Одноразовий код для «{reset.login}»: <code className="secret">{reset.code}</code></p><p>Передайте його особисто. Діє до {at(reset.expiresAt)}. На вході: «Забули пароль?».</p><div className="row"><button className="btn small" onClick={() => void copy(reset.code)}>Скопіювати</button><button className="btn small ghost" onClick={() => setReset(null)}>Сховати</button></div></div>}
      <Invites uid={null} name="" mine="owner" />
    </React.Fragment>
  );
}
function Copies() {
  const s = useServer(() => api.admin.status(), []), there = useServer(() => api.admin.backups(), []);
  const [here, setHere] = useState<ServerCopy[]>([]), [busy, setBusy] = useState(false);
  const local = () => void backend.server.copies().then(setHere, () => {});
  useEffect(local, [onlineVersion()]);
  const make = async () => { setBusy(true); try { await pullCopy(true); toast('Копію зроблено, перевірено й збережено на цьому комп’ютері'); } catch (e) { oops(text(e)); } setBusy(false); local(); await there.reload(); await s.reload(); };
  const restore = async (name: string) => {
    if (!(await confirmBox({ title: 'Повернути сервер до цієї копії?', text: `Стан на ${copyLabel(name)}. Спершу сервер зробить копію нинішнього стану. Потім комп’ютери учасників самі додадуть те, чого в копії немає; для частини записів можуть з’явитися конфлікти.`, requireWord: 'ПОВЕРНУТИ', ok: 'Повернути' }))) return;
    try { await api.admin.restore(name); toast('Сервер повернуто до копії'); } catch (e) { oops(text(e)); }
    void syncServer(); await there.reload(); await s.reload();
  };
  return (
    <React.Fragment>
      <State data={s.data} error={s.error} />
      {s.data && (
        <dl className="facts">
          <dt>Версія сервера</dt><dd>{s.data.version}, працює з {at(s.data.startedAt)}</dd>
          <dt>На сервері</dt><dd>усесвітів {s.data.universes}, записів {s.data.records}, зображень {s.data.attachments}, людей {s.data.users}</dd>
          <dt>База</dt><dd>{size(s.data.size)}, вільно на телефоні {size(s.data.free)}</dd>
          {s.data.recovered && <React.Fragment><dt>Самовідновлення</dt><dd>{when(s.data.recovered.at)} база виявилася пошкодженою, сервер узяв копію {copyLabel(s.data.recovered.from)}</dd></React.Fragment>}
        </dl>
      )}
      <Switch label="Забирати копії на цей комп’ютер" hint="Кілька разів на день, доки програма відкрита. Кожну копію звірено за контрольною сумою; тут лежать десять останніх." pref="server-copies" initial={true} />
      {keeper.copy.error && <p className="warn">Останню копію не вдалося забрати: {keeper.copy.error}</p>}
      <div className="row"><button className="btn" disabled={busy} onClick={() => void make()}>{busy ? 'Роблю копію…' : 'Зробити копію зараз'}</button></div>
      <h4>На цьому комп’ютері</h4>
      {here.length ? here.map((c) => <div className="row member" key={c.name}><span className="grow-x">{copyLabel(c.name)}</span><span className="muted">{size(c.size)}</span></div>) : <p className="muted">Ще немає жодної.</p>}
      {here[0] && <p className="hint">Папка: <span className="path">{here[0].path.replace(/[\\/][^\\/]+$/, '')}</span>. Якщо телефон загубиться, розгорніть сервер на іншому, і на вході з’явиться «Відновити з копії».</p>}
      <h4>На сервері</h4>
      <State data={there.data} error={there.error} />
      {there.data?.map((c) => <div className="row member" key={c.name}><span className="grow-x">{at(c.at)} <span className="muted">— {REASON[c.reason] || 'перед оновленням бази'}, {size(c.size)}</span></span><button className="btn small ghost" onClick={() => void restore(c.name)}>Повернути…</button></div>)}
    </React.Fragment>
  );
}
const REASON: Record<string, string> = { daily: 'щоденна', manual: 'зроблена вручну', 'before-restore': 'перед відновленням' };

/** Категорія налаштувань. */
export default function ServerPage() {
  useOnline();
  const [recovery, setCode] = useState(''), [next, setNext] = useState<Next>();
  const setRecovery = (code: string, then?: Next) => { setCode(code); setNext(then); };
  const signed = online.phase === 'signed', owner = !!online.user?.owner;
  const check = () => void refreshUser().then(() => toast('Сервер відповідає'), (e) => oops(text(e)));
  const note = recovery && <Recovery code={recovery} next={next?.name} onDone={() => { setCode(''); if (next) void download(next); }} />;
  if (!signed) return <React.Fragment>{note}<Connect key={online.phase} onRecovery={setRecovery} /></React.Fragment>;
  return (
    <React.Fragment>
      {note}
      <p className={`sync-state ${online.offline ? 'off' : 'ok'}`} role="status"><i aria-hidden="true" /> <span>{online.offline ? `Сервер недоступний. ${online.offline}` : online.seen ? `Сервер на зв’язку, остання відповідь ${when(online.seen)}.` : 'Перевіряю зв’язок із сервером…'}</span></p>
      <dl className="facts">
        <dt>Адреса</dt><dd className="path">{online.address}</dd>
        <dt>Ваш логін</dt><dd>{online.user?.login}{owner ? ', власник сервера' : online.user?.canInvite ? ', може запрошувати' : ''}</dd>
      </dl>
      <div className="row">
        <button className="btn" onClick={check}>Перевірити зв’язок</button>
        {session.phase === 'ready' && universe.role !== 'viewer' && !world.link && <button className="btn" onClick={() => go('sync')}>Зробити відкритий усесвіт спільним</button>}
        <button className="btn ghost" onClick={async () => { if (await confirmBox({ title: 'Вийти з сервера на цьому комп’ютері?', text: 'Записи лишаться, обмін зупиниться до наступного входу.', ok: 'Вийти' })) await leaveServer().catch((e) => oops(text(e))); }}>Вийти з сервера</button>
      </div>
      {owner && keeper.open.address && keeper.open.error && <p className="warn" role="alert">Друзі без Tailscale зараз не дістаються сервера. Повторіть команду з розділу «Вхід для друзів без Tailscale».</p>}
      <Fold id="server.worlds" initial lazy summary="Спільні всесвіти"><Worlds /></Fold>
      <Fold id="server.people" lazy summary="Учасники й запрошення"><People /></Fold>
      <Fold id="server.devices" lazy summary="Мої пристрої"><Devices /></Fold>
      {owner && <Fold id="server.open" lazy summary="Вхід для друзів без Tailscale"><Open /></Fold>}
      {owner && <Fold id="server.users" lazy summary="Люди на сервері"><Users /></Fold>}
      {owner && <Fold id="server.copies" lazy summary="Стан сервера та резервні копії"><Copies /></Fold>}
      <Fold id="server.account" lazy summary="Пароль і налаштування акаунта">
        <Switch label="Переносити налаштування між моїми комп’ютерами" hint="Тема, звуки, порядок вкладок. Масштаб, папки й Discord ID лишаються тутешніми." pref="sync-profile" initial={true} />
        <Password onRecovery={setRecovery} />
      </Fold>
    </React.Fragment>
  );
}
