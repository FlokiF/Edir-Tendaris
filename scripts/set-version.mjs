// Виставляє номер версії в усіх файлах: node scripts/set-version.mjs 1.1.1
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2] || '';
// Пробна версія (1.2.3-rc.1) публікується як prerelease: оновлення її не пропонує, а з неї на 1.2.3 — пропонує.
if (!/^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(version)) throw new Error('Вкажіть версію у вигляді 1.2.3 або 1.2.3-rc.1');

const edit = (file, pattern, replacement) => {
  const text = readFileSync(file, 'utf8');
  if (!pattern.test(text)) throw new Error(`Не знайдено версію у ${file}`);
  writeFileSync(file, text.replace(pattern, replacement));
};
edit('package.json', /("version":\s*")[^"]+(")/, `$1${version}$2`);
edit('installer/edir.nsi', /(!define VERSION ")[^"]+(")/, `$1${version}$2`);
edit('src-tauri/tauri.conf.json', /("version":\s*")[^"]+(")/, `$1${version}$2`);
edit('src-tauri/Cargo.toml', /(\[package\][\s\S]*?\nversion = ")[^"]+(")/, `$1${version}$2`);
edit('src-tauri/Cargo.lock', /(name = "edir-tendaris"\r?\nversion = ")[^"]+(")/, `$1${version}$2`);
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
lock.version = lock.packages[''].version = version;
writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`);
console.log(`Версія ${version}. Не забудьте дописати зміни в src/changelog.ts.`);
