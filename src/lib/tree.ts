// Розкладка родинного дерева в дусі генеалогічних карт: точки, підписи та плавні лінії.
export interface Person { id: string; name: string; sub: string; year: number | null }
export interface ParentEdge { parent: string; child: string; style: 'solid' | 'adopt' | 'doubt' | 'natural' }
export interface Couple { a: string; b: string; ended: boolean; informal: boolean }

export interface Node extends Person { x: number; y: number; gen: number; side: 'left' | 'right'; hiddenBelow: number }
export interface Path { key: string; d: string; style: ParentEdge['style'] | 'couple' | 'informal'; people: string[]; parents: string[]; child: string }
export interface Mark { x: number; y: number; key: string }
/** Брати й сестри: зв'язок, який малюється дужкою НАД іменами, тоді як шлюб завжди сходиться під ними. */
export interface SibEdge { a: string; b: string; style: string; twin: boolean; joined: boolean }
export interface SibMark { key: string; style: string; d: string; x: number; y: number; people: string[] }
export interface Layout { nodes: Node[]; paths: Path[]; breaks: Mark[]; sibs: SibMark[]; twins: SibMark[]; width: number; height: number; yearToY: ((y: number) => number) | null; years: [number, number] | null }

/** Нащадки згорнутих вузлів ховаються, якщо не мають іншого видимого походження. */
export function visible(ids: string[], edges: ParentEdge[], couples: Couple[], collapsed: Set<string>) {
  const hidden = new Set<string>();
  const parentsOf = (c: string) => edges.filter((e) => e.child === c && e.parent).map((e) => e.parent);
  for (let grew = true; grew;) {
    grew = false;
    for (const id of ids) {
      if (hidden.has(id)) continue;
      const ps = parentsOf(id);
      if (ps.length && ps.some((p) => collapsed.has(p) || hidden.has(p))) { hidden.add(id); grew = true; continue; }
      // Партнер прихованого нащадка без власних предків і дітей поза гілкою.
      if (!ps.length && !collapsed.has(id)) {
        const mates = couples.filter((c) => c.a === id || c.b === id).map((c) => (c.a === id ? c.b : c.a));
        const ownVisibleKids = edges.some((e) => e.parent === id && !hidden.has(e.child));
        if (mates.length && mates.every((m) => hidden.has(m)) && !ownVisibleKids) { hidden.add(id); grew = true; }
      }
    }
  }
  return hidden;
}

function generations(ids: string[], edges: ParentEdge[], couples: Couple[], sibs: SibEdge[]) {
  const group: Record<string, string> = Object.fromEntries(ids.map((i) => [i, i]));
  const find = (x: string): string => (group[x] === x ? x : (group[x] = find(group[x])));
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean =>
    edges.some((e) => e.parent === from && !seen.has(e.child) && (e.child === to || (seen.add(e.child), reaches(e.child, to, seen))));
  // Партнери стоять в одному поколінні, крім випадків, коли один є нащадком іншого.
  for (const c of [...couples, ...sibs]) if (!reaches(c.a, c.b) && !reaches(c.b, c.a)) group[find(c.a)] = find(c.b);
  const gEdges = edges.filter((e) => e.parent).map((e) => [find(e.parent), find(e.child)]).filter(([a, b]) => a !== b);
  const level: Record<string, number> = {};
  for (const i of ids) level[find(i)] = 0;
  const n = Object.keys(level).length;
  for (let pass = 0; pass < n; pass++) {
    let moved = false;
    for (const [a, b] of gEdges) if (level[b] < level[a] + 1 && level[a] + 1 <= n) { level[b] = level[a] + 1; moved = true; }
    if (!moved) break;
  }
  // Предки без власних батьків опускаються ближче до своїх дітей.
  for (let pass = 0; pass < 3; pass++) {
    for (const g of Object.keys(level)) {
      if (gEdges.some(([, b]) => b === g)) continue;
      const kids = gEdges.filter(([a]) => a === g).map(([, b]) => level[b]);
      if (kids.length) level[g] = Math.min(...kids) - 1;
    }
  }
  const min = Math.min(0, ...Object.values(level));
  return { gen: Object.fromEntries(ids.map((i) => [i, level[find(i)] - min])) as Record<string, number>, find };
}

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Ледь хвиляста вертикаль, як на намальованій від руки карті; стала для тієї ж лінії. */
function wave(x: number, y1: number, y2: number, seed: number) {
  const h = y2 - y1;
  if (h < 30) return `L${x} ${y2}`;
  const a = 3 + (seed % 4), s = seed & 1 ? 1 : -1;
  return `C${x} ${y1 + h * 0.18} ${x + a * s} ${y1 + h * 0.3} ${x + a * s} ${y1 + h * 0.48}`
    + `C${x + a * s} ${y1 + h * 0.66} ${x} ${y2 - h * 0.18} ${x} ${y2}`;
}
/** Від точки вниз, заокруглений поворот, горизонталь до вузла сім'ї. */
function toJunction(x: number, y: number, jx: number, jy: number, seed: number) {
  const dir = jx > x ? 1 : -1;
  const r = Math.min(14, Math.abs(jx - x) / 2, (jy - y) / 2);
  return `M${x} ${y}${wave(x, y, jy - r, seed)}Q${x} ${jy} ${x + dir * r} ${jy}L${jx} ${jy}`;
}
/** Від вузла сім'ї до дитини: униз, вбік м'якою дугою, знову вниз. */
function toChild(jx: number, jy: number, x: number, y: number, seed: number) {
  if (Math.abs(x - jx) < 4) return `M${jx} ${jy}L${jx} ${jy + 4}${wave(x, jy + 4, y, seed)}`;
  // Малий зсув вбік: одна плавна крива без зламів.
  if (Math.abs(x - jx) < 44) return `M${jx} ${jy}C${jx} ${jy + (y - jy) * 0.5} ${x} ${y - (y - jy) * 0.5} ${x} ${y}`;
  const dir = x > jx ? 1 : -1;
  const bend = jy + Math.min(34, (y - jy) * 0.35);
  const r = Math.min(14, Math.abs(x - jx) / 2, (bend - jy), (y - bend) / 2);
  return `M${jx} ${jy}L${jx} ${bend - r}Q${jx} ${bend} ${jx + dir * r} ${bend}`
    + `C${jx + (x - jx) * 0.45} ${bend + 6} ${jx + (x - jx) * 0.55} ${bend - 4} ${x - dir * r} ${bend}`
    + `Q${x} ${bend} ${x} ${bend + r}${wave(x, bend + r, y, seed)}`;
}

/** Скільки місця займає аркушик персонажа від вузла: у бік вузла, у бік імені, вгору, вниз. */
export interface Box { near: number; far: number; top: number; bottom: number }

export function layoutTree(people: Person[], allEdges: ParentEdge[], allCouples: Couple[], opts: { byYear?: boolean; collapsed?: Set<string>; boxes?: Record<string, Box>; sibs?: SibEdge[]; /** Радіус точки чи портрета: звідки починаються дужки братів і сестер. */ radius?: Record<string, number> } = {}): Layout {
  const collapsed = opts.collapsed || new Set<string>();
  const hidden = visible(people.map((p) => p.id), allEdges, allCouples, collapsed);
  const shown = people.filter((p) => !hidden.has(p.id));
  const has = new Set(shown.map((p) => p.id));
  const edges = allEdges.filter((e) => has.has(e.child) && (has.has(e.parent) || !e.parent));
  const couples = allCouples.filter((c) => has.has(c.a) && has.has(c.b));
  const sibs = (opts.sibs || []).filter((s) => has.has(s.a) && has.has(s.b));
  const ids = shown.map((p) => p.id);
  if (!ids.length) return { nodes: [], paths: [], breaks: [], sibs: [], twins: [], width: 0, height: 0, yearToY: null, years: null };
  const { gen } = generations(ids, edges, couples, sibs);
  const person = Object.fromEntries(shown.map((p) => [p.id, p]));
  const parentsOf = (c: string) => edges.filter((e) => e.child === c && e.parent).map((e) => e.parent);
  const childrenOf = (p: string) => edges.filter((e) => e.parent === p).map((e) => e.child);
  const sibsOf = (p: string) => sibs.filter((s) => s.a === p || s.b === p).map((s) => (s.a === p ? s.b : s.a));
  const matesOf = (p: string) => couples.filter((c) => c.a === p || c.b === p).map((c) => (c.a === p ? c.b : c.a));

  // Блоки: партнери одного покоління стоять поруч.
  const blockOf: Record<string, number> = {};
  const blocks: { ids: string[]; gen: number; x: number; w: number }[] = [];
  const slot = (id: string) => Math.max(170, Math.min(300, person[id].name.length * 12 + 56));
  const order: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push(id);
    sibsOf(id).forEach(walk);
    matesOf(id).forEach(walk);
    childrenOf(id).forEach(walk);
  };
  ids.filter((i) => !parentsOf(i).length).sort((a, b) => gen[a] - gen[b]).forEach(walk);
  ids.forEach(walk);
  for (const id of order) {
    if (blockOf[id] !== undefined) continue;
    const members = [id];
    for (let i = 0; i < members.length; i++) for (const m of matesOf(members[i])) if (gen[m] === gen[id] && blockOf[m] === undefined && !members.includes(m)) members.push(m);
    // Людина з кількома партнерами — посередині.
    if (members.length > 2) {
      const hub = [...members].sort((a, b) => matesOf(b).length - matesOf(a).length)[0];
      const rest = members.filter((m) => m !== hub);
      rest.splice(Math.floor(rest.length / 2), 0, hub);
      members.splice(0, members.length, ...rest);
    }
    members.forEach((m) => (blockOf[m] = blocks.length));
    blocks.push({ ids: members, gen: gen[id], x: 0, w: members.reduce((s, m) => s + slot(m), 0) });
  }
  const depth = Math.max(...blocks.map((b) => b.gen)) + 1;
  const layers = Array.from({ length: depth }, (_, g) => blocks.filter((b) => b.gen === g));
  const pos: Record<string, number> = {};
  const place = (b: (typeof blocks)[number]) => { let x = b.x - b.w / 2; for (const m of b.ids) { pos[m] = x + slot(m) / 2; x += slot(m); } };
  layers.forEach((l) => { let x = 0; for (const b of l) { b.x = x + b.w / 2; x += b.w + 30; place(b); } });

  const relax = (layer: (typeof blocks), neighbours: (id: string) => string[]) => {
    const want = layer.map((b) => {
      const deltas = b.ids.flatMap((m) => {
        const ns = neighbours(m);
        return ns.length ? [ns.reduce((s, n) => s + pos[n], 0) / ns.length - (pos[m] - b.x)] : [];
      });
      return { b, x: deltas.length ? deltas.reduce((s, v) => s + v, 0) / deltas.length : b.x };
    });
    want.sort((a, z) => a.x - z.x);
    const xs: number[] = [];
    want.forEach((w, i) => { xs[i] = i ? Math.max(w.x, xs[i - 1] + want[i - 1].b.w / 2 + w.b.w / 2 + 30) : w.x; });
    const shift = xs.length ? (want.reduce((s, w) => s + w.x, 0) - xs.reduce((s, x) => s + x, 0)) / xs.length : 0;
    want.forEach((w, i) => { w.b.x = xs[i] + shift; place(w.b); });
    layer.splice(0, layer.length, ...want.map((w) => w.b));
  };
  // Діти без показаних батьків тримаються біля своїх братів і сестер.
  const above = sibs.length ? (id: string) => { const ps = parentsOf(id); return ps.length ? ps : [id, ...sibsOf(id)]; } : parentsOf;
  for (let pass = 0; pass < 8; pass++) {
    for (let g = sibs.length ? 0 : 1; g < depth; g++) relax(layers[g], above);
    for (let g = depth - 2; g >= 0; g--) relax(layers[g], childrenOf);
  }
  for (let g = 1; g < depth; g++) relax(layers[g], above);

  // Вертикаль: за поколіннями або за роками народження.
  const ROW = 150, TOP = sibs.length ? 92 : 46;
  const known = shown.filter((p) => p.year !== null).map((p) => p.year!);
  let yearToY: ((y: number) => number) | null = null;
  let years: [number, number] | null = null;
  const y: Record<string, number> = {};
  ids.forEach((i) => (y[i] = TOP + gen[i] * ROW));
  if (opts.byYear && known.length >= 2 && Math.max(...known) > Math.min(...known)) {
    const min = Math.min(...known), max = Math.max(...known);
    const gaps = edges.filter((e) => e.parent && person[e.parent].year !== null && person[e.child].year !== null)
      .map((e) => person[e.child].year! - person[e.parent].year!).filter((g) => g > 0).sort((a, b) => a - b);
    const typical = gaps[Math.floor(gaps.length / 2)] || (max - min) / Math.max(1, depth - 1) || 25;
    const perYear = Math.min(ROW / typical, 9000 / (max - min));
    const f = (v: number) => TOP + (v - min) * perYear;
    yearToY = f;
    years = [min, max];
    ids.forEach((i) => { if (person[i].year !== null) y[i] = f(person[i].year!); });
    // Без року народження — на крок нижче батьків або поруч із партнером.
    const byGen = [...ids].sort((a, b) => gen[a] - gen[b]);
    for (let pass = 0; pass < 2; pass++) {
      for (const i of byGen) {
        if (person[i].year !== null) continue;
        const ps = parentsOf(i), ms = matesOf(i).filter((m) => person[m].year !== null), ks = childrenOf(i).filter((k) => person[k].year !== null);
        if (ps.length) y[i] = Math.max(...ps.map((p) => y[p])) + ROW * 0.8;
        else if (ms.length) y[i] = y[ms[0]];
        else if (ks.length) y[i] = Math.min(...ks.map((k) => y[k])) - ROW * 0.8;
      }
    }
    // Дитина завжди нижче батьків.
    for (let pass = 0; pass < depth; pass++) for (const e of edges) if (e.parent && y[e.child] < y[e.parent] + 70) y[e.child] = y[e.parent] + 70;
  }

  // Різні покоління можуть опинитися на одній висоті (за роками): розсуваємо блоки, щоб підписи не накладалися.
  const clash = (a: (typeof blocks)[number], b: (typeof blocks)[number]) => {
    let push = 0;
    for (const m of a.ids) for (const n of b.ids) {
      if (Math.abs(y[m] - y[n]) >= 46) continue;
      push = Math.max(push, (slot(m) + slot(n)) / 2 + 12 - Math.abs(pos[m] - pos[n]));
    }
    return push;
  };
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i], b = blocks[j];
      const push = clash(a, b);
      if (push <= 0.5) continue;
      const dir = a.x <= b.x ? 1 : -1;
      a.x -= (dir * push) / 2; b.x += (dir * push) / 2;
      place(a); place(b);
      moved = true;
    }
    if (!moved) break;
  }

  const sideOf = (id: string): 'left' | 'right' => {
    const mates = matesOf(id).filter((m) => gen[m] === gen[id]);
    return mates.length && mates.every((m) => pos[m] > pos[id]) ? 'left' : 'right';
  };
  // Непрозорі аркушики не можуть заходити один на одного навіть краєм: розсуваємо за їхніми справжніми розмірами.
  const boxes = opts.boxes;
  if (boxes) {
    const sides = Object.fromEntries(ids.map((i) => [i, sideOf(i)]));
    const room = (i: string, towards: 'left' | 'right') => (sides[i] === towards ? boxes[i].far : boxes[i].near);
    const sorted = [...ids].sort((a, b) => y[a] - y[b]);
    for (let pass = 0; pass < 80; pass++) {
      let moved = false;
      for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
        let [a, b] = [sorted[i], sorted[j]];
        if (y[b] - y[a] > 120) break;
        if (y[a] + boxes[a].bottom + 8 <= y[b] - boxes[b].top || y[b] + boxes[b].bottom + 8 <= y[a] - boxes[a].top) continue;
        if (pos[a] > pos[b]) [a, b] = [b, a];
        const push = room(a, 'right') + room(b, 'left') + 14 - (pos[b] - pos[a]);
        if (push <= 0.5) continue;
        const [p, q] = [blockOf[a], blockOf[b]];
        // Подружжя роздвигається саме, решта рухається цілими сім'ями.
        for (const m of p === q ? [a] : blocks[p].ids) pos[m] -= push / 2;
        for (const m of p === q ? [b] : blocks[q].ids) pos[m] += push / 2;
        moved = true;
      }
      if (!moved) break;
    }
  }

  // Сім'ї: набір батьків → їхні діти.
  const families = new Map<string, { parents: string[]; kids: ParentEdge[] }>();
  for (const child of ids) {
    const es = edges.filter((e) => e.child === child && e.parent);
    if (!es.length) continue;
    // Пару партнерів серед батьків малюємо однією сім'єю, решту батьків — окремо.
    const left = new Set(es.map((e) => e.parent));
    const groups: string[][] = [];
    for (const c of couples) if (left.has(c.a) && left.has(c.b)) { groups.push([c.a, c.b].sort()); left.delete(c.a); left.delete(c.b); }
    if (left.size === 2 && !groups.length) { groups.push([...left].sort()); left.clear(); }
    left.forEach((p) => groups.push([p]));
    for (const g of groups) {
      const key = g.join('+');
      const f = families.get(key) || families.set(key, { parents: g, kids: [] }).get(key)!;
      f.kids.push(es.find((e) => g.includes(e.parent) && e.style !== 'solid') || es.find((e) => g.includes(e.parent))!);
    }
  }
  for (const c of couples) {
    const key = [c.a, c.b].sort().join('+');
    if (!families.has(key)) families.set(key, { parents: [c.a, c.b].sort(), kids: [] });
  }

  const paths: Path[] = [];
  const breaks: Mark[] = [];
  const used: Record<string, number> = {};
  for (const [key, fam] of families) {
    const ps = fam.parents;
    const low = Math.max(...ps.map((p) => y[p]));
    const row = Math.round(low);
    // Кілька сімей на одному рівні розводимо по висоті, щоб горизонталі не зливалися.
    const shared = ps.reduce((m, p) => Math.max(m, used[p] || 0), 0);
    ps.forEach((p) => (used[p] = shared + 1));
    const kidTop = fam.kids.length ? Math.min(...fam.kids.map((k) => y[k.child])) : Infinity;
    const jy = Math.max(low + 24, Math.min(row + 58 + shared * 16, kidTop - 36));
    const kidsMid = fam.kids.length ? fam.kids.reduce((s, k) => s + pos[k.child], 0) / fam.kids.length : null;
    let jx: number;
    if (ps.length === 2) {
      const [l, r] = [pos[ps[0]], pos[ps[1]]].sort((a, b) => a - b);
      const mid = (l + r) / 2;
      jx = kidsMid === null ? mid : Math.max(l + 20, Math.min(r - 20, (mid + kidsMid) / 2));
      const c = couples.find((x) => [x.a, x.b].sort().join('+') === key);
      for (const p of ps) paths.push({ key: `${key}:${p}`, d: toJunction(pos[p], y[p], jx, jy, hash(key + p)), style: c?.informal ? 'informal' : 'couple', people: [p], parents: ps, child: '' });
      if (c?.ended) breaks.push({ key, x: (jx + Math.min(pos[ps[0]], pos[ps[1]])) / 2, y: jy });
    } else {
      jx = pos[ps[0]];
    }
    for (const k of fam.kids) {
      const single = ps.length === 1;
      const d = single
        ? (Math.abs(pos[k.child] - jx) < 4 ? `M${jx} ${y[ps[0]]}${wave(jx, y[ps[0]], y[k.child], hash(k.child))}` : toChild(jx, y[ps[0]], pos[k.child], y[k.child], hash(k.child)))
        : toChild(jx, jy, pos[k.child], y[k.child], hash(k.child + key));
      paths.push({ key: `${key}>${k.child}`, d, style: k.style, people: [...ps, k.child], parents: ps, child: k.child });
    }
  }

  /* Дужки братів і сестер. Кожен вид спорідненості має свою групу: a–b рідні, b–c зведені → дві дужки.
     Пари, які вже сходяться до спільного батька на дереві, другої лінії не потребують. */
  const headOf = (i: string) => y[i] - (boxes?.[i].top ?? (opts.radius?.[i] ?? 17) + 2) - 3;
  const drops: Record<string, number> = {};
  const clusters = (links: SibEdge[]) => {
    const g: Record<string, string> = {};
    const find = (x: string): string => ((g[x] ??= x) === x ? x : (g[x] = find(g[x])));
    links.forEach((s) => { g[find(s.a)] = find(s.b); });
    const out = new Map<string, string[]>();
    for (const x of Object.keys(g)) (out.get(find(x)) || out.set(find(x), []).get(find(x))!).push(x);
    return [...out.values()].map((m) => m.sort((p, q) => pos[p] - pos[q]));
  };
  const sibMarks: SibMark[] = [];
  for (const style of [...new Set(sibs.filter((s) => !s.joined).map((s) => s.style))]) {
    for (const members of clusters(sibs.filter((s) => !s.joined && s.style === style))) {
      const lane = Math.max(...members.map((m) => drops[m] ?? 0));
      members.forEach((m) => { drops[m] = lane + 1; });
      // Лінія від батьків входить у вузол згори посередині, тому дужка сходить трохи збоку.
      const at = (m: string) => pos[m] + (lane || parentsOf(m).length ? (lane % 2 ? -1 : 1) * (7 + 5 * Math.floor(lane / 2)) : 0);
      const bar = Math.min(...members.map((m) => Math.min(headOf(m), y[m] - 22))) - 17 - lane * 12;
      const first = members[0], last = members[members.length - 1], x1 = at(first), x2 = at(last);
      const r = Math.min(13, (x2 - x1) / 2);
      let d = `M${x1} ${headOf(first)}L${x1} ${bar + r}Q${x1} ${bar} ${x1 + r} ${bar}L${x2 - r} ${bar}Q${x2} ${bar} ${x2} ${bar + r}L${x2} ${headOf(last)}`;
      for (const m of members.slice(1, -1)) d += `M${at(m)} ${bar}L${at(m)} ${headOf(m)}`;
      sibMarks.push({ key: `${style}:${members.join('+')}`, style, d, x: (x1 + x2) / 2, y: bar, people: members });
    }
  }
  // Близнюки: подвійна полога дуга просто над головами, незалежно від того, звідки йде основна лінія.
  const twinMarks: SibMark[] = clusters(sibs.filter((s) => s.twin)).map((members) => {
    let d = '';
    members.slice(1).forEach((m, i) => {
      const p = members[i], side = (n: string, dir: number) => pos[n] + dir * 5;
      const [ax, ay, bx, by] = [side(p, 1), headOf(p) + 1, side(m, -1), headOf(m) + 1];
      const lift = Math.min(ay, by) - 9;
      d += `M${ax} ${ay}C${ax + 10} ${lift} ${bx - 10} ${lift} ${bx} ${by}`;
    });
    const [p, q] = [members[0], members[1]];
    return { key: `twin:${members.join('+')}`, style: 'twin', d, x: (pos[p] + pos[q]) / 2, y: Math.min(headOf(p), headOf(q)) - 6, people: members };
  });

  const reach = (i: string) => Math.max(slot(i), boxes?.[i].far || 0);
  const left = Math.min(...ids.map((i) => pos[i] - reach(i))), right = Math.max(...ids.map((i) => pos[i] + reach(i)));
  const dx = -left + 20;
  const nodes: Node[] = shown.map((p) => {
    const side = sideOf(p.id);
    const hiddenBelow = collapsed.has(p.id) ? allEdges.filter((e) => e.parent === p.id && hidden.has(e.child)).length : 0;
    return { ...p, x: pos[p.id] + dx, y: y[p.id], gen: gen[p.id], side, hiddenBelow };
  });
  // Зсув усіх ліній тим самим значенням, що й вузлів.
  const move = (d: string) => d.replace(/([MLCQ ]?)(-?[\d.]+) (-?[\d.]+)/g, (_m, c, a, b) => `${c}${Math.round((Number(a) + dx) * 10) / 10} ${b}`);
  return {
    nodes,
    paths: paths.map((p) => ({ ...p, d: move(p.d) })),
    breaks: breaks.map((b) => ({ ...b, x: b.x + dx })),
    sibs: sibMarks.map((s) => ({ ...s, d: move(s.d), x: s.x + dx })),
    twins: twinMarks.map((s) => ({ ...s, d: move(s.d), x: s.x + dx })),
    width: right - left + 40,
    height: Math.max(...ids.map((i) => y[i])) + 140,
    yearToY,
    years,
  };
}

/** Усі предки та нащадки — для підсвічування роду подвійною лінією. */
export function lineage(id: string, edges: ParentEdge[]) {
  const set = new Set([id]);
  const up = [id], down = [id];
  while (up.length) { const c = up.pop()!; for (const e of edges) if (e.child === c && e.parent && !set.has(e.parent)) { set.add(e.parent); up.push(e.parent); } }
  while (down.length) { const p = down.pop()!; for (const e of edges) if (e.parent === p && !set.has(e.child)) { set.add(e.child); down.push(e.child); } }
  return set;
}
