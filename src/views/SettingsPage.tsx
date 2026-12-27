// Налаштування: категорії з описом, що згортаються й пам’ятають свій стан. Працює і в головному меню
// (без відкритого всесвіту), і в робочому просторі.
import React, { useSyncExternalStore } from 'react';
import { list, patch, create, trash, restore, project, projectName, setProject, newId, everything, nameOf, status, settings } from '../lib/store';
import { applyScale, session, toMenu } from '../lib/session';
import { Field, confirmBox, toast, oops, go, usePref } from '../ui';
import type { Era } from '../lib/dates';
import { SOUNDS, GROUP_PREF, DEFAULT_VOLUME, DEFAULT_AMBIENT_VOLUME, preview, previewAmbient, setAmbient, ambientState, onAmbient, type Group, type SoundName } from '../lib/sounds';
import { moving, systemReduced, type Motion } from '../lib/motion';
import { onPrefs } from '../lib/prefs';
import { backup } from '../lib/store';
import { saveFile } from '../files';
import Select from './Select';
import Fold from './Fold';
import Icon, { type IconName } from './Icon';
import { Account, SettingsTransfer } from './AccountPage';
import { Updates } from './UpdatesPage';
import { when } from './Extras';

export const OPTIONAL: [string, string][] = [['chars', 'Персонажі'], ['dyns', 'Династії'], ['rels', 'Релігії'], ['peoples', 'Народи та раси'], ['history', 'Історія'], ['places', 'Географія'], ['orgs', 'Організації'], ['obsidian', 'Obsidian'], ['sync', 'Синхронізація']];

/* ---------- Рядки налаштувань ---------- */
function Row({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return <div className="set-row"><div className="set-text"><span>{label}</span>{hint && <small>{hint}</small>}</div><div className="set-control">{children}</div></div>;
}
function Choice<T>({ label, hint, pref, initial, options, after }: { label: string; hint?: React.ReactNode; pref: string; initial: T; options: [T, string][]; after?: () => void }) {
  const [value, set] = usePref<T>(pref, initial);
  return (
    <Row label={label} hint={hint}>
      <Select aria-label={label} value={JSON.stringify(value)} onChange={(e) => { set(JSON.parse(e.target.value)); after?.(); }}>
        {options.map(([v, t]) => <option key={t} value={JSON.stringify(v)}>{t}</option>)}
      </Select>
    </Row>
  );
}
function Switch({ label, hint, pref, initial, disabled, after }: { label: string; hint?: React.ReactNode; pref: string; initial: boolean; disabled?: boolean; after?: (v: boolean) => void }) {
  const [value, set] = usePref<boolean>(pref, initial);
  return (
    <label className={`set-row${disabled ? ' dim' : ''}`}>
      <span className="set-text"><span>{label}</span>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="switch" aria-label={label} checked={value} disabled={disabled} onChange={(e) => { set(e.target.checked); after?.(e.target.checked); }} />
    </label>
  );
}
function Volume({ label, pref, initial, disabled, after }: { label: string; pref: string; initial: number; disabled?: boolean; after?: () => void }) {
  const [value, set] = usePref<number>(pref, initial);
  return (
    <Row label={label}>
      <input type="range" min="0" max="100" step="5" aria-label={label} value={Math.round(value * 100)} disabled={disabled}
        onChange={(e) => set(Number(e.target.value) / 100)} onPointerUp={after} onKeyUp={after} />
      <span className="num">{Math.round(value * 100)}%</span>
    </Row>
  );
}

/* ---------- Категорії ---------- */
function Look() {
  return (
    <React.Fragment>
      <Choice label="Тема" pref="theme" initial="dark" options={[['dark', 'темна'], ['parchment', 'пергаментна']]} />
      <Choice label="Масштаб інтерфейсу" pref="ui-scale" initial={1} after={applyScale} options={[[0.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']]} />
      <Choice label="Сімейні дерева: фон" pref="tree-light" initial={true} options={[[true, 'пергамент'], [false, 'темний']]} />
      <Choice label="Портрети в деревах" pref="tree-portraits" initial={true} options={[[true, 'показувати'], [false, 'сховати']]} />
    </React.Fragment>
  );
}

const GROUPS: [Group, string, string][] = [
  ['buttons', 'Звуки кнопок', 'Кнопки, вибір зі списку, перемикачі.'],
  ['interface', 'Звуки інтерфейсу', 'Меню, вікна, перехід між розділами.'],
  ['saves', 'Звуки збереження та підтвердження', 'Новий запис, збережений текст, видалення, помилка. Під час набору тексту програма мовчить.'],
];
function Sounds() {
  const [on] = usePref('snd', true);
  const [amb] = usePref('amb', false);
  const state = useSyncExternalStore(onAmbient, ambientState);
  return (
    <React.Fragment>
      <Switch label="Звуки програми" hint="Вимикає всі короткі звуки одразу. Атмосфера керується окремо." pref="snd" initial={true} after={(v) => v && setTimeout(() => preview('on'), 60)} />
      <Volume label="Загальна гучність" pref="snd-volume" initial={DEFAULT_VOLUME} disabled={!on} after={() => preview('pick')} />
      {GROUPS.map(([g, label, hint]) => (
        <div className="set-group" key={g}>
          <Switch label={label} hint={hint} pref={GROUP_PREF[g]} initial={true} disabled={!on} />
          <div className="samples" data-silent aria-label={`Прослухати: ${label}`}>
            {(Object.keys(SOUNDS) as SoundName[]).filter((n) => SOUNDS[n].group === g).map((n) => <button key={n} className="chip toggle" onClick={() => preview(n)}>▸ {SOUNDS[n].label}</button>)}
          </div>
        </div>
      ))}
      <h4>Фонова атмосфера</h4>
      <Switch label="Вітер і листя" hint="Дуже тихий природний фон без мелодії." pref="amb" initial={false} after={(v) => setAmbient(v)} />
      <Volume label="Гучність атмосфери" pref="amb-volume" initial={DEFAULT_AMBIENT_VOLUME} />
      <Switch label="Починати разом із програмою" hint="Якщо вимкнути, атмосфера сама не заграє: її вмикає кнопка з нотою вгорі." pref="amb-auto" initial={true} disabled={!amb} />
      <Choice label="Коли вікно згорнуте" pref="amb-away" initial="pause" options={[['pause', 'стихати'], ['play', 'грати далі']]} />
      {!amb && <div className="row" data-silent><button className="btn small" onClick={previewAmbient}>{state === 'preview' ? 'Зупинити' : 'Прослухати 12 секунд'}</button></div>}
    </React.Fragment>
  );
}

function Animations() {
  const [motion, setMotion] = usePref<Motion>('motion', 'system');
  const on = useSyncExternalStore(onPrefs, moving);
  return (
    <React.Fragment>
      <Choice<Motion> label="Усі анімації" pref="motion" initial="system" options={[['system', 'як у системі'], ['on', 'увімкнено'], ['off', 'вимкнено']]} />
      {motion === 'system' && systemReduced() && (
        <p className="set-note">У Windows вимкнено «Ефекти анімації», тому зараз програма рухів не показує. <button className="btn small" onClick={() => setMotion('on')}>Усе одно ввімкнути</button></p>
      )}
      <Choice label="Швидкість" pref="speed" initial="normal" options={[['slow', 'повільна'], ['normal', 'стандартна'], ['fast', 'швидка']]} />
      <Switch label="Декоративні ефекти" hint="Поступова поява карток, м’які тіні під час наведення." pref="decor" initial={true} disabled={!on} />
      <Choice label="Анімація запуску" hint="Книга, що розгортається під час запуску." pref="intro" initial={true} options={[[true, 'увімкнена'], [false, 'вимкнена']]} />
      <Switch label="Полегшений режим" hint="Для слабших комп’ютерів: без фактури паперу, тіней і декоративних ефектів." pref="lite" initial={false} />
    </React.Fragment>
  );
}

function Workspace({ world }: { world: boolean }) {
  return (
    <React.Fragment>
      <Choice label="Після запуску та входу" pref="start" initial="menu" options={[['menu', 'завжди показувати головне меню'], ['last', 'відкривати останній всесвіт']]} />
      <Choice label="Хронологія держави" pref="dir" initial="v" options={[['v', 'вертикальна'], ['h', 'горизонтальна']]} />
      <Choice label="Атлас часу" pref="atlas-dir" initial="h" options={[['h', 'горизонтальний'], ['v', 'вертикальний']]} />
      {world && <div className="row"><button className="btn" onClick={() => void toMenu().catch(oops)}>До головного меню</button></div>}
    </React.Fragment>
  );
}

function Data({ world }: { world: boolean }) {
  const save = async () => { await saveFile(`Едір - Тендаріс ${new Date().toISOString().slice(0, 10)}.json`, await backup()); };
  return (
    <React.Fragment>
      {world ? (
        <React.Fragment>
          <Row label="Резервні копії" hint="Файл копії, знімки бази, кошик, журнал змін.">
            <button className="btn small" onClick={() => void save().catch(oops)}>Зберегти копію…</button><button className="btn small ghost" onClick={() => go('backups')}>Відкрити</button>
          </Row>
          <Row label="Синхронізація" hint={settings.syncFolder ? `Папка: ${settings.syncFolder}${settings.lastSync ? `. Востаннє: ${when(settings.lastSync)}` : ''}` : 'Папку обміну ще не вказано.'}>
            <button className="btn small ghost" onClick={() => go('sync')}>Відкрити</button>
          </Row>
          <Row label="Obsidian" hint="Експорт та імпорт нотаток."><button className="btn small ghost" onClick={() => go('obsidian')}>Відкрити</button></Row>
          <Row label="Де лежать дані" hint={<span className="path">{status.dataDir}</span>}>{null}</Row>
          <p className="hint">Оновлення програми цю папку не чіпає.</p>
        </React.Fragment>
      ) : <p className="hint">Копії, синхронізація та Obsidian належать конкретному всесвіту: відкрийте його, щоб побачити їх тут.</p>}
      <h4>Перенесення налаштувань</h4>
      <SettingsTransfer />
    </React.Fragment>
  );
}

function World() {
  const eras: Era[] = project()?.eras || [];
  const hidden: string[] = project()?.hidden || [];
  const setEra = (id: string, c: Partial<Era>) => setProject({ eras: eras.map((e) => (e.id === id ? { ...e, ...c } : e)) });
  const removeCategory = async (id: string, name: string) => {
    if (!(await confirmBox({ title: `Видалити категорію «${name}»?`, text: 'Категорія та її записи будуть приховані разом із нею. Повернути можна з кошика.' }))) return;
    trash(id);
    toast('Категорію перенесено в кошик', { label: 'Повернути', run: () => restore(id) });
  };
  const wipe = async () => {
    if (!(await confirmBox({ title: 'Перенести весь проєкт у кошик?', text: 'Спершу радимо зберегти повну копію.', requireWord: 'ВИДАЛИТИ', ok: 'Перенести в кошик' }))) return;
    everything().filter((e) => !e.del && e.kind !== 'project').forEach((e) => trash(e.id));
    toast('Проєкт у кошику');
  };
  return (
    <React.Fragment>
      <Field label="Назва вашого всесвіту" value={projectName()} onChange={(v: string) => setProject({ name: v })} placeholder="необов’язково" />
      <Field label="Короткий опис (видно в головному меню)" value={project()?.about || ''} onChange={(v: string) => setProject({ about: v.slice(0, 400) })} long rows={1} placeholder="необов’язково" />

      <h4>Літочислення</h4>
      <p className="hint">Дати пишуться довільно. Якщо у вас кілька епох, вкажіть, з якого року спільної шкали починається кожна. Тоді «5 рік» певної епохи стане на правильне місце на атласі. Для епохи, що рахується назад, позначте це.</p>
      {eras.map((e) => (
        <div className="row era" key={e.id}>
          <input aria-label="Назва епохи" placeholder="Назва епохи, як у ваших датах" value={e.name} onChange={(x) => setEra(e.id, { name: x.target.value })} />
          <input aria-label="Рік початку на спільній шкалі" className="year-input" inputMode="numeric" placeholder="з року" value={e.offset} onChange={(x) => setEra(e.id, { offset: x.target.value })} />
          <label className="check"><input type="checkbox" checked={e.back} onChange={(x) => setEra(e.id, { back: x.target.checked })} /> рахується назад</label>
          <button className="btn small ghost" onClick={() => setProject({ eras: eras.filter((x) => x.id !== e.id) })}>Прибрати</button>
        </div>
      ))}
      <button className="btn" onClick={() => setProject({ eras: [...eras, { id: newId('r'), name: '', offset: '', back: false }] })}>Додати епоху</button>

      <h4>Розділи в меню</h4>
      <p className="hint">Непотрібні можна сховати. Записи в них не зникають.</p>
      <div className="row">
        {OPTIONAL.map(([k, label]) => (
          <label className="check" key={k}><input type="checkbox" checked={!hidden.includes(k)} onChange={(e) => setProject({ hidden: e.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k] })} /> {label}</label>
        ))}
      </div>

      <h4>Власні категорії</h4>
      <p className="hint">Свій вид записів зі своїми полями, якщо готових розділів замало.</p>
      {list('category').map((c) => {
        const fields = c.fields as { id: string; label: string; long: boolean }[];
        const set = (next: typeof fields) => patch(c.id, { fields: next });
        return (
          <div className="card" key={c.id}>
            <Field label="Назва категорії" value={c.name} onChange={(v: string) => patch(c.id, { name: v })} />
            {fields.map((f) => (
              <div className="row era" key={f.id}>
                <input aria-label="Назва поля" placeholder="Назва поля" value={f.label} onChange={(e) => set(fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)))} />
                <label className="check"><input type="checkbox" checked={f.long} onChange={(e) => set(fields.map((x) => (x.id === f.id ? { ...x, long: e.target.checked } : x)))} /> довгий текст</label>
                <button className="btn small ghost" onClick={() => set(fields.filter((x) => x.id !== f.id))}>Прибрати</button>
              </div>
            ))}
            <div className="row">
              <button className="btn small" onClick={() => set([...fields, { id: newId('f'), label: '', long: false }])}>Додати поле</button>
              <span className="spacer" />
              <button className="btn small danger ghost" onClick={() => removeCategory(c.id, nameOf(c))}>Видалити категорію</button>
            </div>
          </div>
        );
      })}
      <button className="btn" onClick={() => create('category')}>Створити категорію</button>

      <h4>Небезпечна дія</h4>
      <button className="btn danger ghost" onClick={wipe}>Очистити весь проєкт</button>
    </React.Fragment>
  );
}

const CATEGORIES: { id: string; icon: IconName; title: string; about: string; open?: boolean; needsWorld?: boolean; body: (p: { world: boolean }) => React.ReactElement }[] = [
  { id: 'look', icon: 'look', title: 'Зовнішній вигляд', about: 'Тема, масштаб, вигляд сімейних дерев.', open: true, body: Look },
  { id: 'sounds', icon: 'sound', title: 'Звуки', about: 'Гучність, групи звуків, фонова атмосфера.', body: Sounds },
  { id: 'motion', icon: 'motion', title: 'Анімації', about: 'Швидкість, декоративні ефекти, заставка.', body: Animations },
  { id: 'workspace', icon: 'desk', title: 'Робочий простір', about: 'Що відкривати після входу, напрям хронологій.', body: Workspace },
  { id: 'world', icon: 'world', title: 'Цей всесвіт', about: 'Назва, опис, літочислення, розділи, власні категорії.', open: true, needsWorld: true, body: World },
  { id: 'data', icon: 'data', title: 'Дані та резервні копії', about: 'Копії, синхронізація, Obsidian, перенесення налаштувань.', body: Data },
  { id: 'account', icon: 'account', title: 'Акаунт', about: 'Нікнейм, пароль, хмарні папки, вихід.', body: () => <Account /> },
  { id: 'updates', icon: 'update', title: 'Оновлення', about: 'Версія, перевірка оновлень, список змін.', body: () => <Updates /> },
];

function Category({ id, icon, title, about, open = false, world, body: Body }: (typeof CATEGORIES)[number] & { world: boolean }) {
  const [shown] = usePref<boolean>(`fold:settings.${id}`, open);
  return (
    <Fold id={`settings.${id}`} initial={open} className="category" anchor={`set-${id}`}
      summary={<React.Fragment><span className="cat-icon"><Icon name={icon} /></span><span className="cat-text"><strong>{title}</strong><small>{about}</small></span></React.Fragment>}>
      <div className="cat-body">{shown && <Body world={world} />}</div>
    </Fold>
  );
}

export default function SettingsPage() {
  const world = session.phase === 'ready';
  const shown = CATEGORIES.filter((c) => world || !c.needsWorld);
  const jump = (id: string) => {
    const el = document.getElementById(`set-${id}`) as HTMLDetailsElement | null;
    if (!el) return;
    el.open = true;
    requestAnimationFrame(() => el.scrollIntoView({ behavior: moving() ? 'smooth' : 'auto', block: 'start' }));
  };
  return (
    <div className="page settings">
      <h1>Налаштування</h1>
      <p className="hint">{world ? 'Усе, крім категорії «Цей всесвіт», належить лише вашому акаунту.' : 'Параметри вашого акаунта: в інших акаунтів на цьому комп’ютері вони свої.'}</p>
      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Категорії налаштувань">
          {shown.map((c) => <button key={c.id} onClick={() => jump(c.id)}><Icon name={c.icon} size={17} /> {c.title}</button>)}
        </nav>
        <div className="settings-list">{shown.map((c) => <Category key={c.id} {...c} world={world} />)}</div>
      </div>
    </div>
  );
}
