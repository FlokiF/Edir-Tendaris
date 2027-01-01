import React, { useState } from 'react';
import type { Host } from '../../../lib/modules/host';
import { useRpg } from '../data';
import { GUIDE, type Chapter } from '../rules/guide';
import { to } from './bits';

const low = (v: string | number) => String(v).toLocaleLowerCase('uk');
/** Пошук лишає в розділі тільки рядки, де є слово: інакше довелося б шукати ще раз очима. */
function narrow(c: Chapter, q: string): Chapter | null {
  if (!q || low(c.title).includes(q)) return c;
  const text = c.text.filter((t) => low(t).includes(q)), tables = (c.tables || []).map((t) => ({ ...t, rows: t.rows.filter((r) => r.some((x) => low(x).includes(q))) })).filter((t) => t.rows.length), formulas = (c.formulas || []).filter((f) => f.some((x) => low(x).includes(q)));
  return text.length || tables.length || formulas.length ? { ...c, text, tables, formulas } : null;
}
export default function Guide({ host, arg }: { host: Host; arg: string; sub: string }) {
  useRpg(host);
  const [q, setQ] = useState(''), text = low(q.trim()), cur = GUIDE.find((c) => c.id === arg) || GUIDE[0], shown = text ? GUIDE.map((c) => narrow(c, text)).filter(Boolean) as Chapter[] : [cur];
  return (
    <div className="page rpg" data-rpg="rules">
      <div className="row"><h1>Довідник правил</h1><span className="badge">CORE v1.0 Alpha</span><span className="spacer" /><input type="search" aria-label="Пошук у правилах" placeholder="Пошук у правилах" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="rpg-guide"><nav className="settings-nav" aria-label="Розділи правил">{GUIDE.map((c) => <button key={c.id} aria-current={!text && c.id === cur.id ? 'page' : undefined} onClick={() => { setQ(''); to('rules', c.id); }}>{c.title}</button>)}</nav>
        <div>{shown.map((c) => <article className="card rpg-chapter" key={c.id}><h2>{c.title}</h2>{c.text.map((t) => <p key={t}>{t}</p>)}
          {c.formulas && c.formulas.length > 0 && <table className="rpg-table"><thead><tr><th>№</th><th>Формула</th><th>Приклад</th></tr></thead><tbody>{c.formulas.map(([n, f, e]) => <tr key={n}><td>{n}</td><td>{f}</td><td className="muted">{e}</td></tr>)}</tbody></table>}
          {c.tables?.map((t, i) => <div className="rpg-scroll" key={i}><table className="rpg-table"><thead><tr>{t.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{t.rows.map((r, j) => <tr key={j}>{r.map((x, k) => <td key={k}>{x}</td>)}</tr>)}</tbody></table></div>)}</article>)}
          {!shown.length && <p className="hint">У правилах такого немає.</p>}</div></div>
    </div>
  );
}
