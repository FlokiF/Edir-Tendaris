// Налаштування: категорії з описом, що згортаються й пам’ятають свій стан. Працює і в головному меню
// (без відкритого всесвіту), і в робочому просторі.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { trash, project, projectName, setProject, newId, everything, status, settings } from '../lib/store';
import { applyScale, session, toMenu } from '../lib/session';
import { Field, confirmBox, toast, oops, go, usePref } from '../ui';
import type { Era } from '../lib/dates';
import { SOUNDS, CUES, type Cue, GROUP_PREF, VOLUME_PREF, DEFAULT_GROUP_VOLUME, DEFAULT_VOLUME, DEFAULT_AMBIENT_VOLUME, DEFAULT_SCENES, preview, previewAmbient, setAmbient, resetSounds, previewTyping, PENS, type PenKind, ambientState, ambientScene, onAmbient, type Group, type SoundName } from '../lib/sounds';
import { SCENE_LABEL } from '../lib/ambient';
import { GROUPS as GROUP_LIST, HIDEABLE, type Area, type Scene } from '../lib/sections';
import { stepItem, stepGroup } from '../lib/nav';
import { updateState } from '../lib/updater';
import { moving, systemReduced, type Motion } from '../lib/motion';
import { onPrefs, setPref } from '../lib/prefs';
import Select from './Select';
import { Row, Choice, Switch, Volume } from './SettingRows';
import ServerPage from './ServerPage';
import DiscordPage from './DiscordPage';
import Fold from './Fold';
import Icon, { type IconName } from './Icon';
import { Account, SettingsTransfer } from './AccountPage';
import { Updates } from './UpdatesPage';
import BackupsPage from './BackupsPage';
import SyncPage from './SyncPage';
import { ModulesSettings, hasModules, useModules } from './Modules';
import ObsidianPage from './ObsidianPage';
import { Categories } from './Library';
import { useNav } from './Sidebar';
import { OwnTypes } from './Politics';
import { startsFull, setStartsFull, loadStart } from '../lib/window';
import { backend } from '../lib/backend';

/* ---------- Категорії ---------- */
/** Належить комп’ютеру, а не акаунту: вікно відкривається ще до входу. */
function StartWindow() {
  const [full, set] = useState(startsFull());
  useEffect(() => { void loadStart().then(set); }, []);
  return (
    <Row label="Вікно під час запуску" hint="F11 будь-коли перемикає повний екран і звичайне вікно. Діє для всіх акаунтів на цьому комп’ютері.">
      <Select aria-label="Вікно під час запуску" value={full ? 'full' : 'window'} onChange={(e) => { const v = e.target.value === 'full'; set(v); void setStartsFull(v).catch(oops); }}><option value="full">на весь екран</option><option value="window">звичайне вікно</option></Select>
    </Row>
  );
}
function Look() {
  return (
    <React.Fragment>
      <Choice label="Тема" pref="theme" initial="dark" options={[['dark', 'темна'], ['parchment', 'пергаментна']]} />
      <Choice label="Колір оздоблення" pref="accent" initial="gold" options={[['gold', 'золото'], ['copper', 'мідь'], ['silver', 'срібло'], ['emerald', 'смарагд'], ['azure', 'лазур']]} />
      <Choice label="Масштаб інтерфейсу" pref="ui-scale" initial={1} after={applyScale} options={[[0.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']]} />
      {backend.native && <StartWindow />}
      <Choice label="Сімейні дерева: фон" pref="tree-light" initial={true} options={[[true, 'пергамент'], [false, 'темний']]} />
      <Choice label="Портрети в деревах" pref="tree-portraits" initial={true} options={[[true, 'показувати'], [false, 'сховати']]} />
      <Choice label="Хронологія держави" pref="dir" initial="v" options={[['v', 'вертикальна'], ['h', 'горизонтальна']]} />
      <Choice label="Атлас часу" pref="atlas-dir" initial="h" options={[['h', 'горизонтальний'], ['v', 'вертикальний']]} />
      <h4>Анімації</h4>
      <Animations />
    </React.Fragment>
  );
}

const GROUPS: [Group, string, string][] = [
  ['buttons', 'Звуки кнопок', 'Кнопки, вибір зі списку, перемикачі.'],
  ['interface', 'Звуки інтерфейсу', 'Меню, вікна, перехід між розділами, переміщення вкладок.'],
  ['saves', 'Звуки збереження та підтвердження', 'Новий запис, збережений текст, видалення, помилка.'],
  ['politics', 'Звуки політичних подій', 'Війна, мир, союз, торгівля, угоди. Лунають лише тоді, коли ви щось змінюєте, а не під час перегляду.'],
  ['typing', 'Звук написання', 'Кожна літера — риска пера: дотик, шаркання, затухання. Під час швидкого набору рука легшає, і гучність лишається рівною.'],
  ['erasing', 'Звук стирання', 'М’яке зішкрібання чорнила, коли ви видаляєте текст.'],
];
const AREAS: [Area, string][] = [['menu', 'Головне меню'], ['realm', 'Державотворення й персонажі'], ['trees', 'Дерева родоводів'], ['myth', 'Міфологія та сутності'], ['history', 'Літопис та історія'], ['library', 'Бібліотека знань']];
function Sounds() {
  const [on] = usePref('snd', true);
  const [typing] = usePref('snd-typing', true);
  const [off, setOff] = usePref<Cue[]>('snd-politics-off', []);
  const [scene] = usePref<Scene | 'off'>('amb-scene', 'forest');
  const [amb] = usePref('amb', false);
  const [context] = usePref('amb-context', true);
  const [scenes, setScenes] = usePref<Partial<Record<Area, Scene | 'off'>>>('amb-scenes', {});
  const state = useSyncExternalStore(onAmbient, () => `${ambientState()}:${ambientScene() || ''}`);
  const reset = async () => { if (await confirmBox({ title: 'Повернути типові звуки?', text: 'Гучність, групи звуків і атмосфера розділів стануть такими, як одразу після встановлення.', ok: 'Повернути', tone: 'primary' })) resetSounds(); };
  return (
    <React.Fragment>
      <Switch label="Звуки програми" hint="Вимикає всі короткі звуки одразу. Атмосфера керується окремо." pref="snd" initial={true} after={(v) => v && setTimeout(() => preview('on'), 60)} />
      <Volume label="Загальна гучність" pref="snd-volume" initial={DEFAULT_VOLUME} disabled={!on} after={() => preview('pick')} />
      {GROUPS.map(([g, label, hint]) => (
        <div className="set-group" key={g}>
          <Switch label={label} hint={hint} pref={GROUP_PREF[g]} initial={g === 'erasing' ? typing : true} disabled={!on} />
          <Volume label={`Гучність: ${label.toLocaleLowerCase('uk')}`} pref={VOLUME_PREF[g]} initial={DEFAULT_GROUP_VOLUME[g]} disabled={!on} after={() => preview(g === 'politics' ? 'polTreaty' : g === 'typing' ? 'quill1' : g === 'erasing' ? 'erase1' : g === 'saves' ? 'confirm' : g === 'interface' ? 'tab' : 'tap')} />
          {g === 'politics' && <Row label="Які події озвучувати"><div className="chips">{CUES.map(([k, name]) => <button key={k} className="chip toggle" aria-pressed={!off.includes(k)} disabled={!on} onClick={() => setOff(off.includes(k) ? off.filter((x) => x !== k) : [...off, k])}>{name}</button>)}</div></Row>}
          {g === 'typing' && (
            <React.Fragment>
              <Choice<PenKind> label="Перо" pref="snd-pen" initial="quill" options={(Object.keys(PENS) as PenKind[]).map((k) => [k, PENS[k].label])} after={() => setTimeout(previewTyping, 80)} />
              <Row label="Як звучить набір" hint="Одна літера, кілька слів спокійно, речення швидко."><span data-silent><button className="btn small" onClick={previewTyping}><Icon name="sound" size={14} /> Прослухати</button></span></Row>
            </React.Fragment>
          )}
          <div className="samples" data-silent aria-label={`Прослухати: ${label}`}>
            {(Object.keys(SOUNDS) as SoundName[]).filter((n) => SOUNDS[n].group === g).map((n) => <button key={n} className="chip toggle" onClick={() => preview(n)}><Icon name="sound" size={13} /> {SOUNDS[n].label}</button>)}
          </div>
        </div>
      ))}
      <h4>Фонова атмосфера</h4>
      <Switch label="Фонова атмосфера" hint="Дуже тихе тло без мелодії, своє для кожного розділу." pref="amb" initial={false} after={(v) => setAmbient(v)} />
      <Volume label="Гучність атмосфери" pref="amb-volume" initial={DEFAULT_AMBIENT_VOLUME} />
      <Switch label="Змінювати за розділом" hint="Якщо вимкнути, усюди звучить одна атмосфера." pref="amb-context" initial={true} disabled={!amb} />
      {!context && <Row label="Одна для всіх розділів"><SceneSelect />
        <span data-silent><button className="icon-btn" title="Прослухати 12 секунд" aria-label="Прослухати атмосферу" disabled={scene === 'off'} aria-pressed={state === `preview:${scene}`} onClick={() => previewAmbient(scene as Scene)}><Icon name="sound" size={16} /></button></span></Row>}
      {context && AREAS.map(([a, label]) => (
        <Row key={a} label={label}>
          <Select aria-label={`Атмосфера: ${label}`} value={scenes[a] ?? DEFAULT_SCENES[a]} onChange={(e) => setScenes({ ...scenes, [a]: e.target.value as Scene | 'off' })}>
            {(Object.keys(SCENE_LABEL) as Scene[]).map((s) => <option key={s} value={s}>{SCENE_LABEL[s]}</option>)}
            <option value="off">без звуку</option>
          </Select>
          <span data-silent><button className="icon-btn" title="Прослухати 12 секунд" aria-label={`Прослухати: ${label}`} disabled={(scenes[a] ?? DEFAULT_SCENES[a]) === 'off'} aria-pressed={state === `preview:${scenes[a] ?? DEFAULT_SCENES[a]}`} onClick={() => previewAmbient((scenes[a] ?? DEFAULT_SCENES[a]) as Scene)}><Icon name="sound" size={16} /></button></span>
        </Row>
      ))}
      <Switch label="Починати разом із програмою" hint="Якщо вимкнути, атмосфера сама не заграє: її вмикає кнопка з нотою вгорі." pref="amb-auto" initial={true} disabled={!amb} />
      <Choice label="Коли вікно згорнуте" pref="amb-away" initial="pause" options={[['pause', 'стихати'], ['play', 'грати далі']]} />
      <div className="row"><button className="btn" onClick={() => void reset()}><Icon name="reset" size={15} /> Повернути типові звуки</button></div>
    </React.Fragment>
  );
}

function SceneSelect() {
  const [scene, set] = usePref<Scene | 'off'>('amb-scene', 'forest');
  return <Select aria-label="Атмосфера для всіх розділів" value={scene} onChange={(e) => set(e.target.value as Scene | 'off')}>{(Object.keys(SCENE_LABEL) as Scene[]).map((s) => <option key={s} value={s}>{SCENE_LABEL[s]}</option>)}<option value="off">без звуку</option></Select>;
}
function PantheonSettings() {
  return (
    <React.Fragment>
      <p className="hint">Форма, тло, затемнення й рівні свої в кожної ієрархії: вони в розділі «Ієрархія пантеону», кнопка «Форма й тло».</p>
      <Switch label="Титул під іменем" hint="Якщо в місця є власний підпис, показується він." pref="pan-titles" initial={true} />
      <Switch label="Сфера впливу під іменем" pref="pan-domain" initial={false} />
      <Switch label="Підказка під час наведення" hint="Титули, сфера впливу, батьки й початок біографії." pref="pan-hover" initial={true} />
      <Switch label="Додаткові зв’язки" hint="Лінії підпорядкування, союзу, суперництва, які ви додали самі." pref="pan-links" initial={true} />
      <Switch label="Вільні місця під час перегляду" hint="Для тих, хто може лише переглядати всесвіт." pref="pan-empty" initial={true} />
    </React.Fragment>
  );
}
function PoliticsSettings({ world }: { world: boolean }) {
  return (
    <React.Fragment>
      <Switch label="Підписи відносин на мапі" pref="pol-labels" initial={true} />
      <Switch label="Завершені відносини" hint="Блідими лініями поруч із чинними." pref="pol-ended" initial={false} />
      <Switch label="Ставлення знаті під державою" pref="pol-mood" initial={true} />
      <Switch label="Одразу записувати в хронологію" hint="Типовий стан прапорця «додати подію в хронології обох держав»." pref="pol-event" initial={true} />
      <h4>Свої види відносин</h4>
      {world ? <OwnTypes /> : <Closed />}
      <p className="hint">Звуки політичних подій налаштовуються в категорії «Звуки та атмосфера».</p>
    </React.Fragment>
  );
}

function Animations() {
  const [motion, setMotion] = usePref<Motion>('motion', 'system');
  const on = useSyncExternalStore(onPrefs, moving);
  return (
    <React.Fragment>
      <Choice<Motion> label="Усі анімації" hint="«Зменшено» лишає тільки м’яку появу, без зсувів." pref="motion" initial="system" options={[['system', 'як у системі'], ['on', 'увімкнено'], ['less', 'зменшено'], ['off', 'вимкнено']]} />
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

/** Порядок вкладок кнопками: те саме, що й перетягування, але доступне з клавіатури та дотиком. */
function Navigation({ world }: { world: boolean }) {
  const { layout, save, item, changed } = useNav();
  const visible = (id: string) => !!item(id);
  return (
    <React.Fragment>
      <Choice label="Після запуску та входу" pref="start" initial="menu" options={[['menu', 'завжди показувати головне меню'], ['last', 'відкривати останній всесвіт']]} />
      <Choice label="Бічна панель" pref="nav-mode" initial="full" options={[['full', 'з назвами'], ['icons', 'лише іконки']]} />
      <h4>Порядок вкладок</h4>
      <p className="hint">Вкладки й групи можна також перетягувати просто на бічній панелі. Стрілка на краю групи переносить вкладку в сусідню.</p>
      {layout.map((g, gi) => (
        <div className="nav-edit" key={g.id}>
          <div className="nav-edit-row head"><Icon name={GROUP_LIST.find((x) => x.id === g.id)!.icon as IconName} size={16} /><strong>{GROUP_LIST.find((x) => x.id === g.id)!.label}</strong><span className="spacer" />
            <button className="icon-btn" title="Групу вище" aria-label={`Групу вище: ${GROUP_LIST.find((x) => x.id === g.id)!.label}`} disabled={!gi} onClick={() => save(stepGroup(layout, g.id, -1))}><Icon name="up" size={15} /></button>
            <button className="icon-btn" title="Групу нижче" aria-label={`Групу нижче: ${GROUP_LIST.find((x) => x.id === g.id)!.label}`} disabled={gi === layout.length - 1} onClick={() => save(stepGroup(layout, g.id, 1))}><Icon name="down" size={15} /></button></div>
          {g.items.map(item).filter((x) => !!x).map((x, i, all) => (
            <div className="nav-edit-row" key={x!.id}><Icon name={x!.icon} size={16} /><span>{x!.label}</span><span className="spacer" />
              <button className="icon-btn" title="Вище" aria-label={`Вище: ${x!.label}`} disabled={!gi && !i} onClick={() => save(stepItem(layout, x!.id, -1, visible))}><Icon name="up" size={15} /></button>
              <button className="icon-btn" title="Нижче" aria-label={`Нижче: ${x!.label}`} disabled={gi === layout.length - 1 && i === all.length - 1} onClick={() => save(stepItem(layout, x!.id, 1, visible))}><Icon name="down" size={15} /></button></div>
          ))}
        </div>
      ))}
      <div className="row"><button className="btn" disabled={!changed} onClick={() => save(null)}><Icon name="reset" size={15} /> Стандартне розташування</button>
        {world && <button className="btn ghost" onClick={() => void toMenu().catch(oops)}>До головного меню</button>}</div>
    </React.Fragment>
  );
}

const Closed = () => <p className="hint">Це належить конкретному всесвіту. Відкрийте його з головного меню, і категорія запрацює.</p>;
function Data({ world }: { world: boolean }) {
  return (
    <React.Fragment>
      {world ? (
        <React.Fragment>
          <Row label="Стан збереження" hint={status.error || (status.saving ? 'Записую зміни…' : 'Усі зміни записано в базу на цьому комп’ютері.')}>{null}</Row>
          <BackupsPage />
        </React.Fragment>
      ) : <Closed />}
      <h3>Перенесення налаштувань</h3>
      <SettingsTransfer />
    </React.Fragment>
  );
}

function System() {
  const { info } = updateState;
  const system = /Windows/.test(navigator.userAgent) ? 'Windows' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'macOS' : /Linux/.test(navigator.userAgent) ? 'Linux' : 'невідома';
  return (
    <dl className="facts">
      <dt>Програма</dt><dd>Едір - Тендаріс{info ? ` ${info.version}` : ''}</dd>
      <dt>Мова</dt><dd>українська (поки єдина)</dd>
      <dt>Система</dt><dd>{system}</dd>
      {settings.deviceName && <React.Fragment><dt>Цей пристрій</dt><dd>{settings.deviceName} <button className="linklike" onClick={() => go('sync')}>змінити</button></dd></React.Fragment>}
      {status.dataDir && <React.Fragment><dt>Папка даних</dt><dd className="path">{status.dataDir}</dd></React.Fragment>}
      <dt>Звуки</dt><dd>синтезує сама програма, без сторонніх записів</dd>
      <dt>Іконки</dt><dd>Lucide, ліцензія ISC</dd>
    </dl>
  );
}

function World() {
  const eras: Era[] = project()?.eras || [];
  const hidden: string[] = project()?.hidden || [];
  const setEra = (id: string, c: Partial<Era>) => setProject({ eras: eras.map((e) => (e.id === id ? { ...e, ...c } : e)) });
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
        {HIDEABLE.map(([k, label]) => (
          <label className="check" key={k}><input type="checkbox" checked={!hidden.includes(k)} onChange={(e) => setProject({ hidden: e.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k] })} /> {label}</label>
        ))}
      </div>

      <h4>Власні категорії</h4>
      <p className="hint">Свій вид записів зі своїми полями, якщо готових розділів замало.</p>
      <Categories />

      <h4>Небезпечна дія</h4>
      <button className="btn danger ghost" onClick={wipe}>Очистити весь проєкт</button>
    </React.Fragment>
  );
}

const CATEGORIES: { id: string; icon: IconName; title: string; about: string; open?: boolean; needsWorld?: boolean; when?: () => boolean; body: (p: { world: boolean }) => React.ReactElement }[] = [
  { id: 'look', icon: 'look', title: 'Зовнішній вигляд', about: 'Тема, кольори, масштаб, анімації.', open: true, body: Look },
  { id: 'sounds', icon: 'sound', title: 'Звуки та атмосфера', about: 'Гучність, групи звуків, перо й стирання, фон для розділів.', body: Sounds },
  { id: 'pantheon', icon: 'hierarchy', title: 'Пантеон', about: 'Що показувати на схемах ієрархії богів.', body: PantheonSettings },
  { id: 'politics', icon: 'politics', title: 'Політична мапа', about: 'Підписи, завершені відносини, хронологія, свої види відносин.', body: PoliticsSettings },
  { id: 'nav', icon: 'nav', title: 'Навігація', about: 'Порядок вкладок і груп, бічна панель, що відкривати після входу.', body: Navigation },
  { id: 'world', icon: 'world', title: 'Цей всесвіт', about: 'Назва, опис, літочислення, розділи, власні категорії.', needsWorld: true, body: World },
  { id: 'data', icon: 'data', title: 'Дані та збереження', about: 'Стан збереження, резервні копії, відновлення, кошик, журнал змін.', body: Data },
  { id: 'server', icon: 'server', title: 'Сервер і учасники', about: 'Вхід на сервер, спільні всесвіти, ролі, запрошення, пристрої, копії.', body: ServerPage },
  { id: 'sync', icon: 'sync', title: 'Синхронізація', about: 'Стан цього всесвіту, зміни, що чекають, конфлікти, хто й що змінив.', body: ({ world }) => (world ? <SyncPage /> : <Closed />) },
  { id: 'obsidian', icon: 'obsidian', title: 'Obsidian', about: 'Підключення Vault, експорт, імпорт.', body: ({ world }) => (world ? <ObsidianPage /> : <Closed />) },
  { id: 'modules', icon: 'module', title: 'Доповнення', about: 'Встановлені доповнення, їхні дозволи та дані.', when: hasModules, body: () => <ModulesSettings /> },
  { id: 'discord', icon: 'discord', title: 'Активність у Discord', about: 'Що друзі бачать у вашому профілі, поки ви тут.', body: DiscordPage },
  { id: 'account', icon: 'account', title: 'Акаунт', about: 'Нікнейм, пароль, хмарні папки, вихід.', body: () => <Account /> },
  { id: 'updates', icon: 'update', title: 'Оновлення програми', about: 'Версія, перевірка оновлень, історія версій.', body: () => <Updates /> },
  { id: 'system', icon: 'system', title: 'Система', about: 'Мова, пристрій, відомості про програму.', body: System },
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

/** focus — категорія, яку треба розгорнути й показати (старі адреси: sync, backups, obsidian, account, updates, server, discord). */
export default function SettingsPage({ focus = '' }: { focus?: string }) {
  const world = session.phase === 'ready';
  useModules();
  useEffect(() => {
    if (!focus) return;
    setPref(`fold:settings.${focus}`, true);
    // Поки категорія розгортається, сторінка ще коротка: підводимо її ще раз, якщо людина сама не почала гортати.
    const show = () => document.getElementById(`set-${focus}`)?.scrollIntoView({ block: 'start' });
    const timers = [60, 260, 520].map((ms) => setTimeout(show, ms));
    const stop = () => timers.forEach(clearTimeout);
    const events = ['wheel', 'pointerdown', 'keydown'];
    events.forEach((n) => window.addEventListener(n, stop, true));
    return () => { stop(); events.forEach((n) => window.removeEventListener(n, stop, true)); };
  }, [focus]);
  const shown = CATEGORIES.filter((c) => (world || !c.needsWorld) && (!c.when || c.when()));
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
