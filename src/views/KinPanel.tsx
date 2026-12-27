// Родинні зв'язки персонажа: перегляд, редагування та створення родичів на місці.
import React, { useState } from 'react';
import { list, get, create, patch, nameOf } from '../lib/store';
import { familyOf, addParent, addPartner, addSibling, removeKin, type Rel } from '../lib/kin';
import { PARENT_NATURE, PARTNER_NATURE, PARTNER_ENDED, type Entity } from '../lib/model';
import { go, toast } from '../ui';

type Mode = 'parent' | 'partner' | 'child' | 'sibling';

function AddForm({ c, mode, close }: { c: Entity; mode: Mode; close: () => void }) {
  const [who, setWho] = useState('');
  const [name, setName] = useState('');
  const [nature, setNature] = useState(mode === 'partner' ? 'Шлюб' : '');
  const [role, setRole] = useState('');
  const [other, setOther] = useState('');
  const partners = familyOf(c.id).partners.map((p) => p.other).filter(Boolean) as Entity[];
  const people = list('character').filter((x) => x.id !== c.id);
  const unknown = who === '?';
  const save = () => {
    const target = unknown ? '' : who || create('character', { name: name.trim() });
    let error: string | null = null;
    if (mode === 'parent') error = addParent(c.id, target, role, nature);
    if (mode === 'partner') error = addPartner(c.id, target, { nature });
    if (mode === 'sibling') addSibling(c.id, target);
    if (mode === 'child') {
      const myRole = c.gender === 'Чоловік' ? 'Батько' : c.gender === 'Жінка' ? 'Мати' : '';
      error = addParent(target, c.id, myRole, nature);
      if (!error && other) {
        const o = other === '?' ? null : get(other);
        error = addParent(target, o?.id || '', o ? (o.gender === 'Чоловік' ? 'Батько' : o.gender === 'Жінка' ? 'Мати' : '') : myRole === 'Батько' ? 'Мати' : 'Батько', '');
      }
    }
    if (error) toast(error);
    close();
  };
  const ready = who !== '' || name.trim() !== '';
  return (
    <div className="card">
      <div className="form">
        <div className="field">
          <label htmlFor="kin-who">Хто</label>
          <select id="kin-who" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Новий персонаж</option>
            {mode === 'parent' && <option value="?">Невідомий</option>}
            {people.map((p) => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
          </select>
        </div>
        {who === '' && (
          <div className="field">
            <label htmlFor="kin-name">Ім’я нового персонажа</label>
            <input id="kin-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) save(); }} />
          </div>
        )}
        {mode === 'parent' && (
          <div className="field">
            <label htmlFor="kin-role">Ким є</label>
            <select id="kin-role" value={role} onChange={(e) => setRole(e.target.value)}><option value="">не вказано</option><option>Батько</option><option>Мати</option></select>
          </div>
        )}
        {mode === 'child' && (
          <div className="field">
            <label htmlFor="kin-other">Другий із батьків</label>
            <select id="kin-other" value={other} onChange={(e) => setOther(e.target.value)}>
              <option value="">не вказувати</option>
              <option value="?">Невідомий</option>
              {partners.map((p) => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
              {people.filter((p) => !partners.some((x) => x.id === p.id)).map((p) => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
            </select>
          </div>
        )}
        {mode !== 'sibling' && (
          <div className="field">
            <label htmlFor="kin-nature">{mode === 'partner' ? 'Вид союзу' : 'Вид спорідненості'}</label>
            <select id="kin-nature" value={nature} onChange={(e) => setNature(e.target.value)}>
              {mode !== 'partner' && <option value="">не вказано</option>}
              {(mode === 'partner' ? PARTNER_NATURE : PARENT_NATURE).map((n) => <option key={n}>{n}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="row end">
        <button className="btn small ghost" onClick={close}>Скасувати</button>
        <button className="btn small primary" disabled={!ready} onClick={save}>Додати</button>
      </div>
    </div>
  );
}

const Who = ({ r }: { r: Rel }) => r.other
  ? <button className="linklike name" onClick={() => go(`chars-${r.other!.id}`)}>{nameOf(r.other)}</button>
  : <span className="muted name">Невідомий</span>;

function Pick({ rec, field, options, label, empty }: { rec: Entity; field: string; options: string[]; label: string; empty: string }) {
  return (
    <select aria-label={label} value={rec[field]} onChange={(e) => patch(rec.id, { [field]: e.target.value })}>
      <option value="">{empty}</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );
}

export default function KinPanel({ c }: { c: Entity }) {
  const f = familyOf(c.id);
  const [mode, setMode] = useState<Mode | null>(null);
  const remove = (r: Rel) => { removeKin(r.rec!.id); toast('Зв’язок прибрано. Він лежить у кошику.'); };
  const Group = ({ title, m, add, rows }: { title: string; m: Mode; add: string; rows: React.ReactNode }) => (
    <div className="kin-group">
      <div className="row"><h4>{title}</h4><span className="spacer" /><button className="btn small" onClick={() => setMode(m)}>{add}</button></div>
      {rows}
    </div>
  );
  return (
    <div className="field wide kin">
      {mode && <AddForm c={c} mode={mode} close={() => setMode(null)} key={mode} />}
      <Group title="Батьки" m="parent" add="Додати з батьків" rows={f.parents.map((r) => (
        <div className="kin-row" key={r.rec!.id}>
          <Who r={r} />
          <Pick rec={r.rec!} field="role" options={['Батько', 'Мати']} label="Роль" empty="роль?" />
          <Pick rec={r.rec!} field="nature" options={PARENT_NATURE} label="Вид спорідненості" empty="вид?" />
          <label className="check"><input type="checkbox" checked={!!r.rec!.legit} onChange={(e) => patch(r.rec!.id, { legit: e.target.checked ? 'Позашлюбна' : '' })} /> позашлюбна дитина</label>
          <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}>×</button>
        </div>
      ))} />
      <Group title="Партнери та шлюби" m="partner" add="Додати партнера" rows={f.partners.map((r) => (
        <div className="kin-row" key={r.rec!.id}>
          <Who r={r} />
          <Pick rec={r.rec!} field="nature" options={PARTNER_NATURE} label="Вид союзу" empty="вид?" />
          <input aria-label="Початок союзу" placeholder="з (дата)" value={r.rec!.start} onChange={(e) => patch(r.rec!.id, { start: e.target.value })} />
          <input aria-label="Кінець союзу" placeholder="до (дата)" value={r.rec!.end} onChange={(e) => patch(r.rec!.id, { end: e.target.value })} />
          <Pick rec={r.rec!} field="ended" options={PARTNER_ENDED} label="Чим завершився" empty="триває або невідомо" />
          <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}>×</button>
        </div>
      ))} />
      <Group title="Діти" m="child" add="Додати дитину" rows={f.children.map((r) => (
        <div className="kin-row" key={r.rec!.id}>
          <Who r={r} />
          <Pick rec={r.rec!} field="nature" options={PARENT_NATURE} label="Вид спорідненості" empty="вид?" />
          <span className="muted">{familyOf(r.other!.id).parents.filter((p) => p.other?.id !== c.id).map((p) => (p.other ? nameOf(p.other) : 'невідомий')).join(', ')}</span>
          <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}>×</button>
        </div>
      ))} />
      <Group title="Брати та сестри" m="sibling" add="Додати вручну" rows={f.siblings.map((r) => (
        <div className="kin-row" key={r.other!.id}>
          <Who r={r} /><span className="muted">{r.note}</span>
          {r.rec && <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}>×</button>}
        </div>
      ))} />
    </div>
  );
}
