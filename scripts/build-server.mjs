// Збирає сервер в один файл без залежностей: node scripts/build-server.mjs [тека]
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2] || 'server/dist');
const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
fs.mkdirSync(out, { recursive: true });
await build({ entryPoints: ['server/src/main.ts'], outfile: path.join(out, 'server.mjs'), bundle: true, platform: 'node', format: 'esm', target: 'node22', charset: 'utf8', define: { __SERVER_VERSION__: JSON.stringify(version) } });
fs.writeFileSync(path.join(out, 'package.json'), `${JSON.stringify({ name: 'edir-server', version, private: true, type: 'module', description: 'Сервер Едір - Тендаріс для HomeDroid', engines: { node: '>=22.13' }, scripts: { start: 'node server.mjs' } }, null, 2)}\n`);
// Файл блокування потрібен, щоб HomeDroid виконав npm ci: сторонніх пакетів немає.
fs.writeFileSync(path.join(out, 'package-lock.json'), `${JSON.stringify({ name: 'edir-server', version, lockfileVersion: 3, requires: true, packages: { '': { name: 'edir-server', version, engines: { node: '>=22.13' } } } }, null, 2)}\n`);
fs.copyFileSync('server/README.md', path.join(out, 'README.md'));
console.log(`Сервер ${version}: ${out}`);
