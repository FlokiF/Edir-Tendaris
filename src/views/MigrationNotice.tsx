// Що змінилося в даних після переходу на 1.1.0 та що варто підтвердити вручну.
import React from 'react';
import { settings, setSetting, get, nameOf, canEdit } from '../lib/store';
import { unresolvedRoles, confirmGender, keepNeutral } from '../lib/migrate';
import { go } from '../ui';

export default function MigrationNotice() {
  const report = settings.migration110;
  const open = canEdit() ? unresolvedRoles() : [];
  const showFixed = !!report && !report.seen && report.fixed.length > 0;
  const texts = settings.upgrade170 && !settings.upgrade170.seen ? settings.upgrade170 : null;
  if (!showFixed && !open.length && !texts) return null;
  const person = (id: string) => <button className="linklike" onClick={() => go(`chars-${id}`)}>{nameOf(get(id))}</button>;
  return (
    <div className="card notice">
      {texts && (
        <React.Fragment>
          <h4>Назви, що стали посиланнями: {texts.linked}</h4>
          <p className="hint">Боги й засновники релігій, періоди та сторони воєн тепер ведуть до своїх записів. Змінено лише те, що збігалося однозначно; решта лишилася текстом, і в картці поруч є кнопка, щоб пов’язати. Перед цим зроблено знімок бази.</p>
          <div className="row"><button className="btn small" onClick={() => void setSetting('upgrade170', { ...texts, seen: true })}>Зрозуміло</button></div>
        </React.Fragment>
      )}
      {showFixed && (
        <React.Fragment>
          <h4>Ролі батьків виправлено за статтю: {report!.fixed.length}</h4>
          <p className="hint">Перед зміною зроблено знімок бази (сторінка «Резервні копії»). Інші дані зв’язків не змінювалися.</p>
          <ul>{report!.fixed.slice(0, 20).map((f) => <li key={f.kin}>{person(f.parent)} для {person(f.child)}: було «{f.from}», стало «{f.to}»</li>)}</ul>
          <div className="row"><button className="btn small" onClick={() => void setSetting('migration110', { ...report!, seen: true })}>Зрозуміло</button></div>
        </React.Fragment>
      )}
      {open.length > 0 && (
        <React.Fragment>
          <h4>Стать не вказана</h4>
          <p className="hint">Поки статі немає, показується «Батько/мати». Раніше в цих зв’язках було записано інакше — підтвердьте або лишіть нейтрально.</p>
          {open.map((item) => (
            <div className="row member" key={item.parent.id + item.role}>
              <span className="grow-x">{person(item.parent.id)} — було «{item.role}» ({item.records.map((r) => nameOf(get(r.b))).join(', ')})</span>
              <button className="btn small" onClick={() => confirmGender(item)}>Стать: {item.role === 'Батько' ? 'чоловік' : 'жінка'}</button>
              <button className="btn small ghost" onClick={() => keepNeutral(item)}>Лишити «Батько/мати»</button>
            </div>
          ))}
        </React.Fragment>
      )}
    </div>
  );
}
