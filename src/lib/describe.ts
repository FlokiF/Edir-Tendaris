// Назва будь-якого запису людською мовою, зокрема тих, що самі назви не мають: зв'язків, місць, кроків історії.
import { raw, nameOf } from './store';
import type { Entity } from './model';
import { typeOf } from './politics';

export function title(e: Entity | undefined) {
  if (!e || e.purged) return 'видалений запис';
  const n = (id: string) => (id ? nameOf(raw(id)) : 'невідомий');
  if (e.kind === 'link') return `${e.type}: ${n(e.from)} → ${n(e.to)}`;
  if (e.kind === 'kin') return `${n(e.a)} — ${n(e.b)}`;
  if (e.kind === 'holding') return `${n(e.stateId)}: ${n(e.placeId)}`;
  if (e.kind === 'rel') return `${n(e.a)} — ${n(e.b)}${e.label ? `: ${e.label}` : ''}`;
  if (e.kind === 'possession') return `${n(e.artifactId)}: ${e.ownerId ? n(e.ownerId) : e.ownerText || 'невідомий власник'}`;
  if (e.kind === 'pact') return `${n(e.a)} — ${n(e.b)}: ${typeOf(e.type).name}`;
  if (e.kind === 'pactlog') { const p = raw(e.pactId); return p && !p.purged ? `${n(p.a)} — ${n(p.b)}: ${typeOf(e.type).name}` : nameOf(e); }
  if (e.kind === 'seat') return `${n(e.godId)} (${n(e.pantheonId)})`;
  if (e.kind === 'bond') return `${n(raw(e.a)?.godId)} — ${n(raw(e.b)?.godId)}: ${e.label || e.type}`;
  if (e.kind === 'mood') return `${e.subjectId ? n(e.subjectId) : 'Знать'}, ${n(e.stateId)}: ${e.value > 0 ? '+' : ''}${e.value}`;
  if (e.kind === 'polnode') return n(e.stateId);
  if (e.kind === 'reign') return `${n(e.characterId)} (${n(e.dynastyId)})`;
  return nameOf(e);
}
