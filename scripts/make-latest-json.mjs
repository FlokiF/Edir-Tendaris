// Складає latest.json — опис релізу, який читає програма під час перевірки оновлень.
//   node scripts/make-latest-json.mjs <інсталятор.exe> <адреса теки релізу> [minVersion]
// Поруч з інсталятором має лежати підпис <інсталятор>.sig.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename } from 'node:path';
import ts from 'typescript';

const [installer, baseUrl, minVersion] = process.argv.slice(2);
if (!installer || !baseUrl) throw new Error('Використання: make-latest-json.mjs <exe> <baseUrl> [minVersion]');
if (!existsSync(`${installer}.sig`)) throw new Error(`Немає підпису ${installer}.sig`);

const version = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).version;
const js = ts.transpileModule(readFileSync('src/changelog.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { CHANGELOG } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const entry = CHANGELOG.find((c) => c.version === version);
if (!entry) throw new Error(`У src/changelog.ts немає запису для версії ${version}`);

const manifest = {
  version,
  notes: entry.items.map((i) => `• ${i}`).join('\n'),
  pub_date: new Date().toISOString(),
  ...(minVersion ? { minVersion } : {}),
  platforms: {
    'windows-x86_64': {
      signature: readFileSync(`${installer}.sig`, 'utf8').trim(),
      url: `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(basename(installer))}`,
    },
  },
};
writeFileSync('latest.json', `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json для версії ${version} готовий.`);
