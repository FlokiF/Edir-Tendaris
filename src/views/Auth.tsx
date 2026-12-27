// Перший екран: увійти, створити акаунт або змінити його. Лише нікнейм і пароль.
import React, { useState } from 'react';
import { backend } from '../lib/backend';
import { session, enter } from '../lib/session';
import { saveFile } from '../files';
import { toast } from '../ui';

type Mode = 'login' | 'register' | 'reset';

function Recovery({ code, nickname, done }: { code: string; nickname: string; done: () => void }) {
  return (
    <div className="gate-card">
      <h2>Код відновлення</h2>
      <p>Якщо забудете пароль, лише цей код дозволить задати новий. Пошти чи телефону програма не питає, тому іншого способу немає.</p>
      <p className="code" data-testid="recovery">{code}</p>
      <p className="hint">Запишіть його або збережіть у файл. Більше він не покажеться.</p>
      <div className="row">
        <button className="btn" onClick={() => void navigator.clipboard?.writeText(code).then(() => toast('Код скопійовано'))}>Скопіювати</button>
        <button className="btn" onClick={() => void saveFile(`Код відновлення ${nickname}.txt`, `Едір - Тендаріс\nАкаунт: ${nickname}\nКод відновлення: ${code}\n`)}>Зберегти у файл…</button>
        <span className="spacer" />
        <button className="btn primary" onClick={done}>Я зберіг код, продовжити</button>
      </div>
    </div>
  );
}

export default function AuthScreen() {
  const accounts = session.accounts;
  const [mode, setMode] = useState<Mode>(accounts.length ? 'login' : 'register');
  const [nickname, setNickname] = useState(accounts.length === 1 ? accounts[0].nickname : '');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<{ code: string; then: () => void } | null>(null);

  const change = (m: Mode) => { setMode(m); setError(''); setPassword(''); setRepeat(''); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode !== 'login' && password !== repeat) return setError('Паролі не збігаються.');
    setBusy(true);
    try {
      if (mode === 'login') { await backend.auth.login(nickname, password, remember); enter(); }
      else if (mode === 'register') {
        const r = await backend.auth.register(nickname, password, remember);
        setRecovery({ code: r.recovery, then: enter });
      } else {
        const next = await backend.auth.resetPassword(nickname, code, password);
        setRecovery({ code: next, then: () => { setRecovery(null); setCode(''); change('login'); toast('Пароль змінено. Увійдіть із новим.'); } });
      }
    } catch (x) { setError(String(x)); }
    setBusy(false);
  };

  return (
    <div className="gate">
      <div className="gate-brand"><span className="seal" aria-hidden="true" /> Едір - Тендаріс</div>
      {recovery ? <Recovery code={recovery.code} nickname={nickname.trim()} done={recovery.then} /> : (
        <form className="gate-card" onSubmit={submit}>
          {mode !== 'reset' && (
            <div className="seg wide-seg" role="group" aria-label="Вхід чи новий акаунт">
              <button type="button" aria-pressed={mode === 'login'} disabled={!accounts.length} onClick={() => change('login')}>Увійти</button>
              <button type="button" aria-pressed={mode === 'register'} onClick={() => change('register')}>Створити акаунт</button>
            </div>
          )}
          {mode === 'reset' && <h2>Новий пароль за кодом</h2>}
          {mode === 'login' && accounts.length > 1 && (
            <div className="chips" aria-label="Акаунти на цьому комп’ютері">
              {accounts.map((a) => <button type="button" key={a.id} className="chip pick" aria-pressed={a.nickname === nickname} onClick={() => { setNickname(a.nickname); document.getElementById('auth-password')?.focus(); }}>{a.nickname}</button>)}
            </div>
          )}
          <label className="field"><span>Нікнейм</span><input id="auth-nick" autoComplete="off" value={nickname} onChange={(e) => setNickname(e.target.value)} autoFocus={!nickname} required /></label>
          {mode === 'reset' && <label className="field"><span>Код відновлення</span><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" required /></label>}
          <label className="field"><span>{mode === 'reset' ? 'Новий пароль' : 'Пароль'}</span><input id="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus={!!nickname} required /></label>
          {mode !== 'login' && <label className="field"><span>Пароль ще раз</span><input id="auth-repeat" type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required /></label>}
          {mode !== 'reset' && <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> не питати пароль на цьому комп’ютері</label>}
          {error && <p className="warn" role="alert">{error}</p>}
          <button className="btn primary big" type="submit" disabled={busy}>{busy ? 'Зачекайте…' : mode === 'login' ? 'Увійти' : mode === 'register' ? 'Створити' : 'Задати пароль'}</button>
          {mode === 'login' && <button type="button" className="linklike" onClick={() => change('reset')}>Забули пароль?</button>}
          {mode === 'reset' && <button type="button" className="linklike" onClick={() => change('login')}>Назад до входу</button>}
          {mode === 'register' && <p className="hint">Акаунт живе на цьому комп’ютері: на інших він сам не з’явиться. Пароль закриває вхід у програму, але файли бази не шифруються.</p>}
          {mode === 'register' && !accounts.length && <p className="hint">Якщо тут уже були записи з версії 1.0.0, вони дістануться першому створеному акаунту.</p>}
        </form>
      )}
    </div>
  );
}
