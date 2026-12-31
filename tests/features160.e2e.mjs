// Нове у 1.6.0 на справжній програмі: перехід із 1.5.0, повний екран, пантеон, політика, звуки, Discord, копії.
//   EDIR_WM=openbox EDIR_OLD_APP=…/1.5.0/edir-tendaris EDIR_APP=…/edir-tendaris node tests/features160.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, sqlite } from './driver.mjs';

const oldApp = process.env.EDIR_OLD_APP, app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const data = dir('data');
const opt = (t) => `//div[contains(@class,"select-pop")]//*[contains(@class,"opt")][normalize-space(.)="${t}"]`;

await run(async (start) => {
  let a = await start(data, oldApp);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Зерра');
  for (const n of ['Перун', 'Мокош', 'Велес', 'Дана']) { await a.go('gods'); await a.button('Додати божество'); await a.field('Ім’я', n); }
  await a.field('Титули (перший показується в родоводі)', 'Мати річок');
  for (const n of ['Аркенваль', 'Вельдор', 'Таргос']) { await a.go('states'); await a.button('Створити державу'); await a.field('Назва держави', n); }
  await sleep(900); await a.end();
  const [w] = sqlite(path.join(data, 'app.db'), 'select dir from universes')[0], folder = path.join(data, w), db = path.join(folder, 'edir.db');
  const rows = (kind) => sqlite(db, 'select data from entities').map(([x]) => JSON.parse(x)).filter((e) => (!kind || e.kind === kind) && !e.del && !e.purged);
  const before = sqlite(db, 'select id, data from entities order by id');

  a = await start(data, app);
  await enter(a, 'Зерра'); await a.watchErrors(); await sleep(1200);
  check('записи 1.5.0 після переходу ті самі до байта', JSON.stringify(before) === JSON.stringify(sqlite(db, 'select id, data from entities order by id')));
  check('перед переходом зроблено знімок, який не прибирається', fs.readdirSync(path.join(folder, 'backups')).some((f) => f.includes('before-migration-1-6-0')));
  check('версія бази не змінилася', sqlite(db, 'pragma user_version')[0][0] === 1);

  /* Повний екран */
  const size = () => a.js('return [innerWidth, innerHeight, document.documentElement.dataset.full || "off"]');
  if (process.env.EDIR_WM) {
    const [x, y, f] = await size();
    check('типово відкрилася на весь екран', x === 1440 && y === 900 && f === 'on', `${x}×${y} ${f}`);
    check('на повному екрані є кнопки вікна', await a.has('//button[@aria-label="Закрити програму"]') && await a.has('//button[@aria-label="Згорнути"]'));
    await a.key('\uE03B'); await sleep(900);
    const [x2, y2, f2] = await size();
    check('F11 звужує до звичайного вікна', x2 < 1440 && f2 === 'off', `${x2}×${y2} ${f2}`);
    check('у вікні кнопок немає', !(await a.has('//button[@aria-label="Закрити програму"]', 300)));
    await a.key('\uE03B'); await sleep(900);
    check('F11 повертає повний екран', (await size()).join() === '1440,900,on', (await size()).join());
  }

  /* Пантеон */
  await a.go('pantheon');
  await a.button('Створити ієрархію');
  await a.type('//input[@id="pan-name"]', 'Старі боги');
  await a.click('//button[@role="radio"][.//strong[text()="Піраміда"]]');
  await a.click('//button[@aria-label="Прибрати рівень 3"]');
  await a.click('//button[@type="submit"][normalize-space(.)="Створити"]'); await sleep(900);
  const seats = () => rows('seat').sort((x, y) => x.order - y.order), names = () => a.js('return [...document.querySelectorAll("[data-seat] strong")].map((e) => e.textContent)');
  check('наявні боги стали на місця', (await names()).join() === 'Перун,Мокош,Велес,Дана' && seats().length === 4, (await names()).join());
  const seat = (n) => `//div[@data-seat][.//strong[normalize-space(.)="${n}"]]`;
  await a.drag(seat('Перун'), seat('Велес'), async () => check('під час перетягування видно, куди стане', await a.has('//div[contains(@class,"seat") and contains(@class,"target")]') && await a.has('//div[contains(@class,"drag-ghost")]')));
  check('перетягнуті боги помінялися', (await names()).join() === 'Велес,Мокош,Перун,Дана', (await names()).join());
  await a.button('Скасувати'); await sleep(500);
  check('дію можна скасувати', (await names()).join() === 'Перун,Мокош,Велес,Дана', (await names()).join());
  await a.click(seat('Дана'));
  check('натискання відкриває картку бога', await a.has('//aside//h2[normalize-space(.)="Дана"]') && (await a.text()).includes('Мати річок'));
  await a.button('Звільнити місце'); await sleep(500);
  check('бог без місця лишився внизу', await a.has('//div[@aria-label="Нерозставлені боги"]//button[contains(.,"Дана")]'));
  await a.drag('//div[@aria-label="Нерозставлені боги"]//button[contains(.,"Дана")]', seat('Перун')); await sleep(600);
  check('згори на схему: став на місце, попередній — унизу', (await names())[0] === 'Дана' && await a.has('//div[@aria-label="Нерозставлені боги"]//button[contains(.,"Перун")]'), (await names()).join());
  await a.button('Рівні та місця');
  await a.click('//button[@aria-label="Місць: Другий рівень: більше"]'); await a.button('Додати рівень'); await sleep(700);
  check('місць і рівнів стало більше', rows('pantheon')[0].levels.length === 3 && seats().length === 6, `${rows('pantheon')[0].levels.length} / ${seats().length}`);
  await a.button('Форма й тло');
  const forms = [];
  for (const f of ['Багатогранник', 'Дерево пантеону', 'Концентричні кола', 'Небесні орбіти', 'Рада богів', 'Піраміда']) {
    await a.click('//button[@id="pan-form"]'); await a.click(opt(f)); await sleep(350);
    forms.push(await a.js('return [document.querySelector("[data-scenery]").dataset.scenery, document.querySelectorAll("[data-seat]").length].join(":")')); await a.shot(`pantheon-${forms.at(-1).split(':')[0]}`);
  }
  check('усі форми малюються зі своїм тлом і тими самими місцями', forms.join() === 'polygon:6,tree:6,circles:6,orbits:6,council:6,pyramid:6', forms.join());
  await a.js('const i = document.querySelector("[aria-label=Затемнення]"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, 70); i.dispatchEvent(new Event("input", { bubbles: true }));'); await sleep(600);
  check('затемнення збережено в цій ієрархії', rows('pantheon')[0].dim === 70);
  const z = () => a.js('return document.querySelector(".board-scene").style.transform');
  const z0 = await z(); await a.click('//button[@aria-label="Збільшити"]'); await a.drag([500, 780], [640, 700]);
  check('схема наближається й рухається', z0 !== await z()); await a.click('//button[@aria-label="Показати все"]'); await sleep(400);
  check('«показати все» повертає вигляд', z0 === await z(), `${z0} / ${await z()}`);
  const gods = rows('god'); check('з богами нічого не сталося', gods.length === 4 && JSON.stringify(gods.map((g) => g.name).sort()) === JSON.stringify(['Велес', 'Дана', 'Мокош', 'Перун']));

  /* Політика */
  await a.go('politics'); await sleep(400);
  check('держави вже на мапі', (await a.js('return document.querySelectorAll("[data-state]").length')) === 3);
  const st = Object.fromEntries(rows('state').map((s) => [s.name, s.id])), node = (n) => `//div[@data-state="${st[n]}"]/span[contains(@class,"flag")]`;
  await a.drag(node('Таргос'), [900, 640]); await sleep(600);
  const spot = rows('polnode')[0]; check('місце держави збережено', rows('polnode').length === 1 && spot.stateId === st['Таргос']);
  await a.click(node('Таргос')); await a.click(node('Аркенваль')); await a.click('//button[@aria-label="Закрити панель"]');
  // Потягнути за кружечок від держави до держави.
  await a.drag(`//div[@data-state="${st['Аркенваль']}"]//span[contains(@class,"handle")]`, node('Вельдор'));
  check('лінія від держави до держави відкриває форму з обома', await a.has('//button[@id="side-Перша держава"][contains(.,"Аркенваль")]') && await a.has('//button[@id="side-Друга держава"][contains(.,"Вельдор")]'));
  const type = (t) => a.click(`//button[@role="radio"][normalize-space(.)="${t}"]`);
  await a.js('window.__snd = []; document.addEventListener("edir-sound", (e) => window.__snd.push(e.detail))');
  await type('Союз'); await a.field('Дата', '1200'); await a.button('Записати'); await sleep(600);
  check('союз записано', rows('pact').length === 1 && rows('pact')[0].type === 'ally');
  check('пролунав звук союзу', (await a.js('return window.__snd.filter((x) => x.startsWith("pol")).join()')) === 'polAlly', await a.js('return window.__snd.join()'));
  await a.js('window.__snd = []');
  await a.button('Нові відносини');
  await a.click('//button[@id="side-Перша держава"]'); await a.click(opt('Вельдор')); await a.click('//button[@id="side-Друга держава"]'); await a.click(opt('Аркенваль'));
  await type('Війна');
  check('попередження: союз і війна водночас неможливі', (await a.text()).includes('не може діяти: союз'));
  await a.field('Дата', '1210'); await a.button('Записати'); await sleep(900);
  const pact = (t) => rows('pact').find((p) => p.type === t);
  check('війна почалася, союз завершено тією ж датою', pact('war') && !pact('war').ended && pact('ally').ended === '1' && pact('ally').end === '1210');
  check('події стали в хронології обох держав', rows('event').some((e) => e.title === 'Початок війни: Вельдор — Аркенваль' && e.stateIds.includes(st['Аркенваль']) && e.dateStart === '1210'));
  const sounds = await a.js('return window.__snd.join()'); check('звук оголошення війни, один раз', sounds.split(',').filter((x) => x === 'polWar').length === 1, sounds);
  await a.shot('politics');
  for (const n of ['Аркенваль', 'Вельдор']) { await a.go(`s-${st[n]}-pol`); const t = await a.text(); check(`${n}: у картці видно війну й історію`, t.includes('у стані війни') && t.includes('Почалася війна') && !t.includes('Союзники')); }
  check('перегляд карток звуків не повторює', (await a.js('return window.__snd.filter((x) => x.startsWith("pol")).length')) === 1);
  await a.go(`politics-${st['Вельдор']}`); await a.click('//button[starts-with(@aria-label,"Відносини: Війна")]'); await a.button('Завершити війну'); await a.field('Дата', '1215'); await a.button('Записати'); await sleep(700);
  check('мир: війна завершена, а історія лишилася', pact('war').ended === '1' && pact('war').end === '1215' && rows('pactlog').filter((l) => l.pactId === pact('war').id).map((l) => l.act).join() === 'start,end');
  check('звук миру', (await a.js('return window.__snd.filter((x) => x.startsWith("pol")).join()')) === 'polWar,polPeace', await a.js('return window.__snd.join()'));
  await a.go(`politics-${st['Аркенваль']}`); await a.click('//button[contains(@class,"chip")][contains(.,"Знать загалом")]');
  await a.js('const i = document.querySelector("[aria-label=\'Точне значення\']"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, -60); i.dispatchEvent(new Event("input", { bubbles: true }));');
  await a.field('Дата', '1216'); await a.button('Записати зміну'); await sleep(700);
  check('ставлення знаті записано окремо від відносин', rows('mood').length === 1 && rows('mood')[0].value === -60 && rows('pact').length === 2 && (await a.text()).includes('сильне невдоволення'));

  /* Налаштування */
  await a.go('options-pantheon'); const pan = await a.has('//*[@id="set-pantheon"]//*[@aria-label="Титул під іменем"]'); await a.go('options-politics');
  check('категорії «Пантеон» і «Політична мапа»', pan && await a.has('//*[@id="set-politics"]//*[@aria-label="Підписи відносин на мапі"]')); await a.go('options-sounds');
  check('звуки політики мають вимикач, гучність і категорії', await a.has('//*[@aria-label="Звуки політичних подій"]') && await a.has('//*[@aria-label="Гучність: звуки політичних подій"]') && await a.has('//button[@aria-pressed="true"][normalize-space(.)="Війна й мир"]'));
  await a.js('window.__snd = []'); await a.click('//button[normalize-space(.)="Оголошення війни"]'); await sleep(300);
  check('політичний звук можна прослухати', (await a.js('return window.__snd.join()')).includes('polWar'));
  await a.go('options-ambient'); await a.js('document.querySelector("[aria-label=\'Атмосфера: Головне меню\']").scrollIntoView({ block: "center" })'); await sleep(900);
  await a.js('document.querySelector("[aria-label=\'Атмосфера: Головне меню\']").click()'); await sleep(250);
  check('нова атмосфера в переліку', await a.js('const o = [...document.querySelectorAll(".select-pop .opt")].find((x) => x.textContent.trim() === "голоси в сусідній залі"); o?.click(); return !!o'), await a.js('return document.querySelector(".select-pop")?.textContent || "переліку немає"')); await sleep(300);
  await a.click('//button[@aria-label="Прослухати: Головне меню"]'); await sleep(1800);
  check('голоси звучать', (await a.js('return document.documentElement.dataset.scene')) === 'crowd');
  await a.go('options-discord'); check('Discord типово вимкнено', !(await a.js('return document.querySelector("[aria-label=\'Дозволити Discord Rich Presence\']").checked')) && (await a.invoke('presence_status')).state === 'off');
  await a.js('document.querySelector("[aria-label=\'Дозволити Discord Rich Presence\']").click()'); await sleep(2500);
  const t = await a.text(); check('увімкнено без введення Application ID', !(await a.has('//span[normalize-space(.)="Application ID"]', 300)) && !t.includes('Потрібен Application ID') && (await a.invoke('presence_status')).state !== 'off', JSON.stringify(await a.invoke('presence_status')));
  await a.js('document.querySelector("[aria-label=\'Дозволити Discord Rich Presence\']").click()'); await sleep(1500);
  check('вимкнено одним перемикачем', (await a.invoke('presence_status')).state === 'off');
  if (process.env.EDIR_WM) { await a.go('options-look'); await a.click('//button[@aria-label="Вікно під час запуску"]'); await a.click(opt('звичайне вікно')); await sleep(400); }
  check('помилок не було', !(await a.errors()).length, (await a.errors()).join('; '));
  await a.end();

  /* Після перезапуску */
  a = await start(data, app);
  await enter(a, 'Зерра'); await a.watchErrors();
  if (process.env.EDIR_WM) check('вибір «звичайне вікно» діє від запуску', (await a.js('return [innerWidth < 1440, document.documentElement.dataset.full || "off"].join()')) === 'true,off', (await a.js('return innerWidth + " " + document.documentElement.dataset.full')));
  await a.go('pantheon'); await sleep(600);
  check('ієрархія після перезапуску та сама', (await a.js('return [...document.querySelectorAll("[data-seat] strong")].map((e) => e.textContent)')).slice(0, 3).join() === 'Дана,Мокош,Велес' && (await a.js('return document.querySelector(".board-back > i").style.opacity')) === '0.7');
  await a.go('politics'); await sleep(500);
  check('мапа після перезапуску та сама', JSON.stringify(rows('polnode')[0]) === JSON.stringify(spot) || rows('polnode')[0].x === spot.x);
  // Інший всесвіт нічого з цього не бачить.
  await a.click('//button[contains(@class,"nav")][contains(.,"Головне меню")]'); await createUniverse(a, 'Інший'); await a.go('politics');
  check('інший всесвіт порожній', (await a.text()).includes('Поки немає держав')); await a.go('pantheon'); check('і без ієрархій', (await a.text()).includes('Ієрархій ще немає'));
  check('помилок не було й після перезапуску', !(await a.errors()).length, (await a.errors()).join('; '));
  await a.end();

  /* Повернення до 1.5.0: чужі види не стираються. */
  const count = rows().length; a = await start(data, oldApp); await enter(a, 'Зерра'); await a.go('gods'); check('1.5.0 відкриває ту саму базу', (await a.text()).includes('Мокош'));
  await a.go(`s-${st['Таргос']}-info`); await a.field('Альтернативні назви', 'Т'); await sleep(900); await a.end();
  check('і не стирає пантеон та політику', rows().length === count && rows('pact').length === 2 && rows('seat').length === 6);
});
