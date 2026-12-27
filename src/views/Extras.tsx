// Під карткою: «Згадується в» та історія змін із поверненням попередньої версії.
import React, { useState } from 'react';
import { backend, type HistoryRow } from '../lib/backend';
import { flush, restoreVersion, nameOf, KIND_LABEL, type Entity } from '../lib/store';
import { mentions } from '../lib/refs';
import { go, hrefFor, toast, confirmBox } from '../ui';

export const ACTION_LABEL: Record<string, string> = { create: 'створено', update: 'змінено', delete: 'перенесено в кошик', restore: 'повернуто', purge: 'видалено назавжди' };
export const when = (ms: number) => new Date(ms).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' });

export async function revert(row: HistoryRow) {
  if (!row.before) return;
  if (!(await confirmBox({ title: 'Повернути попередню версію?', text: `Запис стане таким, яким був перед зміною ${when(row.at)}. Поточний стан теж залишиться в журналі.`, ok: 'Повернути' }))) return;
  toast(restoreVersion(row.before) ? 'Версію повернуто' : 'Цю версію не вдалося прочитати');
  await flush();
}

export default function Extras({ entity }: { entity: Entity }) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const refs = mentions(entity);
  const load = async () => { await flush(); setRows(await backend.history(entity.id, 60)); };
  return (
    <div className="extras">
      {refs.length > 0 && (
        <div>
          <span className="muted">Згадується в</span>
          <div className="chips">
            {refs.map((e) => <button key={e.id} className="chip solo" onClick={() => go(hrefFor(e))} title={KIND_LABEL[e.kind]}>{nameOf(e)}</button>)}
          </div>
        </div>
      )}
      <details onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) void load(); }} key={entity.id}>
        <summary className="muted">Історія змін</summary>
        {rows && !rows.length && <p className="hint">Змін ще немає.</p>}
        {rows?.map((r) => (
          <div className="hist" key={r.seq}>
            <span>{when(r.at)} — {ACTION_LABEL[r.action] || r.action}</span>
            {r.before && <button className="btn small ghost" onClick={async () => { await revert(r); await load(); }}>Повернути як було до цього</button>}
          </div>
        ))}
        <p className="hint">Правки, зроблені протягом 10 хвилин, складаються в один крок.</p>
      </details>
    </div>
  );
}
