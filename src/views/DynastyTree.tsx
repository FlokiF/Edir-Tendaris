// Династичне дерево: спадкоємність і передача влади (не те саме, що родинні зв'язки).
import React, { useEffect, useState } from 'react';
import { list, get, create, patch, patchMany, trash, restore, nameOf, project, attachmentUrl, loadAttachment } from '../lib/store';
import { familyOf } from '../lib/kin';
import { REIGN_ROLES, type Entity } from '../lib/model';
import { parseYear } from '../lib/dates';
import { Empty, Field, Picker, go, usePref, confirmBox, toast } from '../ui';
import Canvas from './Canvas';
import Select from './Select';
import Plate, { plateBox, useFontsReady, useSheets } from './Plate';

const isMain = (r: Entity) => !r.role || r.role === 'Правитель' || r.role === 'Узурпатор';

export function reignsOf(dynastyId: string): Entity[] {
  return list('reign').filter((r) => r.dynastyId === dynastyId && get(r.characterId))
    .sort((a, b) => a.order - b.order || (parseYear(a.start, project()?.eras) ?? 0) - (parseYear(b.start, project()?.eras) ?? 0));
}
const term = (r: Entity) => [r.start.trim(), r.end.trim()].filter(Boolean).join(' — ');

/** Ким правитель доводиться попередникові, якщо це видно з родинних зв'язків. */
function relation(prev: string, next: string): string {
  const f = familyOf(next);
  const c = get(next);
  const g = (m: string, w: string, n: string) => (c?.gender === 'Чоловік' ? m : c?.gender === 'Жінка' ? w : n);
  if (f.parents.some((p) => p.other?.id === prev)) return g('син', 'донька', 'дитина');
  if (f.children.some((p) => p.other?.id === prev)) return g('батько', 'мати', 'з батьків');
  if (f.siblings.some((p) => p.other?.id === prev)) return g('брат', 'сестра', 'брат або сестра');
  if (f.partners.some((p) => p.other?.id === prev)) return g('чоловік', 'дружина', 'партнер');
  if (f.parents.some((p) => p.other && familyOf(p.other.id).parents.some((q) => q.other?.id === prev))) return g('онук', 'онука', 'онук чи онука');
  return '';
}

function ReignEditor({ r, all, close }: { r: Entity; all: Entity[]; close: () => void }) {
  const set = (k: string) => (v: string) => patch(r.id, { [k]: v });
  const i = all.findIndex((x) => x.id === r.id);
  const move = (d: number) => {
    const order = [...all];
    [order[i], order[i + d]] = [order[i + d], order[i]];
    patchMany(order.map((x, k) => [x.id, { order: (k + 1) * 1000 }]));
  };
  const label = (x: Entity) => [nameOf(get(x.characterId)), x.role, x.start].filter(Boolean).join(' · ');
  const select = (field: 'prevId' | 'withId', title: string, empty: string) => (
    <div className="field wide">
      <label htmlFor={`${r.id}-${field}`}>{title}</label>
      <Select id={`${r.id}-${field}`} value={r[field]} onChange={(e) => set(field)(e.target.value)}>
        <option value="">{empty}</option>
        {all.filter((x) => x.id !== r.id).map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
      </Select>
    </div>
  );
  return (
    <aside className="drawer" aria-label="Правління">
      <div className="drawer-head"><span className="kicker">Місце в династії</span><button className="btn small" onClick={close}>Готово</button></div>
      <div className="drawer-body" key={r.id}>
        <div className="form">
          <Picker label="Персонаж" kind="character" single ids={r.characterId ? [r.characterId] : []} onChange={(v: string[]) => v[0] && patch(r.id, { characterId: v[0] })} />
          <div className="field wide">
            <label htmlFor={`${r.id}-role`}>Роль</label>
            <Select id={`${r.id}-role`} value={r.role} onChange={(e) => set('role')(e.target.value)}>{REIGN_ROLES.map((x) => <option key={x}>{x}</option>)}</Select>
          </div>
          <Field label="Правив із" value={r.start} onChange={set('start')} />
          <Field label="Правив до" value={r.end} onChange={set('end')} />
          <Field label="Титул у цій ролі" value={r.title} onChange={set('title')} />
          <Picker label="Держава" kind="state" single ids={r.stateId ? [r.stateId] : []} onChange={(v: string[]) => set('stateId')(v[0] || '')} />
          {isMain(r) || r.role === 'Законний спадкоємець'
            ? select('prevId', 'Успадковує після', isMain(r) ? 'попереднього в порядку правління' : 'не вказано')
            : select('withId', 'Пов’язаний із правлінням', 'не вказано')}
          <Field label="Нотатки" value={r.notes} onChange={set('notes')} long />
        </div>
        <div className="row">
          <button className="btn small ghost" disabled={i <= 0} onClick={() => move(-1)}>Раніше в порядку</button>
          <button className="btn small ghost" disabled={i === all.length - 1} onClick={() => move(1)}>Пізніше в порядку</button>
          <span className="spacer" />
          <button className="btn small ghost" onClick={() => go(`chars-${r.characterId}`)}>Картка персонажа</button>
          <button className="btn small danger ghost" onClick={async () => {
            if (!(await confirmBox({ title: 'Прибрати це правління?', text: 'Сам персонаж залишиться.' }))) return;
            trash(r.id); close(); toast('Прибрано', { label: 'Повернути', run: () => restore(r.id) });
          }}>Прибрати</button>
        </div>
      </div>
    </aside>
  );
}

const ROW = 118, TOP = 60;

export default function DynastyTree({ dynastyId }: { dynastyId?: string }) {
  const sheets = useSheets();
  useFontsReady();
  const dynasties = list('dynasty');
  const d = get(dynastyId) || dynasties[0];
  const [sel, setSel] = useState('');
  const [zoom, setZoom] = usePref('dtree-zoom', 1);
  const [portraits, setPortraits] = usePref('tree-portraits', true);
  const faces = list('character').map((c) => c.portraitId).join();
  useEffect(() => { list('character').forEach((c) => void loadAttachment(c.portraitId)); }, [faces]);
  if (!d) {
    return <div className="page"><Empty title="Ще немає династій"><p>Створіть династію, а потім додайте правителів, спадкоємців і бічні лінії.</p>
      <button className="btn primary" onClick={() => go(`dtree-${create('dynasty')}`)}>Створити династію</button></Empty></div>;
  }
  const all = reignsOf(d.id);
  const mains = all.filter(isMain);
  const branches = dynasties.filter((x) => x.parentId === d.id);
  const from = dynasties.filter((x) => x.successorId === d.id);
  const successor = get(d.successorId);
  const top = TOP + (from.length ? 50 : 0);

  const dynastiesOf = (cid: string) => dynasties.filter((x) => x.id !== d.id && x.memberIds.includes(cid));
  /** Усе, що написано біля вузла; за цим рахуються і підписи, і розмір аркушика. */
  const factsOf = (r: Entity) => {
    const c = get(r.characterId)!;
    const main = isMain(r);
    const marry = dynastiesOf(c.id).length ? [] : familyOf(c.id).partners.flatMap((x) => (x.other ? dynastiesOf(x.other.id).map((dy) => dy) : []));
    const cross = [...new Map(marry.map((x) => [x.id, x])).values()];
    const face = portraits && c.portraitId ? attachmentUrl(c.portraitId) : '';
    const radius = main ? 19 : 14;
    const gap = face ? radius + 9 : 18;
    const caption = [main && r.role !== 'Узурпатор' ? '' : r.role, r.title, term(r)].filter(Boolean).join(' · ');
    return { c, main, cross, face, radius, gap, caption, sheet: { name: nameOf(c), lines: [caption, ...cross.map((x) => `⚭ ${nameOf(x)}`)], r: c.id === d.founderId ? radius + 5 : radius, textAt: gap, nameY: 1 } };
  };
  // Аркушики непрозорі, тому в пергаментній темі бічні стовпці відступають на справжню ширину карток.
  const boxOf = (r: Entity) => plateBox(factsOf(r).sheet);
  const reach = sheets ? Math.max(0, ...mains.map((r) => boxOf(r).far)) : 0;
  const sideRight = Math.max(260, reach + 44);
  const sideReach = sheets ? Math.max(0, ...all.filter((r) => !isMain(r) && r.role !== 'Спірний претендент').map((r) => boxOf(r).far)) : 0;
  // Довге ім'я претендента стоїть ліворуч від вузла: без цього відступу воно обрізалося б краєм полотна в будь-якій темі.
  const claimReach = Math.max(0, ...all.filter((r) => r.role === 'Спірний претендент').map((r) => boxOf(r).far));
  const MAIN = Math.max(420, 250 + claimReach + 20);

  const at: Record<string, { x: number; y: number }> = {};
  mains.forEach((r, i) => (at[r.id] = { x: MAIN, y: top + i * ROW }));
  const sideCount: Record<string, number> = {};
  for (const r of all.filter((x) => !isMain(x))) {
    const anchorId = r.withId || r.prevId;
    const anchor = at[anchorId] || at[mains[mains.length - 1]?.id] || { x: MAIN, y: top - ROW * 0.6 };
    const left = r.role === 'Спірний претендент';
    const k = `${anchor.y}${left}`;
    const n = (sideCount[k] = (sideCount[k] || 0) + 1) - 1;
    const down = r.role === 'Законний спадкоємець' ? ROW * 0.5 : 0;
    at[r.id] = { x: MAIN + (left ? -250 : sideRight), y: anchor.y + down + n * (sheets ? 62 : 46) };
  }
  const branchX = MAIN + Math.max(560, sideReach ? sideRight + sideReach + 50 : 0);
  let cursor = top;
  const branchCols = branches.map((b) => {
    const source = mains.find((r) => r.characterId === b.branchFromId);
    const y = Math.max(cursor, source ? at[source.id].y + 40 : top);
    const rulers = reignsOf(b.id).filter(isMain);
    cursor = y + 80 + rulers.length * 56;
    return { b, y, rulers, source };
  });
  const endY = top + Math.max(1, mains.length) * ROW - 30;
  const height = Math.max(endY + 120, cursor, ...Object.values(at).map((p) => p.y + 90));
  const width = branches.length ? branchX + 280 : MAIN + Math.max(520, reach + 40, sideReach ? sideRight + sideReach + 40 : 0);
  const inReigns = new Set(all.map((r) => r.characterId));
  const others = [...new Set([d.founderId, ...d.memberIds])].filter((i) => i && !inReigns.has(i) && get(i));

  const add = () => {
    const order = (all[all.length - 1]?.order || 0) + 1000;
    setSel(create('reign', { dynastyId: d.id, characterId: create('character'), role: 'Правитель', order }));
  };
  const addExisting = (cid: string) => {
    if (!cid) return;
    setSel(create('reign', { dynastyId: d.id, characterId: cid, role: 'Правитель', order: (all[all.length - 1]?.order || 0) + 1000 }));
    if (!d.memberIds.includes(cid)) patch(d.id, { memberIds: [...d.memberIds, cid] });
  };
  const selected = all.find((r) => r.id === sel);

  const drawNode = (r: Entity) => {
    const p = at[r.id];
    const { c, main, cross, face, radius, gap, caption, sheet } = factsOf(r);
    const left = r.role === 'Спірний претендент';
    const tx = left ? -gap : gap, anchor = left ? 'end' : 'start';
    return (
      <g className={`person ${sel === r.id ? 'selected' : ''}`} transform={`translate(${p.x} ${p.y})`} data-click tabIndex={0} role="button" aria-label={`${nameOf(c)}, ${r.role}`}
        onClick={() => setSel(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSel(r.id); }}>
        {sheets && <Plate {...sheet} left={left} />}
        <circle className="hit" r="22" />
        {face ? (
          <React.Fragment>
            {c.id === d.founderId && <circle className="ring" r={radius + 4} />}
            <clipPath id={`dclip-${r.id}`}><circle r={radius} /></clipPath>
            <image href={face} x={-radius} y={-radius} width={radius * 2} height={radius * 2} clipPath={`url(#dclip-${r.id})`} preserveAspectRatio="xMidYMid slice" />
            <circle className={`frame ${r.role === 'Узурпатор' ? 'usurper' : ''}`} r={radius} />
          </React.Fragment>
        ) : (
          <React.Fragment>
            {c.id === d.founderId && <circle className="ring" r="12" />}
            <circle className={main ? (r.role === 'Узурпатор' ? 'pin usurper' : 'pin') : r.role === 'Законний спадкоємець' ? 'ring' : 'pin minor'} r={main ? 7 : 5} />
          </React.Fragment>
        )}
        <text className="name" x={tx} y="1" textAnchor={anchor}>{nameOf(c)}</text>
        <text className="title" x={tx} y="19" textAnchor={anchor}>{caption}</text>
        {cross.map((x, i) => <text key={x.id} className="cross" x={tx} y={37 + i * 16} textAnchor={anchor} data-click onClick={(e) => { e.stopPropagation(); go(`dtree-${x.id}`); }}>⚭ {nameOf(x)}</text>)}
      </g>
    );
  };

  return (
    <div className={`tree-page ${selected ? 'with-drawer' : ''}`}>
      <div className="tree-main">
        <div className="toolbar">
          <Select aria-label="Династія" value={d.id} onChange={(e) => { setSel(''); go(`dtree-${e.target.value}`); }}>
            {dynasties.map((x) => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}
          </Select>
          <button className="btn primary" onClick={add}>Новий правитель</button>
          <Select aria-label="Додати наявного персонажа" value="" onChange={(e) => addExisting(e.target.value)}>
            <option value="">Додати наявного персонажа…</option>
            {list('character').map((c) => <option key={c.id} value={c.id}>{nameOf(c)}</option>)}
          </Select>
          <label className="check"><input type="checkbox" checked={portraits} onChange={(e) => setPortraits(e.target.checked)} /> портрети</label>
          <button className="btn ghost" onClick={() => go(`dyns-${d.id}`)}>Картка династії</button>
        </div>
        {!all.length && !branches.length ? (
          <Empty title={`${nameOf(d)}: порядок правління не заданий`}><p>Сини не стають спадкоємцями самі. Додайте правителів, а потім укажіть спадкоємців, співправителів, регентів і претендентів.</p>
            <button className="btn primary" onClick={add}>Додати першого правителя</button></Empty>
        ) : (
          <Canvas width={width} height={height} zoom={zoom} setZoom={setZoom} className="tree parchment dynasty" focus={selected ? { id: selected.id, ...at[selected.id] } : null}>
            {from.map((x, i) => (
              <g key={x.id} className="person" data-click onClick={() => go(`dtree-${x.id}`)} transform={`translate(${MAIN} ${24 + i * 18})`}>
                <text className="cross" textAnchor="middle">Влада прийшла від: {nameOf(x)} ↓</text>
              </g>
            ))}
            {mains.map((r, i) => {
              const prev = (r.prevId && at[r.prevId] && all.find((x) => x.id === r.prevId)) || mains[i - 1];
              if (!prev) return null;
              const a = at[prev.id], b = at[r.id];
              const rel = relation(prev.characterId, r.characterId);
              const bend = prev.id !== mains[i - 1]?.id;
              const path = bend ? `M${a.x} ${a.y}C${a.x - 90} ${a.y + 40} ${b.x - 90} ${b.y - 40} ${b.x} ${b.y}` : `M${a.x} ${a.y}L${b.x} ${b.y}`;
              return (
                <g key={`l${r.id}`}>
                  <path className={`bond ${r.role === 'Узурпатор' ? 'usurp' : rel ? '' : 'doubt'}`} d={path} />
                  {rel && <text className="rel" x={bend ? a.x - 80 : a.x - 10} y={(a.y + b.y) / 2 + 4} textAnchor="end">{rel}</text>}
                </g>
              );
            })}
            {all.filter((r) => !isMain(r)).map((r) => {
              const anchor = at[r.withId || r.prevId] || at[mains[mains.length - 1]?.id];
              if (!anchor) return null;
              const p = at[r.id];
              const mid = (anchor.x + p.x) / 2;
              return <path key={`s${r.id}`} className={`bond ${r.role === 'Спірний претендент' ? 'doubt' : r.role === 'Регент' ? 'adopt' : ''}`} d={p.x > anchor.x
                ? `M${anchor.x} ${anchor.y}C${anchor.x} ${anchor.y + 36} ${anchor.x + 30} ${anchor.y + 36} ${anchor.x + 70} ${anchor.y + 36}C${mid + 40} ${anchor.y + 36} ${mid} ${p.y} ${p.x} ${p.y}`
                : `M${anchor.x} ${anchor.y}C${mid} ${anchor.y} ${mid} ${p.y} ${p.x} ${p.y}`} />;
            })}
            {branchCols.map(({ b, y, rulers, source }) => (
              <g key={b.id}>
                <path className="bond" d={`M${MAIN} ${source ? at[source.id].y : top}C${MAIN + 280} ${source ? at[source.id].y : top} ${branchX - 200} ${y} ${branchX} ${y}${rulers.length ? `L${branchX} ${y + rulers.length * 56}` : ''}`} />
                <g className="person" data-click onClick={() => go(`dtree-${b.id}`)} transform={`translate(${branchX} ${y})`}>
                  <circle className="ring" r="9" /><text className="name" x="18" y="1">{nameOf(b)}</text><text className="title" x="18" y="19">побічна лінія</text>
                </g>
                {rulers.map((r, i) => (
                  <g key={r.id} className="person" data-click onClick={() => go(`dtree-${b.id}`)} transform={`translate(${branchX} ${y + (i + 1) * 56})`}>
                    <circle className="pin" r="4.5" /><text className="name small" x="14" y="5">{nameOf(get(r.characterId))}</text>
                  </g>
                ))}
              </g>
            ))}
            {all.map((r) => <React.Fragment key={r.id}>{drawNode(r)}</React.Fragment>)}
            {(d.endReason || d.end || successor) && (
              <g transform={`translate(${MAIN} ${endY})`}>
                {mains.length > 0 && <path className="bond doubt" d={`M0 ${at[mains[mains.length - 1].id].y - endY}L0 0`} />}
                {(d.endReason || d.end) && <React.Fragment><path className="bond" d="M-9 -9L9 9M9 -9L-9 9" /><text className="title" x="18" y="4">Лінію припинено{d.end ? `: ${d.end}` : ''}{d.endReason ? `. ${d.endReason.slice(0, 60)}` : ''}</text></React.Fragment>}
                {successor && <g className="person" data-click onClick={() => go(`dtree-${successor.id}`)}><text className="cross" y="34" textAnchor="middle">Влада переходить: {nameOf(successor)} →</text></g>}
              </g>
            )}
          </Canvas>
        )}
        {others.length > 0 && (
          <div className="others"><span className="muted">Представники без правління:</span>
            {others.map((i) => <button key={i} className="chip solo" onClick={() => go(`chars-${i}`)}>{nameOf(get(i))}</button>)}
          </div>
        )}
      </div>
      {selected && <ReignEditor r={selected} all={all} close={() => setSel('')} />}
    </div>
  );
}
