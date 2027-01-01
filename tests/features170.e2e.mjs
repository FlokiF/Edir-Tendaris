// Нове у 1.7.0 на справжній програмі: перехід із 1.6.0, посилання замість тексту, книги доповнень, заставка, налаштування, третя тема.
//   EDIR_OLD_APP=…/1.6.0/edir-tendaris EDIR_APP=…/edir-tendaris node tests/features170.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP, app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const data = dir('data');
const picker = (label) => `//button[@aria-label="${label}: обрати"]`;
const root = (a, k) => a.js('return document.documentElement.dataset[arguments[0]] || ""', k);

await run(async (start) => {
  /* Світ, записаний у 1.6.0: назви текстом. */
  let a = await start(data, oldApp);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Зерра');
  // Текст у редакторі: клацнути, потім друкувати вставленням, як це робить людина.
  const write = async (label, text) => { await a.js('const f = [...document.querySelectorAll(".field")].find((x) => x.querySelector(":scope > label")?.textContent === arguments[0]); f.scrollIntoView({ block: "center" }); f.querySelector(".rt-body").focus(); document.execCommand("insertText", false, arguments[1]);', label, text); await sleep(250); };
  const make = async (section, button, name, label = 'Назва') => { await a.go(section); await a.button(button); await a.field(label, name); await sleep(150); };
  await make('gods', 'Додати божество', 'Азар', 'Ім’я'); await make('gods', 'Додати божество', 'Мірна', 'Ім’я');
  await make('periods', 'Додати період', 'Доба попелу');
  await make('states', 'Створити державу', 'Аркен', 'Назва держави'); await a.field('Назва історичного періоду', 'Доба попелу').catch(() => {});
  await make('states', 'Створити державу', 'Вель', 'Назва держави');
  await make('rels', 'Додати релігію', 'Попіл'); await write('Основні божества', 'Азар, Мірна'); await a.field('Засновник (якщо є)', 'Азар');
  await make('rels', 'Додати релігію', 'Тиша'); await write('Основні божества', 'Азар, творець світу'); await a.field('Засновник (якщо є)', 'Старий Тох');
  await make('wars', 'Додати конфлікт', 'Річкова війна'); await write('Одна сторона', 'Аркен'); await write('Інша сторона', 'Вель, Селяни');
  await sleep(1200); await a.end();
  const [w] = sqlite(path.join(data, 'app.db'), 'select dir from universes')[0], folder = path.join(data, w), db = path.join(folder, 'edir.db');
  const rows = (kind) => sqlite(db, 'select data from entities').map(([x]) => JSON.parse(x)).filter((e) => (!kind || e.kind === kind) && !e.del && !e.purged);
  const one = (kind, name) => rows(kind).find((e) => (e.title || e.name) === name);
  const before = rows();
  check('світ 1.6.0 підготовлено', one('religion', 'Попіл').deities.includes('Азар') && one('conflict', 'Річкова війна').sideA.includes('Аркен'));

  /* Перехід */
  a = await start(data, app, { keepIntro: '1' });
  const steady = async () => { for (let i = 0; i < 80; i++) { if (await a.js('return !!document.querySelector(".intro.playing")')) return true; await sleep(60); } return false; };
  const book = await steady() && await a.js('const an = document.querySelector(".intro").getAnimations({ subtree: true }); an.forEach((x) => { x.pause(); x.currentTime = 950; }); const q = (s) => document.querySelector(s).getBoundingClientRect(); const i = q(".intro-inside"), p = q(".intro-right"); return { h: Math.round(i.height), page: Math.round(p.height), left: Math.round(p.left - i.left), w: Math.round(p.width) }');
  check('заставка: внутрішній бік обкладинки видно на всю висоту сторінки', book && book.h >= book.page && book.left > book.w * 0.8, JSON.stringify(book));
  await a.js('document.querySelector(".intro")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }))'); await sleep(700);
  check('після заставки меню вже не чекає', (await root(a, 'intro')) === '');

  /* Книги доповнень */
  const tomes = await a.js('return [...document.querySelectorAll(".shelves .tome")].map((x) => [x.dataset.book, x.dataset.status, x.getAttribute("aria-disabled")])');
  check('на полицях стоять книги доповнень, майбутні зачинені', tomes.length === 5 && tomes.every((t) => t[2] === 'true' || t[0] === 'zerra.rpg') && tomes.some((t) => t[1] === 'future') && tomes.filter((t) => t[1] === 'unknown').length === 3, JSON.stringify(tomes));
  await a.js('document.querySelector(".shelves [data-book=\'zerra.map\']").focus()'); await sleep(300);
  check('книга розповідає про себе', (await a.js('return document.querySelector(".tome-note")?.textContent || ""')).includes('Карта Зерри'));
  await a.shot('170-menu');
  const hash = await a.js('return location.hash'); await a.js('document.querySelector(".shelves [data-book=\'zerra.map\']").dispatchEvent(new MouseEvent("click", { bubbles: true }))'); await sleep(400);
  check('і нікуди не веде', (await a.js('return location.hash')) === hash && await a.has('//main[contains(@class,"menu-body")]'));

  await enter(a, 'Зерра'); await a.watchErrors(); await sleep(1500);
  check('перехід пояснено, повідомлення можна прибрати', (await a.text()).includes('Назви, що стали посиланнями: 5')); await a.button('Зрозуміло'); check('і воно зникає', !(await a.text()).includes('Назви, що стали посиланнями'));
  check('знімок перед переходом зроблено', fs.readdirSync(path.join(folder, 'backups')).some((f) => f.includes('before-migration-1-7-0')));
  const g = one('god', 'Азар').id, r = one('religion', 'Попіл'), c = one('conflict', 'Річкова війна');
  check('боги й засновник стали посиланнями', rows('rel').filter((x) => [x.a, x.b].includes(r.id)).length === 2 && r.founderIds.join() === g && r.deities === '' && r.founder === '', JSON.stringify([r.deities, r.founder, r.founderIds]));
  check('неоднозначний текст не змінено', one('religion', 'Тиша').deities.includes('Азар, творець світу') && one('religion', 'Тиша').founder.includes('Старий Тох'));
  check('сторона війни: відома стала посиланням, мішана лишилася текстом', c.sideAIds.join() === one('state', 'Аркен').id && c.sideB.includes('Селяни') && !c.sideBIds.length);
  check('період заснування — посилання', one('state', 'Аркен').fPeriodId === one('period', 'Доба попелу').id && one('state', 'Аркен').fPeriod === '');
  check('записи ті самі, нічого не зникло', before.every((e) => rows().some((x) => x.id === e.id)) && rows().length === before.length + 2);

  /* Посилання в роботі */
  await a.go(`gods-${g}`); await a.js('const i = [...document.querySelectorAll(".field label")].find((x) => x.textContent === "Ім’я").parentElement.querySelector("input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "Азарель"); i.dispatchEvent(new Event("input", { bubbles: true }));');
  await a.go(`rels-${r.id}`); await sleep(300);
  check('нове ім’я бога видно в релігії', (await a.text()).includes('Азарель'));
  await a.go(`wars-${c.id}`);
  await a.click('//button[contains(@class,"chip")][contains(.,"Вель")][contains(.,"пов’язати")]'); await sleep(200);
  await a.click('//button[contains(@class,"chip")][contains(.,"Селяни")][contains(.,"обрати")]');
  await a.click('//button[@aria-label="Вид нового запису"]'); await a.click('//div[contains(@class,"select-pop")]//*[contains(@class,"opt")][normalize-space(.)="Народ"]'); await a.button('Створити й додати'); await sleep(900);
  const c2 = one('conflict', 'Річкова війна');
  check('назви з тексту зіставлено; вид нового запису обирає людина', c2.sideBIds.length === 2 && c2.sideB === '' && rows('people').some((s) => s.name === 'Селяни') && rows('state').length === 2, JSON.stringify([c2.sideB, c2.sideBIds]));
  await a.shot('170-war');
  await a.go(`s-${one('state', 'Аркен').id}-pol`); check('політика знає супротивника', /Поточні війни[\s\S]*Вель/.test(await a.text()));
  await a.go(`rels-${one('religion', 'Тиша').id}`); await a.click(picker('Боги цієї релігії'));
  await a.click('//div[contains(@class,"pick")]//label[contains(.,"Мірна")]//input'); await a.type('//input[@aria-label="Назва нового запису"]', 'Вей'); await a.button('Створити й додати'); await a.button('Готово'); await sleep(900);
  check('бога можна обрати або створити просто з релігії', rows('god').length === 3 && rows('rel').filter((x) => [x.a, x.b].includes(one('religion', 'Тиша').id)).length === 2);

  /* Налаштування й тема */
  await a.go('options'); check('відкрита лише одна категорія', (await a.js('return document.querySelectorAll(".settings-panel").length')) === 1);
  check('параметрів аметистової теми поки не видно', !(await a.has('//*[@data-amethyst]', 300)));
  await a.click('//*[@role="radiogroup" and @aria-label="Тема"]//button[contains(.,"аметистова")]'); await sleep(400);
  check('тема змінилася без перезапуску', (await root(a, 'theme')) === 'amethyst' && (await a.js('return getComputedStyle(document.body).fontFamily')).includes('Manrope') && await a.has('//*[@data-amethyst]'));
  const slide = (label, v) => a.js('const i = document.querySelector(`input[type=range][aria-label="${arguments[0]}"]`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, arguments[1]); i.dispatchEvent(new Event("input", { bubbles: true }));', label, v);
  const v = (k) => a.js('return document.documentElement.style.getPropertyValue(arguments[0])', k);
  await slide('Фіолетове підсвічування', '20'); await slide('Прозорість панелей', '100'); await slide('Декоративна геометрія', '0'); await sleep(300);
  check('повзунки діють одразу', (await v('--am-glow')) === '0.2' && (await v('--am-solid')) === '0.58' && (await v('--am-deco')) === '0');
  await a.shot('170-look');
  await a.click('//nav[contains(@class,"settings-nav")]//button[@data-cat="sounds"]'); await sleep(300);
  check('у «Звуках» є гучність теми й дотик замість пера', await a.has('//input[@aria-label="Гучність звуків аметистової теми"]') && await a.has('//button[@aria-label="Дотик"]') && !(await a.has('//button[@aria-label="Перо"]', 200)));
  await a.click('//nav[contains(@class,"settings-nav")]//button[@data-cat="ambient"]'); await a.click('//input[@role="switch" and @aria-label="Фонова атмосфера"]'); await sleep(900);
  check('звучить власний фон теми', (await root(a, 'scene')) === 'core', await root(a, 'scene'));
  for (const [r2, n] of [['states', 'states'], [`s-${one('state', 'Аркен').id}-info`, 'info'], ['history', 'atlas'], ['politics', 'politics'], ['gods', 'gods']]) { await a.go(r2); await sleep(500); await a.shot(`170-${n}`); }
  check('помилок не було', !(await a.errors()).length, (await a.errors()).join('; '));
  await sleep(600); await a.end();

  /* Після перезапуску */
  a = await start(data, app); check('тема діє ще до відкриття всесвіту', (await root(a, 'theme')) === 'amethyst' && (await v('--am-glow')) === '0.2');
  await enter(a, 'Зерра'); await a.watchErrors(); await sleep(900);
  check('посилання на місці', one('conflict', 'Річкова війна').sideBIds.length === 2 && one('religion', 'Попіл').founderIds.length === 1);
  await a.go('options-look'); await a.click('//*[@role="radiogroup" and @aria-label="Тема"]//button[contains(.,"темна")]'); await sleep(400);
  check('повернення до темної теми прибирає все аметистове', (await root(a, 'theme')) === 'dark' && (await v('--am-glow')) === '' && (await root(a, 'amMotion')) === '' && !(await a.has('//*[@data-amethyst]', 200)));
  await sleep(1300); check('і повертає звичайний фон', !['core', 'orbit', 'signal'].includes(await root(a, 'scene')), await root(a, 'scene'));
  await a.go('home'); await sleep(700); await a.end();

  /* 1.6.0 відкриває ту саму базу й не стирає нових посилань на диску в незмінених записах. */
  a = await start(data, oldApp); await enter(a, 'Зерра'); await a.go(`rels-${r.id}`);
  check('1.6.0 відкриває базу після 1.7.0', (await a.text()).includes('Азарель')); await a.end();
  check('і нічого не псує', one('religion', 'Попіл').founderIds.length === 1 && one('conflict', 'Річкова війна').sideAIds.length === 1);
});
