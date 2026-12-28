// Родинні зв'язки персонажа: перегляд, редагування та створення родичів на місці.
import Icon from './Icon';
import React, { useState } from 'react';
import { list, get, patch, nameOf } from '../lib/store';
import { familyOf, addParent, addPartner, removeKin, parentRole, roleByGender, type Rel } from '../lib/kin';
import { siblingInfo, siblingRecord, siblingRecords, setSibling, conflictsOf, SIBLING_NATURE, SIBLING_MEANING } from '../lib/siblings';
import { PARENT_NATURE, PARTNER_NATURE, PARTNER_ENDED, KIN_KINDS, KIND_LABEL, type Entity } from '../lib/model';
import { go, hrefFor, toast, createNamed, confirmBox } from '../ui';
import Select from './Select';

type Mode = 'parent' | 'partner' | 'child' | 'sibling';

const upper = (s: string) => s.slice(0, 1).toLocaleUpperCase('uk') + s.slice(1);
/** Суперечність не виправляється сама: людина або зберігає попри неї, або повертається. */
const agree = async (problems: string[]) => !problems.length || !!(await confirmBox({
  title: 'Дані суперечать одне одному', text: `${problems.map(upper).join('. ')}. Наявні записи не зміняться. Зберегти зв’язок попри це?`, ok: 'Зберегти попри це', tone: 'primary',
}));
/** Після зміни батьків: чи не розійшлися вони з уже записаними братами й сестрами. */
function warnAbout(id: string) {
  const clash = familyOf(id).siblings.filter((s) => s.other && siblingInfo(id, s.other.id).conflicts.length);
  if (clash.length) toast(`Нові дані суперечать зв’язку «брати та сестри»: ${clash.map((s) => nameOf(s.other)).join(', ')}. Перегляньте його нижче.`);
}

function AddForm({ c, mode, close }: { c: Entity; mode: Mode; close: () => void }) {
  const [who, setWho] = useState('');
  const [name, setName] = useState('');
  const [nature, setNature] = useState(mode === 'partner' ? 'Шлюб' : '');
  const [role, setRole] = useState('');
  const [other, setOther] = useState('');
  const [twin, setTwin] = useState(false);
  const partners = familyOf(c.id).partners.map((p) => p.other).filter(Boolean) as Entity[];
  const people = [...list(c.kind), ...KIN_KINDS.filter((k) => k !== c.kind).flatMap((k) => list(k))].filter((x) => x.id !== c.id);
  const shown = (p: Entity) => (p.kind === c.kind ? nameOf(p) : `${nameOf(p)} (${KIND_LABEL[p.kind].toLocaleLowerCase('uk')})`);
  const unknown = who === '?';
  const chosen = who && !unknown ? get(who) : null;
  const save = async () => {
    // Вибір «батько» чи «мати» задає стать самої людини, а не окрему властивість зв'язку.
    const gender = role === 'Батько' ? 'Чоловік' : role === 'Мати' ? 'Жінка' : '';
    const target: string = unknown ? '' : who || await createNamed(c.kind, name, { gender: mode === 'parent' ? gender : '' });
    if (!unknown && !target) return; // створення скасовано
    if (target === c.id) return toast('Це той самий запис.');
    const relative = target ? get(target) : null;
    if (mode === 'parent' && relative && !relative.gender && gender) patch(relative.id, { gender });
    let error: string | null = null;
    if (mode === 'parent') error = addParent(c.id, target, unknown ? role : '', nature);
    if (mode === 'partner') error = addPartner(c.id, target, { nature });
    if (mode === 'sibling') {
      if (!(await agree(conflictsOf(c.id, target, nature, twin)))) return;
      setSibling(c.id, target, { nature, twin });
    }
    if (mode === 'child') {
      error = addParent(target, c.id, '', nature);
      if (!error && other) {
        const mine = roleByGender(c.gender);
        error = addParent(target, other === '?' ? '' : other, other !== '?' ? '' : mine === 'Батько' ? 'Мати' : mine === 'Мати' ? 'Батько' : '', '');
      }
    }
    if (error) toast(error);
    else if (mode === 'parent' || mode === 'child') warnAbout(mode === 'child' ? target : c.id);
    close();
  };
  const ready = who !== '' || name.trim() !== '';
  return (
    <div className="card">
      <div className="form">
        <div className="field">
          <label htmlFor="kin-who">Хто</label>
          <Select id="kin-who" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{c.kind === 'god' ? 'Нове божество' : 'Новий персонаж'}</option>
            {mode === 'parent' && <option value="?">Невідомий</option>}
            {people.map((p) => <option key={p.id} value={p.id}>{shown(p)}</option>)}
          </Select>
        </div>
        {who === '' && (
          <div className="field">
            <label htmlFor="kin-name">{c.kind === 'god' ? 'Ім’я нового божества' : 'Ім’я нового персонажа'}</label>
            <input id="kin-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) void save(); }} />
          </div>
        )}
        {mode === 'parent' && (chosen?.gender ? (
          <div className="field">
            <span className="lbl">Ким є</span>
            <span className="muted">{roleByGender(chosen.gender) || 'Батько/мати'}</span>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="kin-role">Ким є</label>
            <Select id="kin-role" value={role} onChange={(e) => setRole(e.target.value)}><option value="">не вказано</option><option>Батько</option><option>Мати</option></Select>
            {!unknown && <span className="hint">Вибір запише стать: чоловік або жінка.</span>}
          </div>
        ))}
        {mode === 'child' && (
          <div className="field">
            <label htmlFor="kin-other">Другий із батьків</label>
            <Select id="kin-other" value={other} onChange={(e) => setOther(e.target.value)}>
              <option value="">не вказувати</option>
              <option value="?">Невідомий</option>
              {partners.map((p) => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
              {people.filter((p) => !partners.some((x) => x.id === p.id)).map((p) => <option key={p.id} value={p.id}>{shown(p)}</option>)}
            </Select>
          </div>
        )}
        {mode === 'sibling' && (
          <React.Fragment>
            <div className="field">
              <label htmlFor="kin-sib">Вид спорідненості</label>
              <Select id="kin-sib" value={nature} onChange={(e) => setNature(e.target.value)}>
                <option value="">не уточнено</option>
                {SIBLING_NATURE.map((n) => <option key={n}>{n}</option>)}
              </Select>
              {nature && <span className="hint">{SIBLING_MEANING[nature]}</span>}
            </div>
            <div className="field"><label className="check"><input type="checkbox" checked={twin} onChange={(e) => setTwin(e.target.checked)} /> близнюки</label></div>
          </React.Fragment>
        )}
        {mode !== 'sibling' && (
          <div className="field">
            <label htmlFor="kin-nature">{mode === 'partner' ? 'Вид союзу' : 'Вид спорідненості'}</label>
            <Select id="kin-nature" value={nature} onChange={(e) => setNature(e.target.value)}>
              {mode !== 'partner' && <option value="">не вказано</option>}
              {(mode === 'partner' ? PARTNER_NATURE : PARENT_NATURE).map((n) => <option key={n}>{n}</option>)}
            </Select>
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
  ? <button className="linklike name" onClick={() => go(hrefFor(r.other!))}>{nameOf(r.other)}</button>
  : <span className="muted name">Невідомий</span>;

function Pick({ rec, field, options, label, empty }: { rec: Entity; field: string; options: string[]; label: string; empty: string }) {
  return (
    <Select aria-label={label} value={rec[field]} onChange={(e) => patch(rec.id, { [field]: e.target.value })}>
      <option value="">{empty}</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </Select>
  );
}

/** Роль видно за статтю; якщо стать не вказана, її можна задати тут же. */
function Role({ r }: { r: Rel }) {
  if (!r.other) return <Pick rec={r.rec!} field="role" options={['Батько', 'Мати']} label="Роль невідомого" empty="Батько/мати" />;
  const role = parentRole(r.rec!);
  if (role || r.other.gender === 'Інше') return <span className="kin-role">{role || 'Батько/мати'}</span>;
  return (
    <Select className="kin-role" aria-label={`Стать: ${nameOf(r.other)}`} value="" onChange={(e) => e.target.value && patch(r.other!.id, { gender: e.target.value })}>
      <option value="">Батько/мати</option>
      <option value="Чоловік">вказати: чоловік</option>
      <option value="Жінка">вказати: жінка</option>
    </Select>
  );
}

/** Рядок брата чи сестри: вид, близнюцтво, підстава та суперечності. */
function Sibling({ c, r }: { c: Entity; r: Rel }) {
  const o = r.other!;
  const info = siblingInfo(c.id, o.id);
  const change = async (data: { nature?: string; twin?: boolean }) => {
    const nature = data.nature ?? info.rec?.nature ?? '', twin = data.twin ?? info.twin;
    const known = new Set(info.conflicts);
    if (!(await agree(conflictsOf(c.id, o.id, nature, twin).filter((x) => !known.has(x))))) return;
    // Без виду й близнюцтва запис поверх спільних батьків нічого не додає: прибираємо його.
    if (!nature && !twin && info.derived !== null && info.rec) siblingRecords(c.id, o.id).forEach((k) => removeKin(k.id));
    else setSibling(c.id, o.id, data);
  };
  const remove = () => {
    siblingRecords(c.id, o.id).forEach((k) => removeKin(k.id));
    toast(info.derived !== null ? 'Ручний запис прибрано. Спорідненість лишається: її задають спільні батьки.' : 'Зв’язок прибрано. Він лежить у кошику.');
  };
  const own = info.rec?.nature || '';
  return (
    <div className="kin-row sibling" data-sibling={o.id}>
      <Who r={r} />
      <Select aria-label={`Вид спорідненості: ${nameOf(o)}`} value={own} onChange={(e) => void change({ nature: e.target.value })}>
        <option value="">{info.derived ? `за батьками: ${info.derived.toLocaleLowerCase('uk')}` : 'не уточнено'}</option>
        {[...SIBLING_NATURE, ...(own && !(SIBLING_NATURE as readonly string[]).includes(own) ? [own] : [])].map((n) => <option key={n}>{n}</option>)}
      </Select>
      <label className="check"><input type="checkbox" checked={info.twin} aria-label={`Близнюки: ${nameOf(o)}`} onChange={(e) => void change({ twin: e.target.checked })} /> близнюки</label>
      {siblingRecord(c.id, o.id) && <button className="chip-x" aria-label={`Прибрати зв’язок: ${nameOf(o)}`} title="Прибрати ручний запис" onClick={remove}><Icon name="close" size={13} /></button>}
      <span className="basis">{[info.nature && upper(SIBLING_MEANING[info.nature] || ''), info.basis.length ? `Підстава: ${info.basis.join('; ')}` : ''].filter(Boolean).join('. ')}</span>
      {info.conflicts.map((x) => <span className="clash" role="note" key={x}><Icon name="warn" size={14} /> Суперечність: {x}</span>)}
    </div>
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
          <Role r={r} />
          <Pick rec={r.rec!} field="nature" options={PARENT_NATURE} label="Вид спорідненості" empty="вид?" />
          <label className="check"><input type="checkbox" checked={!!r.rec!.legit} onChange={(e) => patch(r.rec!.id, { legit: e.target.checked ? 'Позашлюбна' : '' })} /> позашлюбна дитина</label>
          <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}><Icon name="close" size={13} /></button>
        </div>
      ))} />
      <Group title="Партнери та шлюби" m="partner" add="Додати партнера" rows={f.partners.map((r) => (
        <div className="kin-row" key={r.rec!.id}>
          <Who r={r} />
          <Pick rec={r.rec!} field="nature" options={PARTNER_NATURE} label="Вид союзу" empty="вид?" />
          <input aria-label="Початок союзу" placeholder="з (дата)" value={r.rec!.start} onChange={(e) => patch(r.rec!.id, { start: e.target.value })} />
          <input aria-label="Кінець союзу" placeholder="до (дата)" value={r.rec!.end} onChange={(e) => patch(r.rec!.id, { end: e.target.value })} />
          <Pick rec={r.rec!} field="ended" options={PARTNER_ENDED} label="Чим завершився" empty="триває або невідомо" />
          <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}><Icon name="close" size={13} /></button>
        </div>
      ))} />
      <Group title="Діти" m="child" add="Додати дитину" rows={f.children.map((r) => (
        <div className="kin-row" key={r.rec!.id}>
          <Who r={r} />
          <Pick rec={r.rec!} field="nature" options={PARENT_NATURE} label="Вид спорідненості" empty="вид?" />
          <span className="muted">{familyOf(r.other!.id).parents.filter((p) => p.other?.id !== c.id).map((p) => (p.other ? nameOf(p.other) : 'невідомий')).join(', ')}</span>
          <button className="chip-x" aria-label="Прибрати зв’язок" onClick={() => remove(r)}><Icon name="close" size={13} /></button>
        </div>
      ))} />
      <Group title="Брати та сестри" m="sibling" add="Додати брата чи сестру" rows={f.siblings.filter((r) => r.other).map((r) => <Sibling key={r.other!.id} c={c} r={r} />)} />
    </div>
  );
}
