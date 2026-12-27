// «Оновлення програми»: версії, список змін і встановлення однією кнопкою.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../lib/backend';
import { updateState, updateVersion, onUpdate, loadInfo, checkNow, installNow, setAuto, setEndpoint } from '../lib/updater';
import { CHANGELOG } from '../changelog';
import { when } from './Extras';
import Fold from './Fold';

const mb = (n: number) => `${(n / 1048576).toFixed(1)} МБ`;
const STAGE = { check: 'Перевіряю…', backup: 'Перевіряю бази та роблю копії…', download: 'Завантажую пакет…', install: 'Підпис перевірено. Встановлюю, програма перезапуститься…', '': '' };

export default function UpdatesPage() {
  return <div className="page narrow"><h1>Оновлення програми</h1><Updates /></div>;
}

/** Те саме на сторінці «Оновлення програми» та в налаштуваннях. */
export function Updates() {
  useSyncExternalStore(onUpdate, updateVersion);
  const { info, check, busy, progress, error } = updateState;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { void loadInfo(); }, []);
  if (!info) return null;
  const status = error ? 'помилка' : busy ? STAGE[busy] : !info.endpoint ? 'сервер оновлень не налаштовано'
    : !check ? 'ще не перевірялося в цьому запуску' : check.available ? `доступна версія ${check.version}` : 'у вас остання версія';
  const custom = info.endpoint !== info.built_in;
  return (
    <React.Fragment>
      <dl className="facts">
        <dt>Поточна версія</dt><dd>{info.version}</dd>
        <dt>Остання версія</dt><dd>{check ? (check.available ? check.version : check.current) : '—'}</dd>
        <dt>Цю версію встановлено</dt><dd>{info.updated_at ? when(Number(info.updated_at)) : '—'}</dd>
        <dt>Остання перевірка</dt><dd>{info.checked_at ? when(Number(info.checked_at)) : 'ще не було'}</dd>
        <dt>Стан</dt><dd role="status">{status}</dd>
      </dl>
      <div className="row">
        <button className="btn" disabled={!!busy || !info.endpoint || !backend.native} onClick={() => void checkNow()}>Перевірити оновлення</button>
        {check?.available && <button className="btn primary" disabled={!!busy} onClick={() => void installNow()}>Завантажити та встановити</button>}
      </div>
      {busy === 'download' && progress && (
        <div className="progress">
          <progress max={progress.total || undefined} value={progress.total ? progress.downloaded : undefined} />
          <span className="muted">{mb(progress.downloaded)}{progress.total ? ` з ${mb(progress.total)}` : ''}</span>
        </div>
      )}
      {error && <p className="warn" role="alert">{error}<br />Встановлена версія та дані не змінювалися.</p>}
      {check?.available && (
        <div className="card">
          <h4>Що нового у версії {check.version}</h4>
          {check.date && <p className="muted">{new Date(check.date).toLocaleDateString('uk')}</p>}
          <p className="pre">{check.notes || 'Опису змін немає.'}</p>
        </div>
      )}
      <label className="check"><input type="checkbox" checked={info.auto} onChange={(e) => void setAuto(e.target.checked)} /> перевіряти оновлення під час запуску (без завантаження та встановлення)</label>
      <p className="hint">Перед встановленням програма перевіряє всі бази й робить копії. Пакет приймається лише з підписом розробника; якщо щось не так, лишається поточна версія. Акаунти, всесвіти, налаштування та папки не чіпаються.</p>

      <Fold id="updates.endpoint" initial={!info.endpoint} summary="Адреса сервера оновлень">
        <p className="hint">{info.built_in ? 'У цій збірці адресу задано. Змінюйте лише якщо власник програми дав іншу.' : 'У цій збірці адресу не задано. Вставте посилання, яке дав власник програми.'}</p>
        <p className="hint">Підходить посилання на latest.json або на сторінку репозиторію чи релізів GitHub.</p>
        <div className="row nowrap">
          <input className="grow-x" aria-label="Адреса latest.json" value={url ?? info.endpoint} placeholder="https://github.com/…/releases/latest/download/latest.json" onChange={(e) => setUrl(e.target.value)} />
          <button className="btn" onClick={() => void setEndpoint(url ?? info.endpoint).then(() => setUrl(null))}>Зберегти адресу</button>
          {custom && info.built_in && <button className="btn ghost" onClick={() => void setEndpoint('').then(() => setUrl(null))}>Типова</button>}
        </div>
      </Fold>

      <h3>Список змін</h3>
      {CHANGELOG.map((c) => (
        <div key={c.version}>
          <h4>{c.version}{c.version === info.version && <span className="muted"> — встановлена</span>}</h4>
          <ul>{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      ))}
    </React.Fragment>
  );
}
