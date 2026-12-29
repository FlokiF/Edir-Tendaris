// Наскрізна перевірка 1.5: справжній сервер (зібраний файл) і чотири справжні програми, кожна зі своєю базою.
// Запуск: npm run build && cargo build --release … && node scripts/build-server.mjs && node tests/server150.e2e.mjs
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { run, check, dir, root, sleep, register, createUniverse, enter, sqlite, session as open } from './driver.mjs';

const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const PASS = 'довгий-пароль-1', PORT = 8790, ADDRESS = `127.0.0.1:${PORT}`;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwH4QZYAwAR8oH+Rq28MYAAAAASUVORK5CYII=';
let store = dir('server'), child = null, log = '';
const up = async () => {
  child = spawn(process.execPath, [path.resolve('server/dist/server.mjs')], { env: { ...process.env, EDIR_DATA: store, PORT: String(PORT) } });
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 60; i++) { await sleep(100); if (await fetch(`http://${ADDRESS}/v1/version`).then((r) => r.ok, () => false)) return; }
  throw new Error(`сервер не піднявся: ${log}`);
};
const down = async (signal = 'SIGKILL') => { const c = child; child = null; c.kill(signal); await new Promise((r) => c.on('exit', r)); };

/** Підставний Discord: записує все, що йому надсилають. */
const heard = [];
let discord;
const discordUp = () => new Promise((done) => {
  const at = path.join(root, 'discord-ipc-0');
  fs.rmSync(at, { force: true });
  discord = net.createServer((c) => {
    let buf = Buffer.alloc(0);
    const say = (op, v) => { const b = Buffer.from(JSON.stringify(v)), h = Buffer.alloc(8); h.writeUInt32LE(op, 0); h.writeUInt32LE(b.length, 4); c.write(Buffer.concat([h, b])); };
    c.on('error', () => {});
    c.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8 && buf.length >= 8 + buf.readUInt32LE(4)) {
        const op = buf.readUInt32LE(0), v = JSON.parse(buf.subarray(8, 8 + buf.readUInt32LE(4)));
        buf = buf.subarray(8 + buf.readUInt32LE(4));
        heard.push(v);
        say(1, op === 0 ? { cmd: 'DISPATCH', evt: 'READY' } : { cmd: v.cmd, evt: null, nonce: v.nonce });
      }
    });
  }).listen(at, () => done());
});

const labeled = (label) => `//label[contains(@class,"field")][span[normalize-space(.)="${label}"]]//input`;
const until = async (f, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = await f().catch(() => null); if (v) return v; if (Date.now() > end) return null; await sleep(400); } };
const hint = (a) => a.js('return document.querySelector("[data-indicator=cloud]").dataset.hint');
const tone = (a) => a.js('return document.querySelector("[data-indicator=cloud]").className');
const ripe = (a, re, ms) => until(async () => re.test(await hint(a)), ms);
const green = (a, ms = 40000) => until(async () => /\bok\b/.test(await tone(a)), ms);
const confirm = async (a, name) => { await a.click(`//div[contains(@class,"dialog")]//button[normalize-space(.)="${name}"]`); };
const find = async (a, address = ADDRESS) => { await a.go('server'); await a.js('const i = document.querySelector("#set-server input"); i.scrollIntoView({block: "center"}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, ""); i.dispatchEvent(new Event("input", {bubbles: true}));'); await a.type(labeled('Запрошення або адреса сервера'), address); await a.button('Знайти сервер'); };
const fold = async (a, id) => { await a.js('const d = document.querySelector(`[data-fold="${arguments[0]}"]`); if (!d.open) d.querySelector("summary").click(); d.scrollIntoView({block: "start"});', id); await sleep(700); };
const fill = async (a, label, text) => { await a.js('const el = [...document.querySelectorAll("label.field")].find((l) => l.querySelector("span")?.textContent.trim() === arguments[0]).querySelector("input"); el.scrollIntoView({block: "center"}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ""); el.dispatchEvent(new Event("input", {bubbles: true}));', label); await a.type(labeled(label), text); };
const invite = async (a, role) => {
  await fold(a, 'server.people');
  await a.click('//button[@aria-label="Роль за запрошенням" or (@role="combobox" and @aria-label="Роль за запрошенням")]').catch(() => {});
  await a.click(`//*[@role="option"][normalize-space(.)="${role}"]`).catch(() => {});
  await a.button('Створити запрошення');
  await a.find('//pre[contains(@class,"letter")]');
  return (await a.js('return document.querySelector("pre.letter").textContent')).match(/(https?:\/\/\S+#\S+)/)[1];
};
const joinAs = async (a, name, code) => {
  await register(a, name, 'pass-12345');
  await a.find('//input[@aria-label="Назва нового всесвіту"]');
  await find(a, code);
  await a.find('//*[contains(.,"запрошує вас до всесвіту «Світ Ади»")]');
  await fill(a, 'Логін на сервері', name);
  await fill(a, 'Новий пароль (від 10 знаків)', PASS);
  await fill(a, 'Пароль ще раз', PASS);
  await a.button('Приєднатися');
  await a.find('//button[normalize-space(.)="Код збережено, відкрити всесвіт"]');
  await a.button('Код збережено, відкрити всесвіт');
  await a.find('//button[contains(@class,"world")]', 20000);
};
const chars = async (a) => { await a.go('chars'); return a.js('return document.querySelector("main, #content, .content")?.innerText || document.body.innerText'); };

await run(async (start) => {
  await discordUp();
  const env = { XDG_RUNTIME_DIR: root }, data = ['А', 'Б', 'В', 'Г'].map((x, i) => dir(`pc${i + 1}`));
  await up();
  const setup = log.match(/([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3,})/)?.[1];
  check('сервер стартує порожнім і пише код налаштування в журнал', !!setup, log);

  let a = await start(data[0], app, env);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Світ Ади');
  await a.watchErrors();
  await a.go('chars');
  await a.button('Додати персонажа');
  await a.field('Ім’я', 'Аделаїда').catch(async () => a.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Ім’я")]]//input', 'Аделаїда'));
  await sleep(600);
  const char = await a.js('return location.hash.slice(1)');
  const image = path.join(root, 'p.png');
  fs.writeFileSync(image, Buffer.from(PNG, 'base64'));
  if (await a.has('//input[@type="file"]', 1500)) { await a.type('//input[@type="file"]', image); await a.button('Зберегти кадр'); await sleep(600); }
  check('без сервера індикатор сірий і чесний', /off/.test(await tone(a)) && /лише на цьому/.test(await hint(a)), await hint(a));

  await find(a, '192.168.0.31:8790');
  await a.find('//*[@role="alert" and contains(.,"Tailscale")]');
  check('адресу повз Tailscale відхилено до надсилання пароля', true);
  await find(a);
  await a.find('//button[normalize-space(.)="Налаштувати новий сервер"]');
  await fill(a, 'Код налаштування', setup);
  await fill(a, 'Логін на сервері', 'Ада');
  await fill(a, 'Новий пароль (від 10 знаків)', PASS);
  await fill(a, 'Пароль ще раз', PASS);
  await a.button('Стати власником сервера');
  await a.find('//button[normalize-space(.)="Код збережено"]');
  check('власника створено, код відновлення показано', /[A-Z0-9]{4}(-[A-Z0-9]{4}){4}/.test(await a.text()));
  await a.shot('150-recovery');
  await a.button('Код збережено');
  await a.go('sync');
  await a.button('Зробити цей всесвіт спільним…');
  await confirm(a, 'Вивантажити');
  check('після вивантаження — зелений', !!(await green(a)), await hint(a));
  await a.shot('150-sync');
  await a.go('server');
  const code = await invite(a, 'редактор');
  await a.shot('150-invite');

  // Друга програма працює одночасно з першою.
  let b = await open(data[1], app, env);
  await joinAs(b, 'Бор', code);
  check('друга програма отримала всесвіт', !!(await until(async () => (await chars(b)).includes('Аделаїда'))), await b.text());
  check('…і назву, і зелений стан', !!(await green(b)) && (await b.text()).includes('Світ Ади'), await hint(b));
  await b.go(char);
  check('…і портрет', !!(await until(async () => b.js('return [...document.querySelectorAll("img")].some((i) => i.src.startsWith("data:image"))'))));
  await b.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Титули")]]//textarea', 'королева');
  await a.go(char);
  check('правка Бора сама з’явилася в Ади', !!(await until(async () => (await a.value('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Титули")]]//textarea')) === 'королева')));

  // Політика й пантеон (1.6): Ада записує, у Бора це з’являється саме.
  for (const n of ['Аркен', 'Вель']) { await a.go('states'); await a.button('Створити державу'); await a.type('//div[contains(@class,"field")][label[normalize-space(.)="Назва держави"]]//input', n); }
  await a.go('politics'); await a.button('Нові відносини');
  for (const [k, n] of [['Перша держава', 'Аркен'], ['Друга держава', 'Вель']]) { await a.click(`//button[@id="side-${k}"]`); await a.click(`//*[@role="option"][normalize-space(.)="${n}"]`); }
  await a.click('//button[@role="radio"][normalize-space(.)="Війна"]'); await a.button('Записати');
  await a.go('gods'); await a.button('Додати божество'); await a.type('//div[contains(@class,"field")][label[normalize-space(.)="Ім’я"]]//input', 'Громар');
  await a.go('pantheon'); await a.button('Створити ієрархію'); await a.click('//button[@type="submit"][normalize-space(.)="Створити"]');
  await b.go('politics');
  check('війна, яку записала Ада, видна на мапі Бора', !!(await until(async () => b.js('return [...document.querySelectorAll(".pact")].some((x) => x.getAttribute("aria-label") === "Війна: Аркен — Вель")'))), await b.text());
  await b.go('pantheon');
  check('…і ієрархія пантеону теж', !!(await until(async () => b.js('return [...document.querySelectorAll("[data-seat] strong")].some((x) => x.textContent === "Громар")'))), await b.text());
  await a.go(char); await b.go(char);

  // Сервер зник: обидві працюють далі.
  await down();
  await a.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Походження")]]//*[contains(@class,"rt-body")]', 'від Ади').catch(() => {});
  await b.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Титули")]]//textarea', ' (Бор)');
  await b.go('places'); await b.button('Додати місце').catch(() => {});
  check('сервер вимкнено: сірий стан і лічба змін', !!(await ripe(a, /Сервер недоступний\. \d+ змін/)) && /off/.test(await tone(a)), await hint(a));
  await a.shot('150-offline');
  await a.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Титули")]]//textarea', ' (Ада)');
  await sleep(800);
  await a.end();
  const [w] = sqlite(path.join(data[0], 'app.db'), "select dir from universes where name = 'Світ Ади'")[0];
  const saved = sqlite(path.join(data[0], w, 'edir.db'), `select data from entities where id = '${char.split('-').at(-1)}'`)[0][0];
  check('закрита без сервера програма зберегла правки у себе', saved.includes('(Ада)'));
  await up();
  a = await start(data[0], app, env);
  await enter(a, 'Світ Ади');
  const clash = !!(await until(async () => /Виник конфлікт/.test(await hint(a)) || /Виник конфлікт/.test(await hint(b))));
  check('те саме поле змінили обоє: конфлікт, а не мовчазна заміна', clash, `${await hint(a)} | ${await hint(b)}`);
  const holder = /конфлікт/.test(await hint(a)) ? a : b, other = holder === a ? b : a;
  await holder.go('sync');
  await holder.find('//div[contains(@class,"conflict")]');
  const card = await holder.js('return document.querySelector(".conflict").innerText');
  check('видно обидві версії та автора', card.includes('(Ада)') && card.includes('(Бор)') && /(Ада|Бор),/.test(card), card);
  await holder.shot('150-conflict');
  await holder.button('Лишити все моє');
  check('після рішення обидві програми зелені', !!(await green(holder)) && !!(await green(other)), `${await hint(a)} | ${await hint(b)}`);
  await a.go(char); await b.go(char);
  const title = (x) => x.value('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Титули")]]//textarea');
  check('…і однакові', !!(await until(async () => (await title(a)) === (await title(b)))), `${await title(a)} | ${await title(b)}`);
  await b.end();

  // Ще двоє: переглядач і адміністратор.
  await a.go('server');
  const code3 = await invite(a, 'лише перегляд');
  b = await open(data[2], app, env);
  await joinAs(b, 'Віра', code3);
  check('переглядач бачить записи', !!(await until(async () => (await chars(b)).includes('Аделаїда'))));
  const people = () => b.js('return [...document.querySelectorAll(".nav")].find((n) => n.textContent.includes("Персонажі"))?.textContent.replace(/\\D/g, "")');
  const was = await people();
  await b.button('Додати персонажа').catch(() => {});
  await sleep(500);
  check('…але створити не може', was === '1' && (await people()) === '1', `${was} → ${await people()}`);
  await b.go(char);
  const before = await title(b);
  await b.type('//div[contains(@class,"field")][label[starts-with(normalize-space(.),"Титули")]]//textarea', 'злам').catch(() => {});
  check('…і правки не приймаються', (await title(b)) === before, await title(b));
  await a.go('server'); await fold(a, 'server.people');
  await a.click('//div[contains(@class,"member")][contains(.,"Віра")]//button[normalize-space(.)="Закрити доступ"]').catch(async () => a.click('//div[contains(@class,"member")][contains(.,"Віра")]//button[normalize-space(.)="Закрити доступ"]'));
  await confirm(a, 'Закрити доступ');
  check('закритий доступ видно одразу, копія лишилася', !!(await ripe(b, /закрито/)) && (await chars(b)).includes('Аделаїда'), await hint(b));
  await b.shot('150-revoked');
  await b.end();

  await a.go('server');
  const code4 = await invite(a, 'адміністратор');
  b = await open(data[3], app, env);
  await joinAs(b, 'Гнат', code4);
  await b.go('server'); await fold(b, 'server.people');
  check('адміністратор керує учасниками, але без дозволу власника не запрошує', !!(await until(async () => (await b.text()).includes('Запрошувати нових людей може власник'))) && !(await b.has('//button[normalize-space(.)="Створити запрошення"]', 400)));
  await a.go('server'); await fold(a, 'server.users');
  await a.click('//div[contains(@class,"member")][contains(.,"Гнат")]//label//input');
  await sleep(500);
  await b.button('Перевірити зв’язок');
  check('…а з дозволом — запрошує', await b.has('//button[normalize-space(.)="Створити запрошення"]', 5000));
  await a.shot('150-users');
  await b.go('sync'); await fold(b, 'sync.history');
  const story = await until(async () => { const t = await b.js('return document.querySelector(".shared-log").innerText'); return t.includes('Бор') && t; });
  check('історія: хто, що й коли', !!story && /Ада: створено персонаж/i.test(story), story || '');
  await b.shot('150-history');
  await b.end();

  // Копії: на сервері, на комп’ютері власника, а потім — новий телефон.
  await a.go('server'); await fold(a, 'server.copies');
  await a.button('Зробити копію зараз');
  const copies = path.join(data[0], 'server-backups');
  check('копія сервера лягла на комп’ютер власника', !!(await until(async () => fs.existsSync(copies) && fs.readdirSync(copies).some((f) => f.endsWith('-manual.db')))));
  await a.shot('150-copies');
  await down();
  store = dir('server-new'); log = '';
  await up();
  const setup2 = log.match(/([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3,})/)[1];
  await until(async () => /увійдіть/i.test(await hint(a)));
  check('новий порожній сервер: програма просить увійти, а не показує зелений', /off/.test(await tone(a)), await hint(a));
  await find(a);
  await a.button('Відновити з копії');
  await fill(a, 'Код налаштування', setup2);
  await a.button('Відновити сервер');
  await a.find(labeled('Пароль'));
  await fill(a, 'Логін на сервері', 'Ада');
  await fill(a, 'Пароль', PASS);
  await a.click('//form//button[@type="submit" and normalize-space(.)="Увійти"]');
  check('новий телефон відновлено з копії комп’ютера, обмін триває', !!(await green(a)), await hint(a));

  // Discord.
  check('типово Discord нічого не отримав', heard.length === 0, JSON.stringify(heard));
  await a.go('discord');
  const pick = async (label, option) => { await a.js('document.querySelector(`[aria-label="${arguments[0]}"]`).scrollIntoView({block: "center"})', label); await a.click(`//*[@aria-label="${label}"]`); await a.click(`//*[@role="option"][starts-with(normalize-space(.),"${option}")]`); };
  await a.js('document.querySelector(`[aria-label="Дозволити Discord Rich Presence"]`).click()'); await sleep(500);
  await pick('Що показувати', '3');
  check('Discord отримав рукостискання й активність', !!(await until(async () => heard.some((x) => x.cmd === 'SET_ACTIVITY' && x.args.activity))), JSON.stringify(heard));
  await a.go(char); await sleep(6000);
  check('без дозволу назв немає', !/Аделаїда|Світ Ади/.test(JSON.stringify(heard)) && /персонаж/i.test(JSON.stringify(heard.at(-1))), JSON.stringify(heard.at(-1)));
  await a.go('discord');
  await a.click('//*[@aria-label="Назва всесвіту" and @role="switch"]');
  await sleep(5500);
  check('дозвіл відкриває лише своє', /Світ Ади/.test(JSON.stringify(heard)) && !/Аделаїда/.test(JSON.stringify(heard)), JSON.stringify(heard.at(-1)));
  await a.shot('150-discord');
  check('Discord знає програму за вбудованим номером', heard.some((x) => x.client_id === '1587605250666143886'), JSON.stringify(heard[0]));
  await a.js('document.querySelector(`[aria-label="Дозволити Discord Rich Presence"]`).click()');
  await sleep(5500);
  check('вимкнули — активність прибрано', heard.at(-1).args.activity === null, JSON.stringify(heard.at(-1)));
  const n = heard.length;
  await a.go(char); await sleep(3000);
  check('…і більше нічого не надсилається', heard.length === n);
  check('помилок у вікні не було', !(await a.errors()).length, (await a.errors()).join('; '));
  await a.go('sounds'); await a.go('options');
  await a.shot('150-settings');
  await a.end();
  await down('SIGTERM');
  discord.close();
});
