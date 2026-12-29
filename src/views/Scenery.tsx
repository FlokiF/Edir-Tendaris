// Тло ієрархій пантеону: шість сцен, намальованих самою програмою. Нерухомі, приглушені, без дрібних
// контрастних деталей у середині: імена й портрети мають читатися завжди.
import React from 'react';
import type { Form } from '../lib/pantheon';

const rng = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const W = 1600, H = 1000;
const list = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

const stars = (seed: number, n: number) => { const r = rng(seed); return list(n, () => [r() * W, r() * H, 0.4 + r() * r() * 1.7, 0.25 + r() * 0.65] as const); };
const Stars = ({ seed, n, tint = '#dfe6f5' }: { seed: number; n: number; tint?: string }) => (
  <g fill={tint}>
    {stars(seed, n).map(([x, y, s, o], i) => <circle key={i} cx={x} cy={y} r={s} opacity={o} />)}
    {stars(seed + 5, 9).map(([x, y], i) => <path key={`b${i}`} opacity=".7" d={`M${x} ${y - 9}q.7 8.3 9 9q-8.3 .7 -9 9q-.7 -8.3 -9 -9q8.3 -.7 9 -9z`} />)}
  </g>
);

function Space() {
  return (
    <React.Fragment>
      <defs>
        <radialGradient id="sc-n1"><stop offset="0" stopColor="#6d4b8f" stopOpacity=".55" /><stop offset="1" stopColor="#6d4b8f" stopOpacity="0" /></radialGradient>
        <radialGradient id="sc-n2"><stop offset="0" stopColor="#2d6b7d" stopOpacity=".5" /><stop offset="1" stopColor="#2d6b7d" stopOpacity="0" /></radialGradient>
        <radialGradient id="sc-n3"><stop offset="0" stopColor="#a8664a" stopOpacity=".32" /><stop offset="1" stopColor="#a8664a" stopOpacity="0" /></radialGradient>
        <linearGradient id="sc-sp" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stopColor="#0b0d1a" /><stop offset=".55" stopColor="#12122a" /><stop offset="1" stopColor="#080911" /></linearGradient>
        <filter id="sc-smoke" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".0045 .0075" numOctaves="4" seed="8" /><feDisplacementMap in="SourceGraphic" scale="190" /></filter>
      </defs>
      <rect width={W} height={H} fill="url(#sc-sp)" />
      <g filter="url(#sc-smoke)">
        <ellipse cx="430" cy="330" rx="520" ry="250" fill="url(#sc-n1)" transform="rotate(-24 430 330)" />
        <ellipse cx="1180" cy="640" rx="560" ry="260" fill="url(#sc-n2)" transform="rotate(-20 1180 640)" />
        <ellipse cx="900" cy="250" rx="330" ry="140" fill="url(#sc-n3)" transform="rotate(-30 900 250)" />
      </g>
      <Stars seed={31} n={330} />
    </React.Fragment>
  );
}
function Desert() {
  const r = rng(77), dune = (y: number, amp: number, seed: number) => { const q = rng(seed); let d = `M0 ${H}V${y}`; for (let x = 0; x < W; x += 400) d += `q${100 + q() * 60} ${-amp * (0.5 + q())} 200 ${-amp * 0.1}t200 ${amp * 0.1}`; return `${d}V${H}z`; };
  return (
    <React.Fragment>
      <defs>
        <linearGradient id="sc-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a1f1b" /><stop offset=".45" stopColor="#6d4a2f" /><stop offset=".68" stopColor="#a97a48" /><stop offset="1" stopColor="#5a3e26" /></linearGradient>
        <radialGradient id="sc-sun"><stop offset="0" stopColor="#f0cf94" stopOpacity=".9" /><stop offset=".16" stopColor="#e2b273" stopOpacity=".45" /><stop offset="1" stopColor="#e2b273" stopOpacity="0" /></radialGradient>
        <filter id="sc-sand"><feTurbulence type="fractalNoise" baseFrequency=".9 .25" numOctaves="2" seed="3" /><feColorMatrix values="0 0 0 0 .1  0 0 0 0 .06  0 0 0 0 .03  0 0 0 .5 -.12" /></filter>
      </defs>
      <rect width={W} height={H} fill="url(#sc-sky)" />
      <circle cx="800" cy="420" r="430" fill="url(#sc-sun)" />
      <path d="M150 690l210-190 210 190z M1090 700l170-150 170 150z" fill="#6b482c" opacity=".55" /><path d="M360 500l210 190h-150z M1260 550l170 150h-130z" fill="#3e2918" opacity=".45" />
      <path d={dune(690, 60, 5)} fill="#8a5f38" opacity=".8" /><path d={dune(770, 80, 9)} fill="#6f4a2b" /><path d={dune(870, 90, 21)} fill="#4b311d" />
      <g fill="none" stroke="#2c1c10" strokeOpacity=".28">{list(16, (i) => { const y = 800 + r() * 190, x = r() * W; return <path key={i} d={`M${x} ${y}q90 -14 190 4t170 -6`} />; })}</g>
      <rect width={W} height={H} filter="url(#sc-sand)" opacity=".5" />
    </React.Fragment>
  );
}
function OldTree() {
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number, r: () => number, out: string[][]) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len, b = (r() - 0.5) * len * 0.35;
    (out[depth] ||= []).push(`M${x.toFixed(1)} ${y.toFixed(1)}q${(Math.cos(a) * len * 0.5 - Math.sin(a) * b).toFixed(1)} ${(Math.sin(a) * len * 0.5 + Math.cos(a) * b).toFixed(1)} ${(x2 - x).toFixed(1)} ${(y2 - y).toFixed(1)}`);
    if (depth < 5) for (const s of [-1, 1]) branch(x2, y2, a + s * (0.26 + r() * 0.34), len * (0.72 + r() * 0.14), w * 0.64, depth + 1, r, out);
  };
  const up: string[][] = [], roots: string[][] = [];
  branch(800, 830, -Math.PI / 2, 190, 60, 0, rng(12), up);
  for (const [a, s] of [[0.35, 4], [0.9, 15], [2.24, 27], [2.8, 41]] as const) branch(800, 850, a, 150, 26, 2, rng(s), roots);
  const leaf = rng(5);
  return (
    <React.Fragment>
      <defs><radialGradient id="sc-wood" cx=".5" cy=".42" r=".75"><stop offset="0" stopColor="#3c4128" /><stop offset=".5" stopColor="#232718" /><stop offset="1" stopColor="#10120c" /></radialGradient></defs>
      <rect width={W} height={H} fill="url(#sc-wood)" />
      <g fill="none" stroke="#120f0a" strokeLinecap="round" opacity=".85">
        {up.map((ds, i) => <path key={i} d={ds.join('')} strokeWidth={[74, 42, 25, 14, 8, 4][i]} />)}
        {roots.map((ds, i) => <path key={`r${i}`} d={ds.join('')} strokeWidth={[0, 0, 32, 17, 9, 4][i]} />)}
      </g>
      <g fill="none" stroke="#4a4029" strokeOpacity=".5" strokeLinecap="round">{list(9, (i) => <path key={i} d={`M${772 + i * 7} 900q${(i - 4) * 3} -90 ${(i - 4) * 2} -180t${(i - 4) * 5} -70`} />)}</g>
      <g fill="#8b9a57">{list(230, (i) => { const a = leaf() * Math.PI * 2, d = Math.sqrt(leaf()) * 470, x = 800 + Math.cos(a) * d * 1.35, y = 330 + Math.sin(a) * d * 0.66; return <path key={i} opacity={0.12 + leaf() * 0.3} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(leaf() * 360)}) scale(${(0.7 + leaf()).toFixed(2)})`} d="M0 -9q7 7 0 18q-7 -11 0 -18z" />; })}</g>
      <rect y="850" width={W} height="150" fill="#0c0d08" opacity=".55" />
    </React.Fragment>
  );
}
function Circles() {
  return (
    <React.Fragment>
      <defs><radialGradient id="sc-myst"><stop offset="0" stopColor="#453150" /><stop offset=".55" stopColor="#241a30" /><stop offset="1" stopColor="#100c17" /></radialGradient></defs>
      <rect width={W} height={H} fill="url(#sc-myst)" />
      <Stars seed={91} n={120} tint="#d9c6e6" />
      <g fill="none" stroke="#c3a56b" transform="translate(800 500)" opacity=".34">
        {[150, 158, 300, 420, 432, 560, 680, 690].map((r) => <circle key={r} r={r} />)}
        {list(72, (i) => <path key={i} d={`M0 -${i % 6 ? 420 : 408}V-432`} transform={`rotate(${i * 5})`} />)}
        {list(144, (i) => <path key={i} d={`M0 -${i % 12 ? 682 : 668}V-690`} transform={`rotate(${i * 2.5})`} />)}
        {list(6, (i) => <circle key={i} r="150" cx={Math.cos((i * Math.PI) / 3) * 150} cy={Math.sin((i * Math.PI) / 3) * 150} strokeOpacity=".6" />)}
        {[0, 30].map((a) => <path key={a} transform={`rotate(${a})`} strokeOpacity=".7" d={`M0 -560${[1, 2].map((k) => `L${(Math.sin((k * 2 * Math.PI) / 3) * 560).toFixed(1)} ${(-Math.cos((k * 2 * Math.PI) / 3) * 560).toFixed(1)}`).join('')}Z`} />)}
      </g>
    </React.Fragment>
  );
}
function StarMap() {
  const r = rng(404), points = list(34, () => [r() * W, r() * H] as const);
  // Сузір’я: кожна зоря тягнеться до найближчої ще не з’єднаної.
  const lines: string[] = [], used = new Set<number>();
  points.forEach(([x, y], i) => { let best = -1, min = 240; points.forEach(([a, b], j) => { const d = Math.hypot(a - x, b - y); if (j !== i && !used.has(j) && d < min) { min = d; best = j; } }); used.add(i); if (best >= 0) lines.push(`M${x} ${y}L${points[best][0]} ${points[best][1]}`); });
  return (
    <React.Fragment>
      <defs><radialGradient id="sc-map" cx=".5" cy=".5" r=".8"><stop offset="0" stopColor="#1c2c47" /><stop offset=".6" stopColor="#121c30" /><stop offset="1" stopColor="#0a0f1b" /></radialGradient></defs>
      <rect width={W} height={H} fill="url(#sc-map)" />
      <g fill="none" stroke="#7f9cc4" strokeOpacity=".17">
        {list(9, (i) => <ellipse key={i} cx="800" cy="500" rx={120 + i * 105} ry={78 + i * 68} strokeDasharray={i % 3 ? '3 7' : undefined} />)}
        {list(12, (i) => <path key={i} d="M800 500L800 -700" transform={`rotate(${i * 30} 800 500)`} />)}
        <ellipse cx="800" cy="500" rx="900" ry="330" transform="rotate(-23 800 500)" stroke="#c9ab68" strokeOpacity=".28" />
      </g>
      <Stars seed={17} n={210} />
      <path d={lines.join('')} stroke="#a9bfe0" strokeOpacity=".3" fill="none" />
      <g fill="#e8e2c8">{points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 4 ? 2 : 3.2} opacity=".7" />)}</g>
      <g opacity=".45"><circle cx="1390" cy="190" r="46" fill="#6d5a3d" /><path d="M1390 144a46 46 0 0 1 0 92a58 58 0 0 0 0 -92z" fill="#1a1c28" opacity=".7" /><ellipse cx="1390" cy="190" rx="84" ry="17" fill="none" stroke="#b79a63" strokeWidth="3" transform="rotate(-18 1390 190)" /><circle cx="190" cy="800" r="27" fill="#4d6b86" /><path d="M190 773a27 27 0 0 1 0 54a36 36 0 0 0 0 -54z" fill="#0f1522" opacity=".75" /></g>
    </React.Fragment>
  );
}
function Hall() {
  return (
    <React.Fragment>
      <defs>
        <linearGradient id="sc-hall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#191615" /><stop offset=".55" stopColor="#322b26" /><stop offset="1" stopColor="#1d1917" /></linearGradient>
        <linearGradient id="sc-col" x1="0" x2="1"><stop offset="0" stopColor="#1c1816" /><stop offset=".35" stopColor="#5b5046" /><stop offset="1" stopColor="#16120f" /></linearGradient>
        <linearGradient id="sc-ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6c98a" stopOpacity=".32" /><stop offset="1" stopColor="#e6c98a" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width={W} height={H} fill="url(#sc-hall)" />
      <g fill="none" stroke="#0e0c0b" strokeWidth="5" opacity=".7">{[0, 1, 2].map((i) => <path key={i} d={`M${230 + i * 120} 620V${300 + i * 40}Q800 ${-140 + i * 110} ${1370 - i * 120} ${300 + i * 40}V620`} />)}</g>
      <path d="M690 0h220l190 820h-600z" fill="url(#sc-ray)" />
      {[[40, 120, 1], [250, 90, 0.84], [410, 64, 0.7]].map(([x, w, k]) => [x, W - x - w].map((at) => (
        <g key={`${x}${at}`} opacity=".9"><rect x={at} y={H * (1 - k) * 0.55 + 70} width={w} height={H * k * 0.82} fill="url(#sc-col)" />{list(4, (i) => <path key={i} d={`M${at + (w * (i + 1)) / 5} ${H * (1 - k) * 0.55 + 90}v${H * k * 0.78}`} stroke="#0f0c0a" strokeOpacity=".5" />)}
          <rect x={at - w * 0.14} y={H * (1 - k) * 0.55 + 48} width={w * 1.28} height="24" fill="#4c4239" /><rect x={at - w * 0.14} y={H * (1 - k) * 0.55 + 66 + H * k * 0.82} width={w * 1.28} height="22" fill="#3a322b" /></g>
      )))}
      <g stroke="#0d0b0a" strokeOpacity=".6" fill="none">{list(15, (i) => <path key={i} d={`M${800 + (i - 7) * 46} 760L${800 + (i - 7) * 190} 1000`} />)}{[772, 796, 832, 884, 956].map((y) => <path key={y} d={`M0 ${y}H${W}`} />)}</g>
    </React.Fragment>
  );
}
const SCENES: Record<Form, () => React.ReactElement> = { polygon: Space, pyramid: Desert, tree: OldTree, circles: Circles, orbits: StarMap, council: Hall };

export const Scenery = React.memo(function Scenery({ form }: { form: Form }) {
  const S = SCENES[form];
  return <svg className="scenery" data-scenery={form} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true"><S /></svg>;
});
