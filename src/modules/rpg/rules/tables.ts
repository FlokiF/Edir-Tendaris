// Таблиці правил Zerra RPG CORE v1.0 Alpha. Лише дані: жодних розрахунків. Розділ PDF вказано біля кожної таблиці.
// Ключі сталі: вони записані в листах персонажів, тож перейменовувати можна лише назви.
export const RULES_VERSION = '1.0-alpha';
export const CELL = 2;

/* ---------- Розділ 4: характеристики ---------- */
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];
export type Stat = Ability | 'wil';
export const STATS: Record<Stat, { name: string; short: string; use: string; grows: string }> = {
  str: { name: 'Сила', short: 'СИЛ', use: 'Фізична сила, шкода, підняття ваги', grows: 'Модифікатор додається до влучання й шкоди силовою зброєю та перевірок СИЛ. Не збільшує ЗД, МН, КБ чи швидкість.' },
  dex: { name: 'Спритність', short: 'СПР', use: 'Точність, координація, реакція', grows: 'Модифікатор додається до відповідних атак і шкоди, перевірок СПР та ініціативи; впливає на КБ. Не збільшує базову швидкість.' },
  con: { name: 'Статура', short: 'СТА', use: 'Здоров’я, запас мани, витривалість', grows: 'Кожний +1 дає +2 до максимуму ЗД і +3 до максимуму МН. Максимум ЖЕ лишається 100%.' },
  int: { name: 'Інтелект', short: 'ІНТ', use: 'Пам’ять, знання, магічна потужність', grows: 'Кожний +1 підвищує безпечну ціну закляття на 1; кожні два пункти дають ще одну комірку.' },
  wis: { name: 'Мудрість', short: 'МУД', use: 'Сприйняття, інтуїція, магічний контроль', grows: 'Модифікатор підвищує МК, магічне влучання, СК опору, стабілізацію та кількість одночасних концентрацій.' },
  cha: { name: 'Харизма', short: 'ХАР', use: 'Соціальна взаємодія', grows: 'Модифікатор підвищує відповідні перевірки. На ЗД, МН і МК не впливає.' },
  wil: { name: 'Воля', short: 'ВОЛ', use: 'Розподіл ДОС, опір магічному контролю', grows: 'Визначає керовану частку нового ДОС і додається до опору контролю. За звичайний ДОС не купується.' },
};
/** Розділ 9: ціна базового значення з 27 очок. */
export const BUY_POINTS = 27;
export const BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const START_WILL = 10;
export const REWARDS: [string, number, string][] = [['Незначна', 10, 'Невелике випробування'], ['Невелика', 25, 'Розв’язання проблеми'], ['Звичайна', 50, 'Значущий бій або подолана перешкода'], ['Значна', 100, 'Важливе завдання'], ['Визначна', 200, 'Велика сюжетна подія (200 і більше)']];

export interface Skill { name: string; ability: Ability }
export const SKILLS: Record<string, Skill> = {
  athletics: { name: 'Атлетика', ability: 'str' },
  acrobatics: { name: 'Акробатика', ability: 'dex' }, stealth: { name: 'Скритність', ability: 'dex' }, sleight: { name: 'Спритність рук', ability: 'dex' },
  endurance: { name: 'Витривалість', ability: 'con' },
  history: { name: 'Історія', ability: 'int' }, investigation: { name: 'Розслідування', ability: 'int' }, nature: { name: 'Природа', ability: 'int' }, religion: { name: 'Релігія', ability: 'int' }, theory: { name: 'Магічна теорія', ability: 'int' },
  perception: { name: 'Уважність', ability: 'wis' }, insight: { name: 'Проникливість', ability: 'wis' }, survival: { name: 'Виживання', ability: 'wis' }, medicine: { name: 'Медицина', ability: 'wis' }, animals: { name: 'Догляд за тваринами', ability: 'wis' }, manasense: { name: 'Відчуття мани', ability: 'wis' },
  persuasion: { name: 'Переконання', ability: 'cha' }, deception: { name: 'Обман', ability: 'cha' }, intimidation: { name: 'Залякування', ability: 'cha' }, performance: { name: 'Виступ', ability: 'cha' },
};
export const RANKS = ['Незнайомий', 'Початківець', 'Учень', 'Досвідчений', 'Майстер', 'Експерт', 'Видатний майстер'];
export const MAX_RANK = { skills: 6, weapons: 6, tools: 6, channels: 5 } as const;
export type TrainKind = keyof typeof MAX_RANK;
export const MARK_HOURS = 4;

export const TOOLS: Record<string, { name: string; use: string }> = {
  smith: { name: 'Ковальські', use: 'Зброя, броня, металеві вироби' }, carpenter: { name: 'Столярські', use: 'Дерев’яні вироби, луки, меблі' }, leather: { name: 'Шкіряні', use: 'Шкіряна броня, сумки, одяг' },
  jeweler: { name: 'Ювелірні', use: 'Прикраси, оправи, обробка кристалів' }, alchemy: { name: 'Алхімічні', use: 'Зілля та хімічні речовини' }, engineer: { name: 'Інженерні', use: 'Механізми, пристрої, пастки' },
  artificer: { name: 'Артефакторські', use: 'Створення та ремонт магічних артефактів' }, tailor: { name: 'Кравецькі', use: 'Одяг і текстиль' }, mason: { name: 'Каменярські', use: 'Обробка каменю, будівництво' },
  cook: { name: 'Кулінарні', use: 'Приготування їжі' }, glass: { name: 'Склярські', use: 'Скляні вироби та посудини' },
};
export const JOBS: Record<string, { name: string; plus: string; minus: string }> = {
  none: { name: 'Без професії', plus: '', minus: '' },
  smith: { name: 'Коваль', plus: 'investigation', minus: 'stealth' }, healer: { name: 'Лікар', plus: 'medicine', minus: 'intimidation' }, hunter: { name: 'Мисливець', plus: 'survival', minus: 'persuasion' },
  artisan: { name: 'Ремісник', plus: 'sleight', minus: 'nature' }, soldier: { name: 'Солдат', plus: 'endurance', minus: 'deception' }, merchant: { name: 'Торговець', plus: 'persuasion', minus: 'athletics' },
  alchemist: { name: 'Алхімік', plus: 'theory', minus: 'acrobatics' }, scholar: { name: 'Дослідник', plus: 'history', minus: 'athletics' }, artist: { name: 'Артист', plus: 'performance', minus: 'stealth' },
  sailor: { name: 'Моряк', plus: 'acrobatics', minus: 'religion' }, scout: { name: 'Розвідник', plus: 'perception', minus: 'performance' }, farmer: { name: 'Фермер', plus: 'animals', minus: 'theory' },
};

/* ---------- Розділ 6.3: елементи ---------- */
export const ELEMENTS: Record<string, { name: string; main: boolean; icon: string; color: string }> = {
  light: { name: 'Світло', main: true, icon: 'sun', color: '#e3c65a' }, dark: { name: 'Темрява', main: true, icon: 'moon', color: '#8d6fc4' }, earth: { name: 'Земля', main: true, icon: 'mountain', color: '#a9814f' }, water: { name: 'Вода', main: true, icon: 'waves', color: '#4f8fd0' },
  air: { name: 'Повітря', main: true, icon: 'motion', color: '#8fb9c9' }, ice: { name: 'Лід', main: true, icon: 'snow', color: '#74c3e0' }, nature: { name: 'Природа', main: true, icon: 'leaf', color: '#6fa85a' }, fire: { name: 'Вогонь', main: true, icon: 'myth', color: '#dd6f3d' },
  energy: { name: 'Енергія', main: false, icon: 'energy', color: '#c5a3ef' }, space: { name: 'Простір', main: false, icon: 'space', color: '#7b7fe0' }, time: { name: 'Час', main: false, icon: 'atlas', color: '#c2b280' }, lightning: { name: 'Блискавка', main: false, icon: 'bolt', color: '#e6d84a' },
  magma: { name: 'Магма', main: false, icon: 'magma', color: '#d9482b' }, sand: { name: 'Пісок', main: false, icon: 'sand', color: '#d4b26a' }, flesh: { name: 'Плоть', main: false, icon: 'flesh', color: '#c97373' }, bone: { name: 'Кістки', main: false, icon: 'bone', color: '#cfc6ac' },
  blood: { name: 'Кров', main: false, icon: 'blood', color: '#b8383f' }, web: { name: 'Павутина', main: false, icon: 'web', color: '#a5a5ad' }, fungi: { name: 'Гриби', main: false, icon: 'mushroom', color: '#a77fa0' }, sugar: { name: 'Цукор', main: false, icon: 'sugar', color: '#e796b8' },
  crystal: { name: 'Кристал', main: false, icon: 'artifact', color: '#6fc7bd' }, metal: { name: 'Метал', main: false, icon: 'metal', color: '#8d97a5' },
};

/* ---------- Розділ 3: раси й походження ---------- */
export interface Race { name: string; element: string; about: string; walk: number; fly: number }
export const RACES: Record<string, Race> = {
  human: { name: 'Людина', element: 'fire', about: 'Людиноподібна.', walk: 5, fly: 0 },
  angel: { name: 'Ангел', element: 'light', about: 'Рудиментарні крила, непридатні для польоту. Старіє удвічі повільніше за людей, живе до 170 років.', walk: 5, fly: 0 },
  demon: { name: 'Демон', element: 'dark', about: 'Від 1 до 6 рогів; шкіра чорна, сіра або біла з легким фіолетовим відтінком. Кастове суспільство.', walk: 5, fly: 0 },
  orc: { name: 'Орк', element: 'ice', about: 'Людиноподібна.', walk: 5, fly: 0 },
  elf: { name: 'Ельф', element: 'nature', about: 'Людиноподібна.', walk: 5, fly: 0 },
  golem: { name: 'Голем', element: 'earth', about: 'Людиноподібна.', walk: 5, fly: 0 },
  merfolk: { name: 'Русал', element: 'water', about: 'Людиноподібна.', walk: 5, fly: 0 },
  pterus: { name: 'Птерус', element: 'air', about: 'Функціональні крила: політ 6 кл. (12 м) за раунд, без витрат мани.', walk: 5, fly: 6 },
};
export const CASTES: Record<string, { name: string; about: string; master: boolean }> = {
  common: { name: 'Звичайний демон', about: 'Основне населення та стандартний варіант.', master: false },
  follower: { name: 'Послідовник Гріха', about: 'Звичайний демон, який отримав благословення Гріха через подію в сюжеті.', master: true },
  archdemon: { name: 'Архідемон', about: 'Потребує особливої кампанії та згоди майстра.', master: true },
  sin: { name: 'Гріх', about: 'Потребує особливої кампанії та згоди майстра.', master: true },
};
export interface Origin { race: string; name: string; skill: string; when: string }
const origin = (race: string, name: string, skill: string, when: string): Origin => ({ race, name, skill, when });
export const ORIGINS: Record<string, Origin> = {
  humanCity: origin('human', 'Торгове місто', 'persuasion', 'місцеві торгівці та звичаї'), humanBorder: origin('human', 'Прикордонне село', 'survival', 'знайома сільська місцевість'), humanCraft: origin('human', 'Ремісничий квартал', 'investigation', 'вироби та майстерні'),
  angelArchive: origin('angel', 'Архівна громада', 'history', 'місцеві записи та хроніки'), angelTemple: origin('angel', 'Храмовий осередок', 'religion', 'знайомі обряди'), angelMixed: origin('angel', 'Змішане місто', 'insight', 'культурні звичаї'),
  demonCity: origin('demon', 'Міський квартал', 'insight', 'місцеві ієрархії'), demonWild: origin('demon', 'Суворі окраїни', 'survival', 'знайомі небезпечні землі'), demonSin: origin('demon', 'Дім послідовника Гріха', 'history', 'звичаї та імена відповідного дому'),
  orcTundra: origin('orc', 'Тундрове поселення', 'survival', 'холодні ландшафти'), orcCaravan: origin('orc', 'Караванний шлях', 'perception', 'знайомі маршрути'), orcBorder: origin('orc', 'Прикордонна громада', 'insight', 'звичаї сусідніх громад'),
  elfForest: origin('elf', 'Лісове поселення', 'nature', 'знайомі рослини'), elfVillage: origin('elf', 'Сільська громада', 'animals', 'місцеві види'), elfEdge: origin('elf', 'Місто на узліссі', 'persuasion', 'місцеві обмін і торгівля'),
  golemMason: origin('golem', 'Каменярське поселення', 'investigation', 'порода та кам’яні вироби'), golemMount: origin('golem', 'Гірський осередок', 'survival', 'знайомі гірські шляхи'), golemBuild: origin('golem', 'Будівельна громада', 'investigation', 'стійкість знайомих споруд'),
  merCoast: origin('merfolk', 'Прибережне поселення', 'nature', 'місцеве узбережжя'), merRiver: origin('merfolk', 'Річкова громада', 'survival', 'знайомі течії та переправи'), merPort: origin('merfolk', 'Портова громада', 'persuasion', 'портові звичаї'),
  pterCliff: origin('pterus', 'Скельне поселення', 'perception', 'знайомі скелі й посадкові місця'), pterPlain: origin('pterus', 'Вітряні рівнини', 'nature', 'місцева погода'), pterTrade: origin('pterus', 'Міжрасовий торговий осередок', 'history', 'знайомі торгові маршрути'),
};

/* ---------- Розділи 6.1 і 6.2: канали та класи ---------- */
export const CHANNELS: Record<string, { name: string; how: string }> = {
  sharp: { name: 'Гострі предмети', how: 'Меч, кинджал, голка чи інший гострий предмет, який тримаєш або контролюєш фізично.' },
  blunt: { name: 'Тупі предмети', how: 'Молот, булава, щит чи інший тупий предмет, який тримаєш або контролюєш фізично.' },
  hands: { name: 'Руки', how: 'Безпосереднє проведення через принаймні одну доступну руку.' },
  focus: { name: 'Підсилювачі', how: 'Посох, книга, спеціальний магічний предмет у фізичному контакті. Витрат мани не зменшує.' },
  sound: { name: 'Звук', how: 'Власний голос, спів, гра на інструменті; потрібна можливість створити звук.' },
  infusion: { name: 'Вкладення', how: 'Передача мани в предмет при контакті: одноразове закріплення ефекту або зберігання мани.' },
};
export interface Klass { name: string; channels: string[]; perks: { name: string; text: string }[]; good: string; bad: string }
export const CLASSES: Record<string, Klass> = {
  warrior: { name: 'Воїн', channels: ['sharp', 'blunt'], good: 'поєднання атаки й магії, гнучкі провідники', bad: 'потрібна зброя ближнього бою, шкода злиття обмежена', perks: [{ name: 'Злиття зброї та магії', text: 'Раз на власному ході: за одну основну дію фізична атака ближньою зброєю та одне закляття через неї на ціль атаки або на себе. Звичайна ціна, без доплати +2. Руйнування — до П2, лише по одній цілі, без повторів. Критичний удар подвоює лише кубики зброї.' }] },
  assassin: { name: 'Асасин', channels: ['sharp'], good: 'порушення чужої концентрації, раптовий удар', bad: 'потрібен малий гострий провідник, удар ситуативний', perks: [{ name: 'Розрив концентрації', text: 'Шкода тілу магічною атакою через малий гострий предмет дає противникові перешкоду на перевірку концентрації.' }, { name: 'Удар зненацька', text: 'Раз за раунд одноцільова магічна атака руйнування через малий гострий предмет завдає +1к6, якщо ціль не усвідомлювала загрози. При критичному ударі цей кубик не подвоюється.' }] },
  tank: { name: 'Танк', channels: ['blunt'], good: 'міцні бар’єри та захист союзників поза своїм ходом', bad: 'великий провідник, витрата реакції та концентрації', perks: [{ name: 'Міцний бар’єр', text: 'Захист через великий тупий предмет або великий щит: к8 замість к6 за одиницю сили. Ціна незмінна.' }, { name: 'Миттєвий захист', text: 'Реакцією після влучання, але до шкоди: підготовлений одноцільовий захист на себе або союзника в межах 1 кл.' }] },
  mage: { name: 'Маг', channels: ['hands', 'focus'], good: 'найбільша свобода імпровізації', bad: 'немає підсилення функцій; потрібні руки або підсилювач', perks: [{ name: 'Вільне чаклування', text: 'Через природжений канал імпровізовані та змінені закляття не потребують перевірки створення, якщо ціна не вища за ІНТ і умови звичайні.' }] },
  summoner: { name: 'Прикликач', channels: ['hands', 'focus'], good: 'міцніші істоти, ощадні дії', bad: 'концентрація, тривалість, мана й дії на керування', perks: [{ name: 'Міцне втілення', text: 'Істоти, прикликані природженим каналом, мають 7 ЗД за П замість 5.' }, { name: 'Зв’язок з істотою', text: 'Бойовий наказ одній власній істоті — бонусною дією. Не більше одного бойового наказу одній істоті за раунд.' }] },
  healer: { name: 'Цілитель', channels: ['hands', 'focus'], good: 'посилене лікування, зняття магічних обмежень', bad: 'потрібні мана й контакт, очищення може не вдатися', perks: [{ name: 'Посилене зцілення', text: 'Зцілення ЗД через природжений канал: к8 замість к6 за одиницю сили. На ЖЕ не поширюється.' }, { name: 'Очищення', text: 'Основна дія, дотик, 3 МН: к20 + МК + штраф МН проти записаної СК знімає один контроль або внутрішню печать.' }] },
  archer: { name: 'Стрілець', channels: ['infusion'], good: 'підготовка до бою, одноразові магічні предмети', bad: 'потрібне вмістилище, мана й час; ліміт зарядів', perks: [{ name: 'Накопичені заряди', text: 'До БК + БК оплачених одноразових ефектів у предметах без концентрації до активації. Зачарування +2 МН.' }, { name: 'Швидке вкладення', text: 'Бонусною дією заряджає предмет підготовленим однофункціональним закляттям до П2.' }] },
  bard: { name: 'Бард', channels: ['sound'], good: 'підтримка двох істот, збереження концентрації групи', bad: 'потрібен звук, а для резонансу — інструмент', perks: [{ name: 'Магічний резонанс', text: 'Граючи на інструменті, поширює одноцільове закляття підтримки на другу ціль у межах дальності без доплати.' }, { name: 'Контррезонанс', text: 'Реакція до кидка концентрації, своєї чи союзника в межах 3 кл., який чує Барда: 2 МН дають перевагу.' }] },
  oracle: { name: 'Оракул', channels: ['hands', 'infusion'], good: 'обидва різновиди запечатування, послаблення опору', bad: 'ціль може чинити опір; окремі концентрації', perks: [{ name: 'Майстер запечатування', text: 'Через відповідний природжений канал запечатує до 7 МН за П замість 5.' }, { name: 'Вплив на душу: Пригнічення', text: 'Основна дія через руки, 6 МН, видима істота в межах 3 кл.: при провалі опору ВОЛ — перешкода на всі перевірки ВОЛ до 3 раундів. Одна концентрація.' }] },
};

/* ---------- Розділ 6.4: місцевість і емоції ---------- */
export const PLACES_KM: [number, string][] = [[0, 'Безманова зона'], [0.1, 'Магічна пустка'], [0.5, 'Бідна на ману'], [1, 'Звичайна'], [1.5, 'Насичена'], [2, 'Перенасичена'], [3, 'Магічна аномалія']];
export const EMOTIONS: Record<string, { name: string; k: number }> = { worst: { name: 'Сильний негативний', k: 0.25 }, bad: { name: 'Негативний', k: 0.5 }, calm: { name: 'Нейтральний', k: 1 }, good: { name: 'Позитивний', k: 1.25 }, best: { name: 'Сильний позитивний', k: 1.5 } };

/* ---------- Розділ 6.7: навчання заклять ---------- */
export const LEARNING: [string, number, number][] = [['Примітивне', 5, 1], ['Просте', 10, 2], ['Звичайне', 15, 6], ['Складне', 20, 12], ['Дуже складне', 25, 24], ['Надзвичайне', 30, 48]];
export const DIFFICULTY: [string, number][] = [['Дуже проста', 5], ['Проста', 10], ['Середня', 15], ['Складна', 20], ['Дуже складна', 25], ['Надзвичайна', 30], ['Надприродна', 40]];

/* ---------- Розділ 6.9: конструктор ---------- */
export const MAX_POWER = 5;
export interface Fn { name: string; unit: number; flat?: boolean; result: string; icon: string; /** Чи можливий миттєвий ефект. */ instant: boolean; /** Чи можна оплатити повтори. */ repeat: boolean }
export const FUNCTIONS: Record<string, Fn> = {
  destroy: { name: 'Руйнування', unit: 2, result: '1к6 шкоди за П', icon: 'conflict', instant: true, repeat: true },
  heal: { name: 'Зцілення', unit: 3, result: '1к6 ЗД за П (Цілитель 1к8); не ЖЕ', icon: 'heart', instant: true, repeat: true },
  ward: { name: 'Захист', unit: 2, result: '1к6 ЗД бар’єра за П (Танк 1к8)', icon: 'protect', instant: false, repeat: false },
  create: { name: 'Створення', unit: 3, result: 'До 5 кг тимчасової магічної матерії за П', icon: 'hammer', instant: false, repeat: false },
  move: { name: 'Переміщення', unit: 2, result: 'До 2 кл. (4 м) за П', icon: 'politics', instant: true, repeat: false },
  control: { name: 'Контроль', unit: 3, result: 'Ефект за шкалою контролю', icon: 'web', instant: false, repeat: false },
  transform: { name: 'Трансформація', unit: 3, result: 'До 5 кг неживої матерії за П', icon: 'shuffle', instant: false, repeat: false },
  enchant: { name: 'Зачарування', unit: 2, flat: true, result: 'Перенесення оплаченого ефекту в предмет, +2 МН', icon: 'artifact', instant: false, repeat: false },
  summon: { name: 'Прикликання', unit: 4, result: 'Тимчасова істота', icon: 'creature', instant: false, repeat: false },
  detect: { name: 'Виявлення', unit: 2, result: 'Знімок стану: що вища П, то докладніше', icon: 'eye', instant: true, repeat: false },
  support: { name: 'Підтримка', unit: 2, result: '+1 за П до однієї перевірки, щонайбільше +3', icon: 'alliance', instant: false, repeat: false },
  seal: { name: 'Запечатування', unit: 3, result: 'До 5 МН за П (Оракул 7): вклад у предмет або блокування МН цілі', icon: 'key', instant: false, repeat: false },
};
export const CONTROL: Record<number, { key: string; text: string }[]> = {
  1: [{ key: 'check1', text: '−1 до наступної перевірки' }, { key: 'slow2', text: '−2 кл. швидкості' }],
  2: [{ key: 'check2', text: '−2 до наступної перевірки' }, { key: 'half', text: 'половина швидкості (вгору)' }],
  3: [{ key: 'still', text: 'нерухомість' }, { key: 'noreact', text: 'неможливість реакцій' }],
  4: [{ key: 'noaction', text: 'втрата однієї основної дії на найближчому ходу цілі' }],
  5: [{ key: 'stun', text: 'до кінця найближчого ходу цілі: немає руху, основної чи бонусної дії та реакцій' }],
};
export const DETECT = ['', 'Чи присутнє обране явище', 'Напрямок до нього', 'Кількість і зайняті клітини', 'Тип або одна обрана властивість', 'Одна обрана числова характеристика'];
export const RANGES: [number, string, number][] = [[0, 'На себе', 0], [1, 'Дотик, до 1 кл. (2 м)', 0], [3, 'До 3 кл. (6 м)', 1], [8, 'До 8 кл. (16 м)', 2], [15, 'До 15 кл. (30 м)', 4], [30, 'До 30 кл. (60 м)', 6], [60, 'До 60 кл. (120 м)', 10]];
export const AREAS: Record<string, { name: string; k: number; zone: boolean }> = {
  one: { name: 'Одна ціль', k: 1, zone: false }, two: { name: 'Дві обрані цілі', k: 2, zone: false }, three: { name: 'Три обрані цілі', k: 3, zone: false },
  r1: { name: 'Коло радіусом 1 кл. (2 м)', k: 2, zone: true }, r2: { name: 'Коло радіусом 2 кл. (4 м)', k: 3, zone: true }, r3: { name: 'Коло радіусом 3 кл. (6 м)', k: 5, zone: true },
};
export const DURATIONS: Record<string, { name: string; cost: number; rounds: number }> = {
  instant: { name: 'Миттєва', cost: 0, rounds: 0 }, r1: { name: '1 раунд', cost: 0, rounds: 1 }, r3: { name: '3 раунди', cost: 2, rounds: 3 }, r10: { name: '10 раундів', cost: 4, rounds: 10 }, m10: { name: '10 хвилин', cost: 6, rounds: 100 }, h1: { name: '1 година', cost: 10, rounds: 600 },
};
export const DEFENCES: Record<string, string> = { attack: 'Атака проти КБ', dex: 'Опір СПР', str: 'Опір СИЛ', wil: 'Опір ВОЛ (без ВОЛ — к20)', none: 'Захист не потрібен' };

/* ---------- Розділ 6.8: контракти й благословення ---------- */
export interface Pact { sin: string; name: string; cost: number; text: string; resist: boolean; kind: 'contract' | 'blessing' }
const contract = (sin: string, name: string, cost: number, text: string, resist = true): Pact => ({ sin, name, cost, text, resist, kind: 'contract' });
const blessing = (sin: string, cost: number, text: string): Pact => ({ sin, name: `Благословення: ${sin}`, cost, text, resist: false, kind: 'blessing' });
export const PACTS: Record<string, Pact> = {
  madness: contract('Гординя', 'Божевілля', 4, 'При провалі опору ціль не може реагувати до початку свого наступного ходу.'), deceit: contract('Гординя', 'Обман', 3, 'Перевага на одну перевірку обману.', false),
  want: contract('Жадібність', 'Нестача', 5, 'При провалі опору ціль втрачає до 4 МН, які не передаються носію.'), loss: contract('Жадібність', 'Втрата', 5, 'При провалі ціль не може використовувати обраний предмет до кінця свого наступного ходу.'),
  thirst: contract('Хтивість', 'Жага', 4, 'При провалі ціль витрачає до половини переміщення, наближаючись до видимого предмета; не мусить свідомо наражатися на небезпеку.'), obsession: contract('Хтивість', 'Одержимість', 5, 'При провалі ціль не може добровільно віддалятися від обраної істоти до кінця свого наступного ходу.'),
  compare: contract('Заздрість', 'Порівняння', 3, 'Дізнатися, хто з двох видимих істот має вищу обрану характеристику, без точних чисел.'), gloat: contract('Заздрість', 'Злорадство', 3, 'Реакція на провал перевірки видимого ворога: +2 до наступної атаки до кінця наступного власного ходу.', false),
  hunger: contract('Ненажерливість', 'Голод', 4, 'При провалі ціль отримує −2 до наступної фізичної атаки або перевірки протягом раунду.'), addiction: contract('Ненажерливість', 'Залежність', 4, 'При провалі ціль атакує з перешкодою іншою зброєю, ніж тримала при активації, до кінця наступного власного ходу.'),
  pain: contract('Гнів', 'Біль', 4, 'При провалі −2 до наступної фізичної або магічної перевірки протягом раунду. Після історії Рексара недоступний для нових контрактів.'), revenge: contract('Гнів', 'Помста', 5, 'Реакція після отримання шкоди: наступне влучання по нападнику до кінця наступного власного ходу завдає +1к6 того самого типу.', false),
  dreams: contract('Лінь', 'Мрії', 7, 'При провалі ціль засинає до кінця наступного ходу носія контракту. Шкода або дія союзника пробуджує.'), oblivion: contract('Лінь', 'Забуття', 5, 'При провалі ціль тимчасово забуває одну техніку до кінця свого наступного ходу.'),
  blessPride: blessing('Гординя', 4, '+2 до однієї власної перевірки; оголосити до кидка.'), blessGreed: blessing('Жадібність', 3, 'Перевага на перевірку пошуку або дослідження предмета.'), blessLust: blessing('Хтивість', 3, 'Перевага на перевірку переконання.'),
  blessEnvy: blessing('Заздрість', 4, 'Перевага на наступну перевірку навички, яку щойно успішно застосувала видима істота.'), blessGluttony: blessing('Ненажерливість', 5, 'Реакція: зменшити отриману шкоду на 1к6, мінімум 0.'), blessWrath: blessing('Гнів', 5, 'Після успішної фізичної атаки додати 1к6 шкоди; кубик не подвоюється критичним ударом.'),
  blessSloth: blessing('Лінь', 4, 'Зменшити фізичний штраф від виснаження на 2 для однієї перевірки або атаки, не вище за результат без штрафу.'),
};

/* ---------- Розділ 7: зброя, броня, шкода ---------- */
export const DAMAGE: Record<string, string> = { slash: 'Ріжуча', pierce: 'Колюча', blunt: 'Дробильна', heat: 'Термічна', cold: 'Холодова', shock: 'Електрична', decay: 'Розкладання', acid: 'Хімічна', poison: 'Отруйна', soul: 'Духовна' };
export const GUARDS: Record<string, { name: string; k: number }> = { immune: { name: 'Імунітет', k: 0 }, resist: { name: 'Опір', k: 0.5 }, weak: { name: 'Вразливість', k: 2 } };
export const WEAPON_PROPS: Record<string, { name: string; text: string }> = {
  finesse: { name: 'Точна', text: 'СИЛ або СПР на вибір' }, two: { name: 'Дворучна', text: 'Потрібні обидві руки; щит одночасно не діє' }, versatile: { name: 'Універсальна', text: 'У двох руках кубик на один ступінь більший' },
  thrown: { name: 'Метальна', text: 'Можна кидати; СИЛ, або СПР за точності' }, reach: { name: 'Подовжена', text: 'Досяжність 2 кл. (4 м)' }, ranged: { name: 'Дистанційна', text: 'СПР; стрільба в межах дальності' }, reload: { name: 'Перезаряджувана', text: 'Не більше одного пострілу за дію атаки' },
};
export interface Weapon { name: string; dice: string; type: string; size: 'small' | 'medium' | 'large'; reach: number; near: number; far: number; props: string[] }
const w = (name: string, dice: string, type: string, size: Weapon['size'], props: string[] = [], reach = 1, near = 0, far = 0): Weapon => ({ name, dice, type, size, reach, near, far, props });
export const SIZES = { small: 'Малий', medium: 'Середній', large: 'Великий' };
export const WEAPONS: Record<string, Weapon> = {
  fist: w('Кулак', '1', 'blunt', 'small'), dagger: w('Кинджал', '1к4', 'pierce', 'small', ['finesse']), sickle: w('Серп', '1к4', 'slash', 'small'), shortsword: w('Короткий меч', '1к6', 'pierce', 'medium', ['finesse']),
  longsword: w('Довгий меч', '1к8', 'slash', 'medium', ['versatile']), sabre: w('Шабля', '1к6', 'slash', 'medium', ['finesse']), rapier: w('Рапіра', '1к8', 'pierce', 'medium', ['finesse']), greatsword: w('Дворучний меч', '2к6', 'slash', 'large', ['two']),
  battleaxe: w('Бойова сокира', '1к8', 'slash', 'medium', ['versatile']), greataxe: w('Велика сокира', '1к12', 'slash', 'large', ['two']), club: w('Дубина', '1к4', 'blunt', 'medium'), mace: w('Булава', '1к6', 'blunt', 'medium'),
  warhammer: w('Бойовий молот', '1к8', 'blunt', 'medium', ['versatile']), maul: w('Дворучний молот', '2к6', 'blunt', 'large', ['two']), spear: w('Спис', '1к6', 'pierce', 'large', ['versatile', 'thrown'], 1, 3, 9), halberd: w('Алебарда', '1к10', 'slash', 'large', ['two', 'reach'], 2),
  staff: w('Посох', '1к6', 'blunt', 'large', ['two']), whip: w('Батіг', '1к4', 'slash', 'medium', ['finesse', 'reach'], 2),
  throwknife: w('Метальний кинджал', '1к4', 'pierce', 'small', ['finesse', 'thrown'], 1, 3, 9), throwaxe: w('Метальна сокира', '1к6', 'slash', 'medium', ['thrown'], 1, 3, 9), dart: w('Метальний дротик', '1к4', 'pierce', 'small', ['thrown'], 1, 5, 14),
  sling: w('Праща', '1к4', 'blunt', 'small', ['ranged'], 1, 6, 18), shortbow: w('Короткий лук', '1к6', 'pierce', 'medium', ['ranged', 'two'], 1, 15, 45), longbow: w('Довгий лук', '1к8', 'pierce', 'large', ['ranged', 'two'], 1, 23, 75),
  lightxbow: w('Легкий арбалет', '1к8', 'pierce', 'medium', ['ranged', 'reload'], 1, 12, 36), heavyxbow: w('Важкий арбалет', '1к10', 'pierce', 'large', ['ranged', 'reload'], 1, 18, 54),
};
export const ARMORS: Record<string, { name: string; base: number; dex: number | null; about: string }> = {
  none: { name: 'Без броні', base: 10, dex: null, about: 'Звичайний одяг' }, light: { name: 'Легка', base: 12, dex: null, about: 'Шкіряна, стьобана' },
  medium: { name: 'Середня', base: 14, dex: 2, about: 'Кольчуга, ламелярна, бригантина' }, heavy: { name: 'Важка', base: 16, dex: 0, about: 'Латна, важкі пластини' },
};
export const SHIELD_BONUS = 2;
export const COVERS: Record<string, { name: string; bonus: number; about: string }> = { none: { name: 'Без укриття', bonus: 0, about: '' }, part: { name: 'Часткове', bonus: 2, about: 'Стіл, низька огорожа' }, good: { name: 'Значне', bonus: 5, about: 'Бійниця, вузьке вікно' }, full: { name: 'Повне', bonus: 0, about: 'Стіна, закриті двері: пряму атаку заблоковано' } };
export const ACTIONS: [string, string][] = [['Атака', 'Фізична або магічна атака'], ['Закляття', 'Створення магічного ефекту'], ['Ривок', 'Додаткове переміщення'], ['Відхід', 'Вихід із ближнього бою без атаки реакцією'], ['Ухилення', 'Ускладнення атак противника; ефект визначає майстер'], ['Допомога', 'Допомога іншій істоті'], ['Підготовка', 'Дія при визначеній умові'], ['Використання предмета', 'Зілля, артефакт, механізм'], ['Стабілізація', 'Припинення вмирання']];

/* ---------- Розділ 8: набори й рецепти ---------- */
export const KIT_COMMON = ['Рюкзак', 'Звичайний одяг', 'Фляга', 'Їжа на 3 дні', 'Спальник', 'Мотузка'];
/** Предмети набору: ключ зброї, броня, щит, зілля чи просто назва. */
export const KITS: Record<string, { name: string; items: [string, string, number][] }> = {
  warrior: { name: 'Воїна', items: [['weapon', 'longsword', 1], ['armor', 'medium', 1], ['shield', '', 1]] },
  assassin: { name: 'Асасина', items: [['weapon', 'dagger', 2], ['weapon', 'shortsword', 1], ['armor', 'light', 1]] },
  tank: { name: 'Танка', items: [['weapon', 'warhammer', 1], ['armor', 'medium', 1], ['shield', '', 1]] },
  mage: { name: 'Мага', items: [['focus', 'Посох або книга-підсилювач', 1], ['weapon', 'dagger', 1], ['armor', 'light', 1], ['potion', 'smallMana', 1]] },
  summoner: { name: 'Прикликача', items: [['weapon', 'staff', 1], ['focus', 'Предмет-підсилювач', 1], ['armor', 'light', 1], ['potion', 'smallMana', 1]] },
  healer: { name: 'Цілителя', items: [['weapon', 'staff', 1], ['misc', 'Набір цілителя', 1], ['armor', 'light', 1], ['potion', 'smallHeal', 2]] },
  archer: { name: 'Стрільця', items: [['weapon', 'shortbow', 1], ['ammo', 'Стріли', 20], ['weapon', 'dagger', 1], ['armor', 'light', 1]] },
  bard: { name: 'Барда', items: [['focus', 'Музичний інструмент', 1], ['weapon', 'rapier', 1], ['armor', 'light', 1]] },
  oracle: { name: 'Оракула', items: [['weapon', 'staff', 1], ['misc', 'Порожнє вмістилище мани', 3], ['armor', 'light', 1]] },
};
export interface PotionRule { name: string; effect: string; hp: string; mn: string; cures: string; stabilises: boolean; dc: number; hours: number; parts: [string, number][] }
export const POTIONS: Record<string, PotionRule> = {
  smallHeal: { name: 'Мале зілля лікування', effect: '1к6+2 ЗД', hp: '1к6+2', mn: '', cures: '', stabilises: false, dc: 10, hours: 1, parts: [['Основа', 1], ['Цілюща есенція', 1]] },
  heal: { name: 'Зілля лікування', effect: '2к6+4 ЗД', hp: '2к6+4', mn: '', cures: '', stabilises: false, dc: 15, hours: 2, parts: [['Основа', 1], ['Цілюща есенція', 2]] },
  smallMana: { name: 'Мале зілля мани', effect: '1к6+3 МН', hp: '', mn: '1к6+3', cures: '', stabilises: false, dc: 10, hours: 1, parts: [['Основа', 1], ['Безелементальний концентрат мани', 1]] },
  mana: { name: 'Зілля мани', effect: '2к6+6 МН', hp: '', mn: '2к6+6', cures: '', stabilises: false, dc: 15, hours: 2, parts: [['Основа', 1], ['Безелементальний концентрат мани', 2]] },
  antidote: { name: 'Протиотрута', effect: 'Припиняє дію звичайної отрути', hp: '', mn: '', cures: 'звичайна отрута', stabilises: false, dc: 15, hours: 2, parts: [['Основа', 1], ['Очищувальна есенція', 2]] },
  stabilise: { name: 'Зілля стабілізації', effect: 'Стабілізує живу істоту при 0 ЗД; без відновлення ЗД чи ЖЕ', hp: '', mn: '', cures: '', stabilises: true, dc: 15, hours: 2, parts: [['Основа', 1], ['Стабілізувальна есенція', 2]] },
};
export const ACTIVATORS = ['Ручна', 'Голосова', 'Фізична', 'Магічна', 'Часова', 'Умовна'];
/** Розділ 8: «одна тека, дві теки, сто тек». */
export function teky(n: number): string {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${n.toLocaleString('uk')} ${!Number.isInteger(n) ? 'теки' : b === 1 && a !== 11 ? 'тека' : b >= 2 && b <= 4 && (a < 12 || a > 14) ? 'теки' : 'тек'}`;
}
