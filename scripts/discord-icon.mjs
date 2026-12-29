// Зображення для Discord у стилі програми: іконка Lucide у подвійному золотому колі.
// node scripts/discord-icon.mjs house docs/discord/menu.png   (потрібен rsvg-convert)
import { execFileSync } from 'node:child_process';
const [icon, out] = process.argv.slice(2);
const { __iconData } = await import(`../node_modules/lucide-react/dist/esm/icons/${icon}.mjs`);
const shapes = __iconData.node.map(([tag, { key, ...a }]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#17171a"/>
<circle cx="256" cy="256" r="206" fill="none" stroke="#b79a58" stroke-width="5"/><circle cx="256" cy="256" r="190" fill="none" stroke="#5f5235" stroke-width="2"/>
<g transform="translate(131 131) scale(10.4167)" fill="none" stroke="#d9c088" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${shapes}</g></svg>`;
execFileSync('rsvg-convert', ['-o', out], { input: svg });
