// Налаштування: ліворуч категорії, праворуч лише вибрана з них, як у меню ігор. Працює і в головному меню
// (без відкритого всесвіту), і в робочому просторі. Адреса категорії — options-<id>.
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { trash, project, projectName, setProject, newId, everything, status, settings } from '../lib/store';
import { applyScale, session, toMenu } from '../lib/session';
import { Field, confirmBox, toast, oops, go, usePref } from '../ui';
import type { Era } from '../lib/dates';
import { SOUNDS, CUES, labelOf, type Cue, GROUP_PREF, VOLUME_PREF, DEFAULT_GROUP_VOLUME, DEFAULT_VOLUME, DEFAULT_AMBIENT_VOLUME, DEFAULT_SCENES, preview, previewAmbient, setAmbient, resetSounds, previewTyping, PENS, type PenKind, ambientState, ambientScene, onAmbient, type Group, type SoundName } from '../lib/sounds';
import { SCENE_LABEL, TECH_SCENES } from '../lib/ambient';
import { AMETHYST, THEMES, type Theme } from '../lib/theme';
import { KEYS, type Keys } from '../lib/synthTech';
import { GROUPS as GROUP_LIST, HIDEABLE, type Area, type Scene } from '../lib/sections';
import { stepItem, stepGroup } from '../lib/nav';
import { updateState } from '../lib/updater';
import { moving, systemReduced, type Motion } from '../lib/motion';
import { onPrefs, setPref } from '../lib/prefs';
import Select from './Select';
import { Row, Choice, Switch, Volume } from './SettingRows';
import ServerPage from './ServerPage';
import DiscordPage from './DiscordPage';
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
/** Тему видно ще до вибору: три мініатюри замість списку. */
function ThemePick() {
  const [theme, set] = usePref<Theme>('theme', 'dark');
  return (
    <div className="theme-pick" role="radiogroup" aria-label="Тема">
      {THEMES.map(([id, name]) => (
        <button key={id} role="radio" aria-checked={theme === id} className="theme-card" data-look={id} onClick={() => set(id)}>
          <span className="theme-view" aria-hidden="true"><i /><b /><em /></span><span>{name}</span>
        </button>
      ))}
    </div>
  );
}
/** Власні параметри аметистової теми. В інших темах вони не діють, тому й не показуються. */
function AmethystLook() {
  const reset = () => (Object.keys(AMETHYST) as (keyof typeof AMETHYST)[]).filter((k) => !['am-volume', 'am-keys', 'am-scene'].includes(k)).forEach((k) => setPref(k, AMETHYST[k]));
  return (
    <div className="set-group" data-amethyst>
      <h4>Параметри аметистової теми</h4>
      <Volume label="Фіолетове підсвічування" pref="am-glow" initial={AMETHYST['am-glow']} />
      <Volume label="Світлові контури" pref="am-light" initial={AMETHYST['am-light']} />
      <Volume label="Прозорість панелей" pref="am-glass" initial={AMETHYST['am-glass']} hint="Навіть на 100% основа під текстом лишається темною." />
      <Volume label="Декоративна геометрія" pref="am-deco" initial={AMETHYST['am-deco']} hint="Лінії й сітка на тлі. 0% — чисте тло." />
      <Choice label="Рух світла" pref="am-motion" initial={AMETHYST['am-motion']} hint="Повільні рухи, властиві лише цій темі. Решта анімацій — нижче." options={[['full', 'виразний'], ['calm', 'спокійний'], ['off', 'без руху']]} />
      <div className="row"><button className="btn small" onClick={reset}><Icon name="reset" size={14} /> Типові параметри теми</button><button className="btn small ghost" onClick={() => go('options-sounds')}><Icon name="sound" size={14} /> Звуки теми</button></div>
    </div>
  );
}
function Look() {
  const [theme] = usePref<Theme>('theme', 'dark');
  return (
    <React.Fragment>
      <ThemePick />
      {theme === 'amethyst' ? <AmethystLook /> : <Choice label="Колір оздоблення" pref="accent" initial="gold" options={[['gold', 'золото'], ['copper', 'мідь'], ['silver', 'срібло'], ['emerald', 'смарагд'], ['azure', 'лазур']]} />}
      <Choice label="Масштаб інтерфейсу" pref="ui-scale" initial={1} after={applyScale} options={[[0.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']]} />
      {backend.native && <StartWindow />}
      {theme !== 'amethyst' && <Choice label="Сімейні дерева: фон" pref="tree-light" initial={true} options={[[true, 'пергамент'], [false, 'темний']]} />}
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
  ['game', 'Звуки настільної гри', 'Кубики, закляття, шкода, відновлення, розвиток персонажа в Zerra RPG.'],
  ['typing', 'Звук написання', 'Кожна літера — риска пера: дотик, шаркання, затухання. Під час швидкого набору рука легшає, і гучність лишається рівною.'],
  ['erasing', 'Звук стирання', 'М’яке зішкрібання чорнила, коли ви видаляєте текст.'],
];
const AREAS: [Area, string][] = [['menu', 'Головне меню'], ['realm', 'Державотворення й персонажі'], ['trees', 'Дерева родоводів'], ['myth', 'Міфологія та сутності'], ['history', 'Літопис та історія'], ['library', 'Бібліотека знань']];
function Sounds() {
  const [on] = usePref('snd', true);
  const [typing] = usePref('snd-typing', true);
  const [off, setOff] = usePref<Cue[]>('snd-politics-off', []);
  const tech = usePref<Theme>('theme', 'dark')[0] === 'amethyst';
  const reset = async () => { if (await confirmBox({ title: 'Повернути типові звуки?', text: 'Гучність, групи звуків і атмосфера розділів стануть такими, як одразу після встановлення.', ok: 'Повернути', tone: 'primary' })) resetSounds(); };
  return (
    <React.Fragment>
      <Switch label="Звуки програми" hint="Вимикає всі короткі звуки одразу. Атмосфера керується окремо." pref="snd" initial={true} after={(v) => v && setTimeout(() => preview('on'), 60)} />
      <Volume label="Загальна гучність" pref="snd-volume" initial={DEFAULT_VOLUME} disabled={!on} after={() => preview('pick')} />
      {tech && <Volume label="Гучність звуків аметистової теми" pref="am-volume" initial={AMETHYST['am-volume']} disabled={!on} hint="Ця тема має власний набір звуків. Ця гучність діє поверх загальної й лише в ній." after={() => preview('tab')} />}
      {GROUPS.map(([g, label, hint]) => (
        <div className="set-group" key={g}>
          <Switch label={label} hint={tech && TECH_HINT[g] || hint} pref={GROUP_PREF[g]} initial={g === 'erasing' ? typing : true} disabled={!on} />
          <Volume label={`Гучність: ${label.toLocaleLowerCase('uk')}`} pref={VOLUME_PREF[g]} initial={DEFAULT_GROUP_VOLUME[g]} disabled={!on} after={() => preview(g === 'politics' ? 'polTreaty' : g === 'game' ? 'gameDice' : g === 'typing' ? 'quill1' : g === 'erasing' ? 'erase1' : g === 'saves' ? 'confirm' : g === 'interface' ? 'tab' : 'tap')} />
          {g === 'politics' && <Row label="Які події озвучувати"><div className="chips">{CUES.map(([k, name]) => <button key={k} className="chip toggle" aria-pressed={!off.includes(k)} disabled={!on} onClick={() => setOff(off.includes(k) ? off.filter((x) => x !== k) : [...off, k])}>{name}</button>)}</div></Row>}
          {g === 'typing' && (
            <React.Fragment>
              {tech ? <Choice<Keys> label="Дотик" pref="am-keys" initial="holo" options={(Object.keys(KEYS) as Keys[]).map((k) => [k, KEYS[k]])} after={() => setTimeout(previewTyping, 80)} /> : <Choice<PenKind> label="Перо" pref="snd-pen" initial="quill" options={(Object.keys(PENS) as PenKind[]).map((k) => [k, PENS[k].label])} after={() => setTimeout(previewTyping, 80)} />}
              <Row label="Як звучить набір" hint="Одна літера, кілька слів спокійно, речення швидко."><span data-silent><button className="btn small" onClick={previewTyping}><Icon name="sound" size={14} /> Прослухати</button></span></Row>
            </React.Fragment>
          )}
          <div className="samples" data-silent aria-label={`Прослухати: ${label}`}>
            {(Object.keys(SOUNDS) as SoundName[]).filter((n) => SOUNDS[n].group === g).map((n) => <button key={n} className="chip toggle" onClick={() => preview(n)}><Icon name="sound" size={13} /> {labelOf(n)}</button>)}
          </div>
        </div>
      ))}
      <div className="row"><button className="btn" onClick={() => void reset()}><Icon name="reset" size={15} /> Повернути типові звуки</button></div>
    </React.Fragment>
  );
}

function Atmosphere() {
  const tech = usePref<Theme>('theme', 'dark')[0] === 'amethyst';
  const [own] = usePref<keyof typeof TECH_SCENES | 'areas' | 'off'>('am-scene', 'core');
  const [scene] = usePref<Scene | 'off'>('amb-scene', 'forest');
  const [amb] = usePref('amb', false);
  const [context] = usePref('amb-context', true);
  const [scenes, setScenes] = usePref<Partial<Record<Area, Scene | 'off'>>>('amb-scenes', {});
  const state = useSyncExternalStore(onAmbient, () => `${ambientState()}:${ambientScene() || ''}`);
  const areas = !tech || own === 'areas';
  return (
    <React.Fragment>
      <Switch label="Фонова атмосфера" hint="Дуже тихе тло без мелодії, своє для кожного розділу." pref="amb" initial={false} after={(v) => setAmbient(v)} />
      <Volume label="Гучність атмосфери" pref="amb-volume" initial={DEFAULT_AMBIENT_VOLUME} />
      {tech && <Row label="Фон аметистової теми" hint="Свій набір цієї теми. «Як в інших темах» повертає вибір за розділами.">
        <AmethystScene /><span data-silent><button className="icon-btn" title="Прослухати 12 секунд" aria-label="Прослухати фон теми" disabled={own === 'off' || own === 'areas'} aria-pressed={state === `preview:${own}`} onClick={() => previewAmbient(own as Scene)}><Icon name="sound" size={16} /></button></span></Row>}
      {areas && <React.Fragment>
      <Switch label="Змінювати за розділом" hint="Якщо вимкнути, усюди звучить одна атмосфера." pref="amb-context" initial={true} disabled={!amb} />
      {!context && <Row label="Одна для всіх розділів"><SceneSelect />
        <span data-silent><button className="icon-btn" title="Прослухати 12 секунд" aria-label="Прослухати атмосферу" disabled={scene === 'off'} aria-pressed={state === `preview:${scene}`} onClick={() => previewAmbient(scene as Scene)}><Icon name="sound" size={16} /></button></span></Row>}
      {context && AREAS.map(([a, label]) => (
        <Row key={a} label={label}>
          <Select aria-label={`Атмосфера: ${label}`} value={scenes[a] ?? DEFAULT_SCENES[a]} onChange={(e) => setScenes({ ...scenes, [a]: e.target.value as Scene | 'off' })}>
            {SCENE_LIST.map((s) => <option key={s} value={s}>{SCENE_LABEL[s]}</option>)}
            <option value="off">без звуку</option>
          </Select>
          <span data-silent><button className="icon-btn" title="Прослухати 12 секунд" aria-label={`Прослухати: ${label}`} disabled={(scenes[a] ?? DEFAULT_SCENES[a]) === 'off'} aria-pressed={state === `preview:${scenes[a] ?? DEFAULT_SCENES[a]}`} onClick={() => previewAmbient((scenes[a] ?? DEFAULT_SCENES[a]) as Scene)}><Icon name="sound" size={16} /></button></span>
        </Row>
      ))}
      </React.Fragment>}
      <Switch label="Починати разом із програмою" hint="Якщо вимкнути, атмосфера сама не заграє: її вмикає кнопка з нотою вгорі." pref="amb-auto" initial={true} disabled={!amb} />
      <Choice label="Коли вікно згорнуте" pref="amb-away" initial="pause" options={[['pause', 'стихати'], ['play', 'грати далі']]} />
    </React.Fragment>
  );
}

const SCENE_LIST = Object.keys(SCENE_LABEL) as (keyof typeof SCENE_LABEL)[];
/** Описи груп звуків, які в аметистовій темі звучать інакше. */
const TECH_HINT: Partial<Record<Group, string>> = { typing: 'Кожна літера — короткий дотик до світляної поверхні.', erasing: 'Світло згасає під рукою, коли ви видаляєте текст.' };
function AmethystScene() {
  const [scene, set] = usePref<string>('am-scene', 'core');
  return <Select aria-label="Фон аметистової теми" value={scene} onChange={(e) => set(e.target.value)}>{Object.entries(TECH_SCENES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}<option value="areas">як в інших темах</option><option value="off">без звуку</option></Select>;
}
function SceneSelect() {
  const [scene, set] = usePref<Scene | 'off'>('amb-scene', 'forest');
  return <Select aria-label="Атмосфера для всіх розділів" value={scene} onChange={(e) => set(e.target.value as Scene | 'off')}>{SCENE_LIST.map((s) => <option key={s} value={s}>{SCENE_LABEL[s]}</option>)}<option value="off">без звуку</option></Select>;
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
      <p className="hint">Звуки політичних подій налаштовуються в категорії «Звуки».</p>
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

interface Cat { id: string; group: string; icon: IconName; title: string; about: string; needsWorld?: boolean; when?: () => boolean; body: (p: { world: boolean }) => React.ReactElement }
const CATEGORIES: Cat[] = [
  { id: 'look', group: 'Вигляд і звук', icon: 'look', title: 'Зовнішній вигляд', about: 'Тема, кольори, масштаб, вікно, анімації.', body: Look },
  { id: 'sounds', group: 'Вигляд і звук', icon: 'sound', title: 'Звуки', about: 'Гучність, групи звуків, набір тексту й стирання.', body: Sounds },
  { id: 'ambient', group: 'Вигляд і звук', icon: 'note', title: 'Фонова атмосфера', about: 'Тихе тло для кожного розділу.', body: Atmosphere },
  { id: 'nav', group: 'Розділи', icon: 'nav', title: 'Навігація', about: 'Порядок вкладок і груп, бічна панель, що відкривати після входу.', body: Navigation },
  { id: 'pantheon', group: 'Розділи', icon: 'hierarchy', title: 'Пантеон', about: 'Що показувати на схемах ієрархії богів.', body: PantheonSettings },
  { id: 'politics', group: 'Розділи', icon: 'politics', title: 'Політична мапа', about: 'Підписи, завершені відносини, хронологія, свої види відносин.', body: PoliticsSettings },
  { id: 'world', group: 'Розділи', icon: 'world', title: 'Цей всесвіт', about: 'Назва, опис, літочислення, розділи, власні категорії.', needsWorld: true, body: World },
  { id: 'data', group: 'Дані', icon: 'data', title: 'Дані та збереження', about: 'Стан збереження, резервні копії, відновлення, кошик, журнал змін.', body: Data },
  { id: 'server', group: 'Дані', icon: 'server', title: 'Сервер і учасники', about: 'Вхід на сервер, спільні всесвіти, ролі, запрошення, пристрої, копії.', body: ServerPage },
  { id: 'sync', group: 'Дані', icon: 'sync', title: 'Синхронізація', about: 'Стан цього всесвіту, зміни, що чекають, конфлікти, хто й що змінив.', body: ({ world }) => (world ? <SyncPage /> : <Closed />) },
  { id: 'obsidian', group: 'Дані', icon: 'obsidian', title: 'Obsidian', about: 'Підключення Vault, експорт, імпорт.', body: ({ world }) => (world ? <ObsidianPage /> : <Closed />) },
  { id: 'modules', group: 'Програма', icon: 'module', title: 'Доповнення', about: 'Встановлені доповнення, їхні дозволи та дані.', when: hasModules, body: () => <ModulesSettings /> },
  { id: 'discord', group: 'Програма', icon: 'discord', title: 'Активність у Discord', about: 'Що друзі бачать у вашому профілі, поки ви тут.', body: DiscordPage },
  { id: 'account', group: 'Програма', icon: 'account', title: 'Акаунт', about: 'Нікнейм, пароль, хмарні папки, вихід.', body: () => <Account /> },
  { id: 'updates', group: 'Програма', icon: 'update', title: 'Оновлення програми', about: 'Версія, перевірка оновлень, історія версій.', body: () => <Updates /> },
  { id: 'system', group: 'Програма', icon: 'system', title: 'Система', about: 'Мова, пристрій, відомості про програму.', body: System },
];
/** Остання відкрита категорія: кнопка «Налаштування» повертає туди, де людина була. */
let recent = 'look';

/** focus — яку категорію показати. Старі адреси (sync, backups, account, updates, server, discord…) ведуть сюди ж. */
export default function SettingsPage({ focus = '' }: { focus?: string }) {
  const world = session.phase === 'ready';
  useModules();
  const nav = useRef<HTMLElement>(null);
  const shown = CATEGORIES.filter((c) => (world || !c.needsWorld) && (!c.when || c.when()));
  const cur = shown.find((c) => c.id === (focus || recent)) || shown[0];
  useEffect(() => {
    recent = cur.id;
    nav.current?.closest('.content, .menu-sub')?.scrollTo(0, 0);
    nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [cur.id]);
  const open = (id: string) => go(`options-${id}`);
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = shown[(shown.indexOf(cur) + step + shown.length) % shown.length];
    open(next.id);
    nav.current?.querySelector<HTMLElement>(`[data-cat="${next.id}"]`)?.focus();
  };
  const Body = cur.body;
  return (
    <div className="page settings">
      <h1>Налаштування</h1>
      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Категорії налаштувань" ref={nav} onKeyDown={key}>
          {[...new Set(shown.map((c) => c.group))].map((g) => (
            <React.Fragment key={g}>
              <span className="settings-group">{g}</span>
              {shown.filter((c) => c.group === g).map((c) => <button key={c.id} data-cat={c.id} aria-current={c === cur ? 'page' : undefined} onClick={() => open(c.id)}><Icon name={c.icon} size={17} /> {c.title}</button>)}
            </React.Fragment>
          ))}
        </nav>
        <section className="settings-panel" id={`set-${cur.id}`} key={cur.id} aria-label={cur.title}>
          <header><span className="cat-icon"><Icon name={cur.icon} /></span><span className="cat-text"><h2>{cur.title}</h2><small>{cur.about}</small></span></header>
          <div className="cat-body"><Body world={world} /></div>
          <p className="hint settings-scope">{cur.id === 'world' ? 'Належить цьому всесвіту: зміни побачать усі його учасники.' : 'Належить лише вашому акаунту: в інших акаунтів на цьому комп’ютері свої параметри.'}</p>
        </section>
      </div>
    </div>
  );
}
