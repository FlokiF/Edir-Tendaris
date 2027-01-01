// Журнал гри: записи дій і власні. До хронології всесвіту потрапляє лише те, що людина додала сама.
import React, { useState } from 'react';
import type { Host } from '../../../lib/modules/host';
import { confirmBox, Field, go, hrefFor, oops, toast } from '../../../ui';
import { get } from '../../../lib/store';
import { formatRef, parseRef, refOf } from '../../../lib/entityRef';
import Icon, { type IconName } from '../../../views/Icon';
import Select from '../../../views/Select';
import { addEvent, all, canEdit, editEntry, entries, find, note, useRpg, type Row } from '../data';
import { LOG_KINDS, type Link, type LogKind } from '../model';
import { Links, Modal } from './bits';

const ICONS: Record<LogKind, IconName> = { note: 'own', resource: 'blood', spell: 'god', dice: 'polygon', xp: 'event', growth: 'up', item: 'archive', conc: 'eye', soul: 'heart', rest: 'clock', fight: 'conflict', craft: 'hammer', edit: 'edit' };
const refs = (links: Link[], ...kinds: string[]) => links.filter((l) => kinds.includes(l.kind)).flatMap((l) => { const e = get(l.id); return e ? [e.id] : []; });
/** Подія в загальну хронологію: назва, дата, місця й учасники — те, що підтвердила людина. */
export function ToChronicle({ title, about, date, links, onClose, onDone }: { title: string; about: string; date: string; links: Link[]; onClose: () => void; onDone: (l: Link) => void }) {
  const [x, setX] = useState({ title, about, date, links });
  const save = async () => { try { const { ref } = await addEvent({ fields: { title: x.title, desc: x.about, dateStart: x.date, type: 'Подія кампанії', characterIds: refs(x.links, 'character'), placeIds: refs(x.links, 'place'), orgIds: refs(x.links, 'org') }, states: stateRefs(x.links) }); const r = parseRef(ref)!; onDone({ kind: 'event', id: r.id, name: x.title }); toast('Подію додано до хронології всесвіту', { label: 'Відкрити', run: () => go(hrefFor(get(r.id)!)) }); onClose(); } catch (e: any) { oops(e.message); } };
  return <Modal title="Додати до хронології всесвіту" onClose={onClose} foot={<React.Fragment><button className="btn ghost" onClick={onClose}>Скасувати</button><button className="btn primary" disabled={!x.title.trim()} onClick={() => void save()}>Додати до хронології</button></React.Fragment>}><p className="hint">З’явиться звичайна подія в «Історичних подіях» і атласі часу. Далі її можна змінювати там, журнал гри від цього не зміниться.</p><div className="form"><Field label="Назва події" value={x.title} onChange={(t: string) => setX({ ...x, title: t })} /><Field label="Дата у вашому літочисленні" value={x.date} placeholder="412 р." onChange={(t: string) => setX({ ...x, date: t })} /><Field label="Опис" long rows={3} value={x.about} onChange={(t: string) => setX({ ...x, about: t })} /><Links label="Держави, місця, учасники" kind={['state', 'place', 'character', 'org']} links={x.links} onChange={(links) => setX({ ...x, links })} /></div></Modal>;
}
const stateRefs = (links: Link[]) => links.filter((l) => l.kind === 'state').flatMap((l) => { const e = get(l.id); return e ? [formatRef(refOf(e))] : []; });

export function Feed({ hero = '', campaign = '' }: { hero?: string; campaign?: string }) {
  const [kind, setKind] = useState(''), [q, setQ] = useState(''), [text, setText] = useState(''), [limit, setLimit] = useState(100), [out, setOut] = useState<Row | null>(null), [change, setChange] = useState<Row | null>(null), edit = canEdit();
  const list = entries({ hero, campaign }).filter((e) => (!kind || e.kind === kind) && (!q.trim() || e.text.toLocaleLowerCase('uk').includes(q.trim().toLocaleLowerCase('uk')))), who = (e: Row) => (hero ? '' : find('heroes', e.hero)?.name || ''), add = async () => { await note({ hero, campaign, lines: [{ kind: 'note', text: text.trim() }] }); setText(''); };
  const linksOf = (e: Row): Link[] => [...(find('heroes', e.hero)?.data.links || []), ...(find('campaigns', e.campaign)?.data.links || [])].filter((l, i, a) => ['character', 'place', 'state', 'org'].includes(l.kind) && a.findIndex((x) => x.id === l.id) === i);
  let day = '';
  return (
    <div className="rpg-feed" data-rpg="feed">
      {edit && <form className="row rpg-edit" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void add(); }}><input className="grow-x" aria-label="Власний запис" placeholder="Власний запис до журналу…" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn primary" disabled={!text.trim()}>Записати</button></form>}
      <div className="row"><input type="search" aria-label="Пошук у журналі" placeholder="Пошук у журналі" value={q} onChange={(e) => setQ(e.target.value)} /><Select aria-label="Вид записів" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">усі записи</option>{Object.entries(LOG_KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select><span className="muted">{list.length}</span></div>
      <ol className="rpg-log">{list.slice(0, limit).map((e) => { const d = new Date(e.at).toLocaleDateString('uk', { day: 'numeric', month: 'long', year: 'numeric' }), head = d !== day; day = d; return <React.Fragment key={e.id}>{head && <li className="rpg-day">{d}</li>}<li data-kind={e.kind}><Icon name={ICONS[e.kind]} size={15} /><div><span>{e.text}</span><small className="muted">{[new Date(e.at).toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit' }), e.time !== null && `ігрова доба ${Math.floor(e.time / 24) + 1}`, e.game, who(e)].filter(Boolean).join(' · ')}</small></div>{e.event ? (get(e.event.id) ? <button className="btn small ghost" onClick={() => go(hrefFor(get(e.event!.id)!))}><Icon name="annals" size={13} /> у хронології</button> : <span className="muted">подію прибрано</span>) : edit && <button className="btn small ghost rpg-edit" title="Додати до хронології всесвіту" aria-label="Додати до хронології всесвіту" onClick={() => setOut(e)}><Icon name="annals" size={14} /></button>}{edit && e.kind === 'note' && <button className="icon-btn" aria-label="Змінити запис" onClick={() => setChange(e)}><Icon name="edit" size={14} /></button>}{edit && <button className="icon-btn" aria-label="Прибрати запис" onClick={async () => { if (await confirmBox({ title: 'Прибрати запис журналу?', text: 'Стан персонажа від цього не зміниться. Повернути запис не можна.', ok: 'Прибрати' })) void editEntry(e, null); }}><Icon name="close" size={14} /></button>}</li></React.Fragment>; })}</ol>
      {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 200)}>Показати ще ({list.length - limit})</button>}{!list.length && <p className="hint">Записів немає. Кидки, закляття, зміни ресурсів і розвиток з’являтимуться тут самі.</p>}
      {out && <ToChronicle title={out.text.split(/[.:]/)[0].slice(0, 90)} about={out.text} date={out.game} links={linksOf(out)} onClose={() => setOut(null)} onDone={(event) => void editEntry(out, { event })} />}
      {change && <Modal title="Запис журналу" onClose={() => setChange(null)} foot={<button className="btn primary" disabled={!change.text.trim()} onClick={() => { void editEntry(change, { text: change.text, game: change.game }); setChange(null); }}>Зберегти</button>}><div className="form"><Field label="Текст" long rows={1} value={change.text} onChange={(text2: string) => setChange({ ...change, text: text2 })} /><Field label="Ігрова дата" value={change.game} onChange={(game: string) => setChange({ ...change, game })} /></div></Modal>}
    </div>
  );
}
export default function Journal({ host, arg }: { host: Host; arg: string; sub: string }) {
  useRpg(host);
  const [hero, setHero] = useState(arg && find('heroes', arg) ? arg : ''), [campaign, setCampaign] = useState('');
  return <div className="page rpg" data-rpg="journal"><div className="row"><h1>Журнал гри</h1><span className="spacer" /><Select aria-label="Персонаж" value={hero} onChange={(e) => setHero(e.target.value)}><option value="">усі персонажі</option>{all('heroes').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select><Select aria-label="Кампанія" value={campaign} onChange={(e) => setCampaign(e.target.value)}><option value="">усі кампанії</option>{all('campaigns').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div><Feed hero={hero} campaign={campaign} /></div>;
}
