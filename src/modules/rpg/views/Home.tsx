// Головна сторінка RPG: що триває, хто в грі, останні записи. Порожній світ не заповнюється сам.
import React from 'react';
import type { Host } from '../../../lib/modules/host';
import { confirmBox, Empty, toast } from '../../../ui';
import Icon, { type IconName } from '../../../views/Icon';
import { all, canEdit, create, entries, liveCampaign, membersOf, remove, useRpg, worldName } from '../data';
import { demoCampaign, demoHero, demoItems, demoRecipe, demoSpells } from '../demo';
import { Section, to } from './bits';
import { HeroCard, ImportButton, openImported } from './Heroes';

const ROOMS: [string, string, IconName, string][] = [['heroes', 'Персонажі', 'persons', 'Листи, створення, архів'], ['spells', 'Закляття', 'god', 'Бібліотека й конструктор'], ['items', 'Предмети', 'archive', 'Каталог і власні предмети'], ['workshop', 'Майстерня', 'hammer', 'Крафт, алхімія, артефакти'], ['campaigns', 'Кампанії', 'truce', 'Групи, сесії, події'], ['journal', 'Журнал', 'annals', 'Усе, що сталося в грі'], ['rules', 'Довідник', 'library', 'Правила й формули']];
const demos = () => [...all('heroes'), ...all('spells'), ...all('items'), ...all('recipes'), ...all('campaigns')].filter((x) => x.data.demo);
export default function Home({ host }: { host: Host; arg: string; sub: string }) {
  useRpg(host);
  const edit = canEdit(), heroes = all('heroes').filter((x) => !x.data.archived), live = liveCampaign(), on = all('campaigns').filter((c) => c.data.status === 'on'), last = entries().slice(0, 8), samples = demos(), count = (k: string) => (['heroes', 'spells', 'items', 'campaigns'].includes(k) ? all(k as 'heroes').length : 0);
  const fill = async () => {
    if (!(await confirmBox({ title: 'Додати демонстраційні записи?', text: 'З’являться персонаж, 4 закляття, 4 предмети (з них 2 артефакти), рецепт і кампанія. Усі позначені «демонстраційний» і прибираються однією кнопкою.', ok: 'Додати', tone: 'primary' }))) return;
    for (const s of demoSpells()) await create('spells', s, true); for (const i of demoItems()) await create('items', i, true); await create('recipes', demoRecipe(), true);
    const hero = await create('heroes', demoHero(), true); await create('campaigns', demoCampaign(hero ? [hero] : [])); toast('Демонстраційні записи додано');
  };
  const clear = async () => { if (!(await confirmBox({ title: `Прибрати демонстраційні записи: ${samples.length}?`, text: 'Вони підуть у кошик. Ваших власних записів це не торкнеться.', ok: 'Прибрати' }))) return; for (const x of samples) await remove(x.id); toast('Демонстраційні записи прибрано'); };
  return (
    <div className="page rpg" data-rpg="home">
      <div className="row"><h1>Zerra RPG</h1><span className="muted">{worldName()}</span><span className="spacer" />{edit && <span className="row rpg-edit"><ImportButton label="Імпорт файлу…" onDone={openImported} /><button className="btn primary" onClick={() => to('heroes', 'new')}><Icon name="add" size={15} /> Новий персонаж</button></span>}</div>
      {live && <section className="card rpg-live"><div className="row"><Icon name="truce" size={18} /><strong>Триває гра: {all('campaigns').find((c) => c.id === live)?.name}</strong><span className="spacer" /><button className="btn small" onClick={() => to('campaigns', live, 'party')}>До учасників</button></div></section>}
      <div className="rpg-rooms">{ROOMS.map(([k, t, icon, about]) => <button key={k} className="card rpg-room" onClick={() => to(k)}><Icon name={icon} size={26} /><strong>{t}{count(k) > 0 && <span className="muted"> {count(k)}</span>}</strong><small className="muted">{about}</small></button>)}</div>
      {heroes.length > 0 ? <React.Fragment><h3>Персонажі</h3><div className="rpg-grid">{heroes.slice(0, 6).map((x) => <HeroCard key={x.id} x={x} />)}</div></React.Fragment> : <Empty title="У цьому всесвіті ще не грали"><p>Створіть персонажа за правилами Зерри або подивіться на готовий приклад. Біографія в бібліотеці для гри не потрібна, але її можна пов’язати.</p></Empty>}
      <div className="rpg-cols">{on.length > 0 && <Section title="Кампанії, що тривають" icon="truce">{on.map((c) => <button key={c.id} className="row linklike" onClick={() => to('campaigns', c.id)}>{c.name}<span className="muted">{[`персонажів: ${membersOf(c.data).length}`, c.data.now].filter(Boolean).join(' · ')}</span></button>)}</Section>}
        {last.length > 0 && <Section title="Останні записи журналу" icon="annals">{last.map((e) => <p key={e.id}>{e.text}</p>)}</Section>}</div>
      {edit && <div className="row rpg-edit">{samples.length ? <button className="btn ghost" onClick={() => void clear()}>Прибрати демонстраційні записи ({samples.length})</button> : <button className="btn ghost" onClick={() => void fill()}>Додати демонстраційні записи…</button>}</div>}
    </div>
  );
}
