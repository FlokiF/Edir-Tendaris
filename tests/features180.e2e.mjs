// Zerra RPG у справжній програмі: оновлення з 1.7.1, книга, встановлення, персонаж, гра, зв'язки, хронологія, копії, другий усесвіт, вимкнення.
//   EDIR_OLD_APP=…/1.7.1/edir-tendaris EDIR_APP=…/edir-tendaris node tests/features180.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP, app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris'), data = dir('data');
await run(async (start) => {
  let a = await start(data, oldApp || app);
  await register(a, 'Ада', 'pass-12345'); await createUniverse(a, 'Зерра');
  const make = async (section, button, name, label = 'Назва') => { await a.go(section); await a.button(button); await a.field(label, name); await sleep(150); };
  await make('chars', 'Додати персонажа', 'Рексар', 'Ім’я'); await make('places', 'Додати місце', 'Перевал'); await make('states', 'Створити державу', 'Аркен', 'Назва держави');
  await sleep(1200); await a.end();
  const [w] = sqlite(path.join(data, 'app.db'), 'select dir from universes')[0], folder = path.join(data, w), db = path.join(folder, 'edir.db');
  const rows = (kind) => sqlite(db, 'select data from entities').map(([x]) => JSON.parse(x)).filter((e) => (!kind || e.kind === kind) && !e.del && !e.purged), docs = (c) => rows('mod').filter((d) => d.collection === c), saved = () => sleep(900);
  const before = rows();

  /* 1, 2. Меню, книга, встановлення */
  a = await start(data, app); await sleep(1200);
  const book = () => a.js('const x = document.querySelector("[data-book=\'zerra.rpg\']"); return x && [x.dataset.status, x.getAttribute("aria-disabled"), x.getAttribute("aria-label")]');
  const b1 = await book(); check('книга Zerra RPG на полиці, ще не встановлена', b1?.[0] === 'available' && b1[1] === 'false' && b1[2].includes('RPG-сесій у всесвіті Зерри'), JSON.stringify(b1));
  await a.js('document.querySelector("[data-book=\'zerra.rpg\']").focus()'); await sleep(300); check('книга розповідає про себе', (await a.js('return document.querySelector(".tome-note")?.textContent || ""')).includes('Character Manager')); await a.shot('180-menu');
  await enter(a, 'Зерра'); await a.watchErrors(); await sleep(900);
  check('записи 1.7.1 на місці', before.every((e) => rows().some((x) => x.id === e.id)));
  await a.go('options-modules'); await a.button('Встановити'); await a.button('Дозволити'); await sleep(700); check('встановлено й увімкнено', (await a.text()).includes('увімкнено') && await a.has('//button[normalize-space(.)="Відкрити"]'));
  await a.button('Відкрити'); await sleep(1200); check('модуль відкрився, нічого не створив сам', (await a.text()).includes('У цьому всесвіті ще не грали') && rows('mod').length === 0);

  const inside = () => a.js('return [document.querySelector(".shell").dataset.in, !!document.querySelector(".module-space"), [...document.querySelectorAll(".sidebar .nav-label")].map((x) => x.textContent)]');
  let sp = await inside(); check('модуль — окремий простір: своя панель без розділів редактора', sp[0] === 'zerra.rpg' && sp[1] && sp[2].includes('Персонажі гри') && sp[2].includes('Редактор усесвіту') && !sp[2].some((x) => ['Держави', 'Династії', 'Огляд всесвіту'].includes(x)) && !(await a.has('//button[contains(@class,"search-open")]', 200)), JSON.stringify(sp)); await a.shot('180-space');
  await a.button('Редактор усесвіту'); await sleep(400); sp = await inside(); check('вихід у редактор: від модуля лише вхід', sp[0] === 'editor' && sp[2].includes('Держави') && sp[2].includes('Zerra RPG') && !sp[2].includes('Персонажі гри')); await a.click('//button[@data-enter="zerra.rpg"]'); await sleep(400); check('і назад у модуль', (await inside())[0] === 'zerra.rpg');
  await a.go('options-sounds'); await sleep(300); check('налаштування, відкриті з модуля, не викидають у редактор', (await inside())[0] === 'zerra.rpg');

  /* Створення персонажа за кроками */
  const pick = (t) => a.click(`//button[contains(@class,"rpg-pick")][strong[normalize-space(.)="${t}"]]`), chip = (group, t) => a.click(`//div[@role="group"][@aria-label="${group}"]//button[contains(normalize-space(.),"${t}")]`), next = () => a.button('Далі');
  await a.go('mod-zerra.rpg-heroes-new'); await sleep(500); await a.field('Ім’я', 'Вейр'); await pick('Демон'); await pick('Асасин');
  await a.click('//button[@aria-label="Персонаж із бібліотеки: обрати"]'); await sleep(300); await a.click('//div[contains(@class,"dialog")]//*[contains(@class,"pick-row") or self::button or self::label][contains(.,"Рексар")]'); await sleep(300); await a.js('document.querySelector(".pick-scrim") && window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))'); await sleep(300);
  await next(); await pick('Міський квартал'); await pick('Розвідник'); await next();
  for (const [name, n] of [['Сила', 2], ['Спритність', 7], ['Статура', 6], ['Інтелект', 5], ['Мудрість', 4]]) for (let i = 0; i < n; i++) await a.click(`//button[@aria-label="Збільшити: ${name}"]`);
  await chip('Бонус: Спритність', '+2'); await chip('Бонус: Статура', '+1'); check('27 очок розподілено', (await a.text()).includes('витрачено 27 із 27')); await a.shot('180-points'); await next();
  for (const s of ['Скритність', 'Акробатика', 'Розслідування', 'Уважність']) await chip('Навички', s); for (const s of ['Кинджал', 'Короткий меч']) await chip('Зброя', s); for (const s of ['Шкіряні', 'Інженерні']) await chip('Інструменти', s); await next();
  for (const s of ['Вогняний спис', 'Крижаний щит', 'Тіньові пута']) await a.click(`//article[@data-spell="${s}"]//button[normalize-space(.)="Взяти"]`); await next(); await pick('Набір Асасина'); await a.button('Створити персонажа'); await sleep(900); await saved();
  let h = docs('heroes')[0]?.data; check('персонаж створений за правилами (приклад Вейра)', h && h.hp === 30 && h.pools[0].now === 45 && h.pools[0].element === 'dark' && h.ab.dex === 17 && h.ab.con === 15 && h.spells.length === 3 && h.start.two === 'dex', JSON.stringify(h && [h.hp, h.pools, h.ab]));
  const id = docs('heroes')[0].id, rex = before.find((e) => e.name === 'Рексар'); check('5. лист посилається на біографію за сталим id', h.links.some((l) => l.id === rex.id)); const text = await a.text(); check('лист показує КБ 15, СК опору 13, 6 комірок', /КБ\s*15/.test(text) && /СК опору\s*13/.test(text) && /3 \/ 6/.test(text)); await a.shot('180-sheet');

  /* Гра */
  await a.click('//div[contains(@class,"rpg-headbars")]//button[contains(.,"Шкода")]'); await sleep(300); await a.js('const i = document.querySelector("[aria-label=\'Шкода 1\']"); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "12"); i.dispatchEvent(new Event("input", { bubbles: true }))'); await sleep(200); await a.button('Застосувати'); await sleep(400); await a.button('Готово'); await saved(); check('шкода змінила ЗД і потрапила в журнал', docs('heroes')[0].data.hp === 18 && docs('journal')[0]?.data.entries.some((e) => e.kind === 'fight'));
  await a.go(`mod-zerra.rpg-heroes-${id}-magic`); await sleep(400); await a.click('//article[@data-spell="Крижаний щит"]//button[contains(.,"Застосувати")]'); await sleep(300); await a.click('//div[contains(@class,"rpg-window")]//button[contains(@class,"primary")]'); await sleep(700); await a.shot('180-cast'); await a.button('Готово'); await saved(); h = docs('heroes')[0].data; check('закляття: мана списана, бар’єр і концентрація діють', h.pools[0].now === 41 && h.effects.length === 1 && h.effects[0].barrier > 1 && h.effects[0].conc, JSON.stringify([h.pools[0].now, h.effects]));
  await a.click('//button[contains(.,"Скасувати дію")]'); await saved(); h = docs('heroes')[0].data; check('скасування повернуло ману й прибрало ефект', h.pools[0].now === 45 && !h.effects.length);
  await a.go(`mod-zerra.rpg-heroes-${id}-growth`); await sleep(400); await a.click('//button[contains(@class,"chip")][starts-with(normalize-space(.),"Значна 100")]'); await a.button('Отримати'); await saved(); h = docs('heroes')[0].data; check('досвід: 100, порівну 50 керованих', h.xp.total === 100 && h.xp.free === 50 && Object.values(h.xp.bank).reduce((x, y) => x + y, 0) === 50); check('рівень 2', (await a.text()).includes('Рівень 2'));
  check('біографія від гри не змінилася', JSON.stringify(rows('character').find((e) => e.id === rex.id)) === JSON.stringify(rex));
  await a.go('search'); await sleep(200); await a.js('const i = document.getElementById("global-search"); i.focus(); document.execCommand("insertText", false, "вейр")'); await sleep(400); check('загальний пошук знаходить персонажа гри', await a.has('//button[@data-module-hit][contains(.,"Вейр")]')); await a.click('//button[@data-module-hit]'); await sleep(500); check('і відкриває його лист', (await a.js('return location.hash')).includes(id));
  await a.go(`chars-${rex.id}`); await sleep(500); check('у біографії видно зв’язок із листом', (await a.text()).includes('Персонаж гри, Zerra RPG')); await a.click('//button[contains(@class,"space-back")]'); await sleep(400); check('з біографії є повернення в модуль на той самий лист', (await a.js('return location.hash')).includes(id));

  /* Кампанія й хронологія */
  await a.go('mod-zerra.rpg-campaigns'); await sleep(300); await a.button('Нова кампанія'); await sleep(600); const cid = docs('campaigns')[0]?.id || (await saved(), docs('campaigns')[0].id);
  await a.click('//button[@aria-label="Місця та держави: обрати"]'); await sleep(300); await a.click('//div[contains(@class,"dialog")]//*[contains(@class,"pick-row") or self::button or self::label][contains(.,"Перевал")]'); await sleep(300); await a.js('document.querySelector(".pick-scrim") && window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))'); await saved(); check('8. кампанія пов’язана з географією', docs('campaigns')[0].data.links.some((l) => l.kind === 'place' && l.name === 'Перевал'));
  await a.go(`mod-zerra.rpg-campaigns-${cid}-party`); await sleep(300); await a.click('//button[contains(.,"Додати персонажа")]'); await sleep(200); await a.click('//div[contains(@class,"rpg-window")]//button[normalize-space(.)="Додати"]'); await a.button('Готово'); await saved();
  await a.go(`mod-zerra.rpg-campaigns-${cid}-sessions`); await sleep(300); await a.button('Нова сесія'); await a.button('Додати подію'); await a.field('Подія', 'Битва на перевалі'); await saved(); check('подія сесії сама в хронологію не йде', rows('event').length === 0);
  await a.click('//button[contains(.,"До хронології всесвіту")]'); await sleep(300); await a.field('Дата у вашому літочисленні', '412'); await a.button('Додати до хронології'); await sleep(700); await saved(); const ev = rows('event')[0]; check('9. за бажанням подія стала в хронологію', ev?.title === 'Битва на перевалі' && ev.dateStart === '412' && docs('campaigns')[0].data.sessions[0].events[0].event?.id === ev.id, JSON.stringify(ev));
  await a.shot('180-session');

  /* 10. Теми */
  for (const theme of ['parchment', 'amethyst', 'dark']) { await a.js('document.documentElement.dataset.theme = arguments[0]', theme === 'dark' ? '' : theme); await a.go(`mod-zerra.rpg-heroes-${id}`); await sleep(400); const c = await a.js('const q = (s) => getComputedStyle(document.querySelector(s)); return [q(".rpg-hp i").backgroundImage.length > 10, q(".rpg-ability").backgroundColor, q(".card").backgroundColor]'); check(`10. тема «${theme}»: плитка гри має поверхню теми`, c[0] && c[1] === c[2], JSON.stringify(c)); await a.shot(`180-${theme}`); }

  /* 4. Другий усесвіт; 14. вимкнення; 13. перезапуск */
  await a.end(); a = await start(data, app); await sleep(900); await createUniverse(a, 'Інший світ'); await sleep(600); await a.go('mod-zerra.rpg-heroes'); await sleep(700); check('4. в іншому всесвіті чужих персонажів немає', (await a.text()).includes('Ще немає персонажів гри') && !(await a.text()).includes('Вейр'));
  await a.end(); a = await start(data, app); await sleep(900); check('книга на полиці вже ввімкнена', (await book())?.[0] === 'active'); await enter(a, 'Зерра'); await a.watchErrors(); await sleep(700); await a.go('mod-zerra.rpg-heroes'); await sleep(700); check('13. після перезапуску персонаж на місці', (await a.text()).includes('Вейр'));
  const state = JSON.stringify(docs('heroes')[0].data); await a.go('options-modules'); await a.button('Вимкнути'); await sleep(400); await a.go(`mod-zerra.rpg-heroes-${id}`); await sleep(400); check('вимкнений модуль приховано, решта працює', (await a.text()).includes('Доповнення недоступне') && !(await a.has('//div[@data-modules]')) && JSON.stringify(docs('heroes')[0].data) === state);
  await a.go('options-modules'); await a.button('Увімкнути'); await sleep(500); await a.go(`mod-zerra.rpg-heroes-${id}`); await sleep(700); check('14. після ввімкнення все повернулося', (await a.text()).includes('Вейр') && JSON.stringify(docs('heroes')[0].data) === state);

  /* 11. Копії */
  await a.go('backups'); await sleep(500); await a.button('Зробити знімок зараз').catch(() => a.click('//button[contains(.,"знімок")]')); await sleep(900); const snaps = fs.readdirSync(path.join(folder, 'backups')).filter((f) => f.endsWith('.db') || f.endsWith('.sqlite') || f.includes('.')); const last = snaps.map((f) => path.join(folder, 'backups', f)).sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs)[0]; let held = []; try { held = sqlite(last, 'select data from entities').map(([x]) => JSON.parse(x)).filter((e) => e.kind === 'mod'); } catch (e) { held = [String(e)]; } check('11. знімок бази містить ігрові дані', held.some((e) => e.collection === 'heroes' && e.name === 'Вейр'), last);
  const errs = await a.errors(); check('помилок у вікні не було', !errs.length, JSON.stringify(errs)); await a.end();

  /* Стара програма відкриває ту саму базу й не стирає гри */
  if (oldApp) { a = await start(data, oldApp); await sleep(900); await enter(a, 'Зерра'); await a.go('chars'); await sleep(800); await a.end(); check('1.7.1 відкриває базу й не чіпає ігрових записів', JSON.stringify(docs('heroes')[0].data) === state); }
});
