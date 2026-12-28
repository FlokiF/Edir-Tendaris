// Нове у 1.1.2 на справжній програмі: заставка за вимкнених системних анімацій і власні типи місць.
//   EDIR_APP=…/edir-tendaris node tests/features112.e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { run, check, dir, sleep, register, createUniverse, enter, windows } from './driver.mjs';

const app = process.env.EDIR_APP || path.resolve('src-tauri/target/release/edir-tendaris');
const data = dir('data');
// Linux: вимикаємо анімації GTK, тоді вікно повідомляє prefers-reduced-motion, як Windows без «Ефектів анімації».
const config = dir('config');
fs.mkdirSync(path.join(config, 'gtk-3.0'));
fs.writeFileSync(path.join(config, 'gtk-3.0', 'settings.ini'), '[Settings]\ngtk-enable-animations=0\n');
const env = windows ? {} : { XDG_CONFIG_HOME: config };

const TYPE = '//div[contains(@class,"field")][label[normalize-space(.)="Тип"]]';
const options = (a) => a.js('return [...document.querySelectorAll(".select-pop .opt")].map((o) => o.firstChild.textContent.trim())');
const openList = async (a) => { await a.click(`${TYPE}//button[contains(@class,"combo-arrow")]`); return options(a); };
const newPlace = async (a, name) => {
  await a.go('places');
  await a.button('Додати місце');
  await a.field('Назва', name);
};

await run(async (start) => {
  let a = await start(data, app, { ...env, keepIntro: '1' });
  if (!windows) {
    // Сама заставка могла вже догравати, тому стилі перевіряємо на такій самій розмітці.
    const seen = await a.js(`const probe = document.createElement('div');
      probe.innerHTML = '<div class="intro"><div class="intro-book"><div class="intro-cover"></div></div></div>';
      document.body.append(probe);
      const s = getComputedStyle(probe.querySelector('.intro-cover'));
      const out = { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, cover: s.display, animation: s.animationName };
      probe.remove();
      return out`);
    check('система повідомляє «без анімацій»', seen.reduced === true, JSON.stringify(seen));
    check('книга все одно відкривається', seen.cover === 'block' && seen.animation === 'intro-open', JSON.stringify(seen));
  }
  await sleep(3500);
  await register(a, 'Ада', 'pass-12345');
  await createUniverse(a, 'Світ');
  await a.watchErrors();

  await newPlace(a, 'Брилія');
  await a.type(`${TYPE}//input`, 'Вежа магів');
  await a.click('//div[contains(@class,"select-pop")]//div[contains(@class,"add")]');
  await sleep(500);
  check('доданий тип є у списку', (await openList(a)).includes('Вежа магів'));
  await a.shot('types');
  check('помилок інтерфейсу немає', (await a.errors()).length === 0, JSON.stringify(await a.errors()));

  await a.go('account');
  await a.button('Вийти / змінити акаунт');
  await register(a, 'Богдан', 'pass-67890');
  await createUniverse(a, 'Інший світ');
  await newPlace(a, 'Мис');
  check('другий акаунт у своєму всесвіті бачить той самий тип', (await openList(a)).includes('Вежа магів'));
  await a.end();

  a = await start(data, app, env);
  await enter(a);
  await newPlace(a, 'Затока');
  check('після перезапуску тип лишився', (await openList(a)).includes('Вежа магів'));
  await a.click('//div[contains(@class,"select-pop")]//button[@aria-label="Прибрати зі списку: Вежа магів"]');
  await sleep(500);
  // У другому всесвіті тип не вживається в жодному місці, тож зникає зі списку повністю.
  check('свій тип можна прибрати', !(await options(a)).includes('Вежа магів'), JSON.stringify(await options(a)));
  await a.end();
});
