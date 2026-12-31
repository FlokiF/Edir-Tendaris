// Сімейне дерево персонажів.
import React, { useEffect, useMemo, useState } from 'react';
import { list, get, create, nameOf, attachmentUrl, loadAttachment, project } from '../lib/store';
import { kinList, familyOf } from '../lib/kin';
import { siblingLinks, SIBLING_MEANING } from '../lib/siblings';
import { layoutTree, lineage, type ParentEdge, type Couple } from '../lib/tree';
import { parseYear, ticks, eraAt, type Era } from '../lib/dates';
import { Empty, go, hrefFor, usePref } from '../ui';
import { KIN_KINDS, type Kind } from '../lib/model';
import { GodForm } from './WorldForms';
import Icon from './Icon';
import Canvas from './Canvas';
import { CharacterForm } from '../entities';
import Select from './Select';
import Plate, { plateBox, useFontsReady, useSheets } from './Plate';

const lifeDates = (c: any) => [c.born?.trim(), c.died?.trim()].filter(Boolean).join(' — ');

function treeData(kind: Kind, rootId: string, dynastyId: string) {
  const kin = kinList();
  // Родичі іншого виду (бог — батько героя) стоять у тому самому дереві.
  const near = new Set(kin.flatMap((k) => (k.a && get(k.a)!.kind !== get(k.b)!.kind ? [k.a, k.b] : [])));
  let chars = [...list(kind), ...KIN_KINDS.filter((k) => k !== kind).flatMap((k) => list(k)).filter((e) => near.has(e.id))];
  if (dynastyId) {
    const d = get(dynastyId);
    const core = new Set<string>([...(d?.memberIds || []), d?.founderId].filter(Boolean));
    for (const k of kin) if (k.a && (core.has(k.a) || core.has(k.b))) { if (k.type === 'partner' || k.type === 'parent') { if (k.type === 'partner' || core.has(k.b)) core.add(k.a); if (k.type === 'partner') core.add(k.b); } }
    chars = chars.filter((c) => core.has(c.id));
  } else if (rootId && get(rootId)) {
    const set = new Set([rootId]);
    for (let grew = true; grew;) {
      grew = false;
      for (const k of kin) if (k.a && set.has(k.a) !== set.has(k.b)) { set.add(k.a); set.add(k.b); grew = true; }
    }
    chars = chars.filter((c) => set.has(c.id));
  }
  const ids = new Set(chars.map((c) => c.id));
  const edges: ParentEdge[] = kin.filter((k) => k.type === 'parent' && ids.has(k.a) && ids.has(k.b)).map((k) => ({
    parent: k.a, child: k.b,
    style: k.nature === 'Усиновлення' || k.nature === 'Прийомне' ? 'adopt' : k.nature === 'Спірне' || k.nature === 'Невстановлене' ? 'doubt' : k.legit ? 'natural' : 'solid',
  }));
  const couples: Couple[] = [];
  for (const k of kin) {
    if (k.type !== 'partner' || !ids.has(k.a) || !ids.has(k.b)) continue;
    const key = [k.a, k.b].sort().join();
    const c = { a: k.a, b: k.b, ended: k.ended === 'Розлучення' || k.ended === 'Анульовано', informal: k.nature === 'Позашлюбний зв’язок' };
    const i = couples.findIndex((x) => [x.a, x.b].sort().join() === key);
    // Найпізніший запис про пару визначає вигляд лінії.
    if (i >= 0) couples[i] = c; else couples.push(c);
  }
  return { chars, edges, couples, sibs: siblingLinks(ids) };
}

const SIB_WORD: Record<string, string> = { full: 'Рідні', father: 'Єдинокровні', mother: 'Єдиноутробні', half: 'Неповнорідні', step: 'Зведені', adopt: 'Усиновлені', open: 'Вид не уточнено', twin: 'Близнюки' };
/** Знак посередині дужки: заповнений — рідні, половина — один спільний з батьків, порожній — без кровної спорідненості. */
function SibGlyph({ style, x, y }: { style: string; x: number; y: number }) {
  const r = 5;
  if (style === 'open') return <path className="sib-glyph line" d={`M${x} ${y - 5}v10`} />;
  if (style === 'step') return <rect className="sib-glyph" x={x - 4} y={y - 4} width="8" height="8" transform={`rotate(45 ${x} ${y})`} />;
  return (
    <g className="sib-glyph">
      <circle className={style === 'full' ? 'full' : ''} cx={x} cy={y} r={r} />
      {(style === 'father' || style === 'half') && <path className="full" d={`M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}Z`} />}
      {style === 'mother' && <path className="full" d={`M${x} ${y - r}A${r} ${r} 0 0 1 ${x} ${y + r}Z`} />}
      {style === 'adopt' && <circle className="full" cx={x} cy={y} r="1.6" />}
    </g>
  );
}
const LEGEND: [string, string][] = [['full', 'рідні'], ['father', 'єдинокровні: спільний батько'], ['mother', 'єдиноутробні: спільна мати'], ['step', 'зведені: через шлюб батьків'], ['adopt', 'усиновлені'], ['open', 'вид не уточнено']];
function Legend({ light }: { light: boolean }) {
  const Row = ({ children, text }: { children: React.ReactNode; text: string }) => <li><svg className={`tree canvas ${light ? 'parchment' : ''}`} width="74" height="30" viewBox="0 0 74 30" aria-hidden="true">{children}</svg><span>{text}</span></li>;
  return (
    <div className="tree-legend" role="note" aria-label="Умовні позначення">
      <h4>Брати й сестри: дужка над іменами</h4>
      <ul>
        {LEGEND.map(([s, text]) => <Row key={s} text={text}><path className={`sib ${s}`} d="M8 26V20Q8 10 18 10H56Q66 10 66 20V26" /><SibGlyph style={s} x={37} y={10} /></Row>)}
        <Row text="близнюки: подвійна дуга"><path className="twin-outer" d="M10 22C20 8 54 8 64 22" /><path className="twin-inner" d="M10 22C20 8 54 8 64 22" /></Row>
      </ul>
      <h4>Шлюб і діти: лінії під іменами</h4>
      <ul>
        <Row text="шлюб, від нього діти"><path className="bond couple" d="M8 4V8Q8 16 18 16H56Q66 16 66 8V4M37 16V28" /></Row>
        <Row text="усиновлена дитина"><path className="bond adopt" d="M37 2V28" /></Row>
        <Row text="батьківство непевне"><path className="bond doubt" d="M37 2V28" /></Row>
      </ul>
    </div>
  );
}

export default function FamilyTree({ rootId, kind = 'character' }: { rootId?: string; kind?: Kind }) {
  const gods = kind === 'god';
  const route = gods ? 'gtree' : 'tree';
  const newLabel = gods ? 'Нове божество' : 'Новий персонаж';
  useFontsReady();
  const [dynasty, setDynasty] = useState('');
  const [selected, setSelected] = useState('');
  const [hover, setHover] = useState('');
  const [zoom, setZoom] = usePref('tree-zoom', 1);
  const [byYear, setByYear] = usePref('tree-years', true);
  const [light, setLight] = usePref('tree-light', true);
  // Аметистова тема має власне темне полотно: вибір тла в ній нічого не міняв би.
  const glass = usePref('theme', 'dark')[0] === 'amethyst';
  const [portraits, setPortraits] = usePref('tree-portraits', true);
  const [showSibs, setShowSibs] = usePref('tree-sibs', true);
  const [legend, setLegend] = useState(false);
  const [collapsedList, setCollapsed] = usePref<string[]>('tree-collapsed', []);
  const collapsed = new Set(collapsedList);
  const eras: Era[] = project()?.eras || [];
  const { chars, edges, couples, sibs: allSibs } = treeData(kind, rootId || '', dynasty);
  const sibs = showSibs ? allSibs : [];
  const sheets = useSheets() && light;
  const sheetOf = (c: any) => { const r = portraits && c.portraitId ? 17 : 4.5; return { name: nameOf(c), lines: [String(c.titles || '').split('\n')[0]], r, textAt: r + 9 }; };
  const boxes = sheets ? Object.fromEntries(chars.map((c) => [c.id, plateBox(sheetOf(c))])) : undefined;
  const radius = Object.fromEntries(chars.map((c) => [c.id, sheetOf(c).r]));
  const layout = useMemo(() => layoutTree(
    chars.map((c) => ({ id: c.id, name: nameOf(c), sub: String(c.titles || '').split('\n')[0], year: parseYear(c.born || '', eras) })),
    edges, couples, { byYear: byYear && !gods, collapsed, boxes, sibs, radius },
  ), [JSON.stringify([chars.map((c) => [c.id, c.name, c.titles, c.born]), edges, couples, sibs, byYear, collapsedList, eras, boxes, radius])]);

  useEffect(() => { chars.forEach((c) => void loadAttachment(c.portraitId)); }, [chars.map((c) => c.portraitId).join()]);

  const focus = hover || selected;
  const family = focus ? lineage(focus, edges) : null;
  const inLine = (p: (typeof layout.paths)[number]) => !!family && (p.child ? family.has(p.child) && p.parents.some((x) => family.has(x)) : false);
  const litCouple = (p: (typeof layout.paths)[number]) => !!family && !p.child && p.people.some((x) => family.has(x))
    && layout.paths.some((q) => q.child && q.parents.join() === p.parents.join() && family.has(q.child));
  const lit = layout.paths.filter((p) => inLine(p) || litCouple(p));

  const ruler = layout.yearToY && layout.years ? {
    ticks: ticks(layout.years[0], layout.years[1], Math.round(layout.height / 90)).map((v) => ({ y: layout.yearToY!(v), label: String(v) })),
    title: eraAt(layout.years[0], eras) || 'Роки',
  } : null;

  const selectedChar = selected ? get(selected) : null;
  const hovered = hover ? layout.nodes.find((n) => n.id === hover) : null;
  const toggle = (id: string) => setCollapsed(collapsed.has(id) ? collapsedList.filter((x) => x !== id) : [...collapsedList, id]);

  return (
    <div className={`tree-page ${selectedChar ? 'with-drawer' : ''}`}>
      <div className="tree-main">
        <div className="toolbar">
          <button className="btn primary" onClick={() => setSelected(create(kind))}><Icon name="add" size={16} /> {newLabel}</button>
          <Select aria-label="Показати родину персонажа" value={rootId || ''} onChange={(e) => { setDynasty(''); go(e.target.value ? `${route}-${e.target.value}` : route); }}>
            <option value="">{gods ? 'Увесь пантеон' : 'Усі персонажі'}</option>
            {list(kind).map((c) => <option key={c.id} value={c.id}>Родина: {nameOf(c)}</option>)}
          </Select>
          {!gods && list('dynasty').length > 0 && (
            <Select aria-label="Фільтр за династією" value={dynasty} onChange={(e) => setDynasty(e.target.value)}>
              <option value="">Усі династії</option>
              {list('dynasty').map((d) => <option key={d.id} value={d.id}>{nameOf(d)}</option>)}
            </Select>
          )}
          {!gods && <label className="check"><input type="checkbox" checked={byYear} onChange={(e) => setByYear(e.target.checked)} /> за роками народження</label>}
          <label className="check"><input type="checkbox" checked={portraits} onChange={(e) => setPortraits(e.target.checked)} /> портрети</label>
          <label className="check" title="Дужки над іменами. Видно й тоді, коли батьків на дереві немає."><input type="checkbox" checked={showSibs} onChange={(e) => setShowSibs(e.target.checked)} /> брати й сестри</label>
          {!glass && <div className="seg" role="group" aria-label="Тло дерева">
            <button aria-pressed={light} onClick={() => setLight(true)}>Пергамент</button>
            <button aria-pressed={!light} onClick={() => setLight(false)}>Темне</button>
          </div>}
          <button className="btn ghost" aria-expanded={legend} onClick={() => setLegend(!legend)}><Icon name="info" size={15} /> Позначення</button>
          {collapsedList.length > 0 && <button className="btn ghost" onClick={() => setCollapsed([])}>Розгорнути все</button>}
        </div>
        {legend && <Legend light={light} />}
        {!chars.length ? (
          <Empty title="Дерево ще порожнє"><p>{gods ? 'Створіть перше божество' : 'Створіть першого персонажа'}, а батьків, партнерів і дітей додавайте з його картки просто тут.</p>
            <button className="btn primary" onClick={() => setSelected(create(kind))}>{gods ? 'Створити божество' : 'Створити персонажа'}</button></Empty>
        ) : (
          <Canvas width={layout.width} height={layout.height} zoom={zoom} setZoom={setZoom} ruler={ruler} className={`tree ${light ? 'parchment' : ''} ${chars.length > 250 ? 'calm' : ''}`}
            focus={layout.nodes.find((n) => n.id === selected) || null}>
            {layout.paths.map((p) => <path key={p.key} className={`bond ${p.style}`} d={p.d} />)}
            {lit.map((p) => <path key={`o${p.key}`} className="lit-outer" d={p.d} />)}
            {lit.map((p) => <path key={`i${p.key}`} className="lit-inner" d={p.d} />)}
            {layout.sibs.map((s) => (
              <g key={s.key} className={`sib-group ${focus && s.people.includes(focus) ? 'on' : ''}`} data-sib={s.style}>
                <title>{`${SIB_WORD[s.style]}: ${s.people.map((p) => nameOf(get(p))).join(', ')}${SIBLING_MEANING[SIB_WORD[s.style]] ? `\n${SIBLING_MEANING[SIB_WORD[s.style]]}` : ''}`}</title>
                <path className="sib-hit" d={s.d} />
                <path className={`sib ${s.style}`} d={s.d} />
                <SibGlyph style={s.style} x={s.x} y={s.y} />
              </g>
            ))}
            {layout.twins.map((s) => (
              <g key={s.key} className="sib-group" data-sib="twin"><title>{`Близнюки: ${s.people.map((p) => nameOf(get(p))).join(', ')}`}</title>
                <path className="sib-hit" d={s.d} /><path className="twin-outer" d={s.d} /><path className="twin-inner" d={s.d} /></g>
            ))}
            {layout.breaks.map((b) => <path key={`b${b.key}`} className="bond" d={`M${b.x - 6} ${b.y + 7}l5 -14M${b.x + 1} ${b.y + 7}l5 -14`} />)}
            {layout.nodes.map((n) => {
              const c = get(n.id)!;
              const img = portraits && c.portraitId ? attachmentUrl(c.portraitId) : '';
              const r = img ? 17 : 4.5;
              const tx = n.side === 'left' ? -(r + 9) : r + 9;
              const anchor = n.side === 'left' ? 'end' : 'start';
              return (
                <g key={n.id} className={`person ${selected === n.id ? 'selected' : ''}`} transform={`translate(${n.x} ${n.y})`} data-click tabIndex={0} role="button" aria-label={n.name}
                  onClick={() => setSelected(n.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(n.id); }}
                  onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover('')}>
                  {sheets && <Plate {...sheetOf(c)} left={n.side === 'left'} />}
                  <circle className="hit" r="20" />
                  {img ? (
                    <React.Fragment>
                      <clipPath id={`clip-${n.id}`}><circle r={r} /></clipPath>
                      <image href={img} x={-r} y={-r} width={r * 2} height={r * 2} clipPath={`url(#clip-${n.id})`} preserveAspectRatio="xMidYMid slice" />
                      <circle className="frame" r={r} />
                    </React.Fragment>
                  ) : c.mark ? <React.Fragment><circle className="ring" r="9" /><circle className="ring" r="4.5" /></React.Fragment> : <circle className="pin" r={r} />}
                  <text className="name" x={tx} y="5" textAnchor={anchor}>{n.name}</text>
                  {n.sub && <text className="title" x={tx} y="23" textAnchor={anchor}>{n.sub}</text>}
                  {n.hiddenBelow > 0 && <text className="more" x="0" y={r + 20} textAnchor="middle">▾ ще нащадки</text>}
                </g>
              );
            })}
            {hovered && (() => {
              const c = get(hovered.id)!;
              const lines = [hovered.name, lifeDates(c), hovered.sub].filter(Boolean);
              const w = Math.max(...lines.map((l) => l.length)) * 8.2 + 24;
              const x = Math.max(4, Math.min(layout.width - w - 4, hovered.x - w / 2));
              const y = Math.max(4, hovered.y - 30 - lines.length * 18);
              return (
                <g className="tip" transform={`translate(${x} ${y})`} pointerEvents="none">
                  <rect width={w} height={lines.length * 18 + 10} rx="4" />
                  {lines.map((l, i) => <text key={i} x="12" y={20 + i * 18}>{l}</text>)}
                </g>
              );
            })()}
          </Canvas>
        )}
      </div>
      {selectedChar && (
        <aside className="drawer" aria-label="Картка персонажа">
          <div className="drawer-head">
            <span className="kicker">{nameOf(selectedChar)}</span>
            <button className="btn small" onClick={() => setSelected('')}>Готово</button>
          </div>
          <div className="drawer-body" key={selectedChar.id}>
            <div className="row">
              {familyOf(selectedChar.id).children.length > 0 && <button className="btn small" onClick={() => toggle(selectedChar.id)}>{collapsed.has(selectedChar.id) ? 'Розгорнути нащадків' : 'Згорнути нащадків'}</button>}
              <button className="btn small ghost" onClick={() => go(hrefFor(selectedChar))}>{selectedChar.kind === 'god' ? 'Відкрити сторінку божества' : 'Відкрити сторінку персонажа'}</button>
              <button className="btn small ghost" onClick={() => go(`${route}-${selectedChar.id}`)}>Лише ця родина</button>
            </div>
            {selectedChar.kind === 'god' ? <GodForm e={selectedChar} kinFirst /> : <CharacterForm c={selectedChar} kinFirst />}
          </div>
        </aside>
      )}
    </div>
  );
}
