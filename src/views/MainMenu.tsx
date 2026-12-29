// Головне меню: перший екран після входу. Полиці архіву, всесвіти акаунта, стан програми.
import React, { useEffect, useSyncExternalStore } from 'react';
import { session, signOut } from '../lib/session';
import { updateState, updateVersion, onUpdate, loadInfo } from '../lib/updater';
import { useRoute, go, oops } from '../ui';
import { Shelf } from './UniversesPage';
import SettingsPage from './SettingsPage';
import Icon from './Icon';
import { ModuleShelf } from './Modules';
import AmbientButton from './AmbientButton';

/** Стелаж із книгами для тла: нерухомий малюнок, однаковий щоразу. */
const BOOKS = (() => {
  const out: { x: number; y: number; w: number; h: number; tone: number; band: number; tilt: number }[] = [];
  let seed = 1187;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let row = 0; row < 5; row++) {
    for (let x = 6; x < 292;) {
      const w = 9 + Math.floor(next() * 13), h = 92 + Math.floor(next() * 44);
      if (next() < 0.1) { x += 12 + next() * 16; continue; }
      if (x + w > 296) break;
      out.push({ x, y: row * 172 + 158 - h, w, h, tone: Math.floor(next() * 5), band: next(), tilt: next() < 0.07 ? 5 : 0 });
      x += w + 1.5;
    }
  }
  return out;
})();
function Shelves({ side }: { side: 'left' | 'right' }) {
  return (
    <svg className={`shelves ${side}`} viewBox="0 0 300 860" preserveAspectRatio={side === 'left' ? 'xMinYMid slice' : 'xMaxYMid slice'} aria-hidden="true">
      {BOOKS.map((b, i) => (
        <g key={i} transform={b.tilt ? `rotate(${b.tilt} ${b.x + b.w} ${b.y + b.h})` : undefined}>
          <rect className={`book t${b.tone}`} x={b.x} y={b.y} width={b.w} height={b.h} rx="1.5" />
          <path className="band" d={`M${b.x + 1} ${b.y + 12 + b.band * 10}h${b.w - 2}M${b.x + 1} ${b.y + 17 + b.band * 10}h${b.w - 2}${b.band > 0.45 ? `M${b.x + 1} ${b.y + b.h - 16}h${b.w - 2}` : ''}`} />
        </g>
      ))}
      {[0, 1, 2, 3, 4].map((r) => <rect key={r} className="plank" x="0" y={r * 172 + 158} width="300" height="9" />)}
    </svg>
  );
}

function Footer() {
  useSyncExternalStore(onUpdate, updateVersion);
  useEffect(() => { void loadInfo().catch(() => {}); }, []);
  const { info, check, busy } = updateState;
  if (!info) return <footer className="menu-foot" />;
  const state = busy === 'check' ? 'перевіряю оновлення…' : check?.available ? `доступна версія ${check.version}` : check ? 'у вас остання версія' : !info.endpoint ? 'сервер оновлень не налаштовано' : 'оновлення ще не перевірялися';
  return (
    <footer className="menu-foot">
      <span>Версія {info.version}</span>
      <button className={check?.available ? 'btn small primary' : 'linklike'} onClick={() => go('updates')}>{state}</button>
    </footer>
  );
}

export default function MainMenu() {
  const route = useRoute().split('-')[0];
  const sub = ['options', 'account', 'updates', 'server', 'discord'].includes(route) ? <SettingsPage focus={route === 'options' ? '' : route} /> : null;
  return (
    <div className="menu-screen">
      {!sub && <React.Fragment><Shelves side="left" /><Shelves side="right" /></React.Fragment>}
      <header className="menu-top">
        {sub && <button className="btn small" onClick={() => go('home')}><Icon name="menu" size={16} /> Головне меню</button>}
        <span className="spacer" />
        <AmbientButton />
        <button className="menu-tool" aria-current={route === 'account' ? 'page' : undefined} onClick={() => go('account')}><Icon name="account" size={18} /> {session.account?.nickname}</button>
        <button className="menu-tool" aria-current={route === 'server' ? 'page' : undefined} onClick={() => go('server')}><Icon name="invite" size={18} /> Маю запрошення</button>
        <button className="menu-tool" aria-current={route === 'options' ? 'page' : undefined} onClick={() => go('options')}><Icon name="gear" size={18} /> Налаштування</button>
        <button className="menu-tool" onClick={() => void signOut().catch(oops)}><Icon name="exit" size={17} /> Вийти / змінити акаунт</button>
      </header>
      {sub ? <main className="menu-sub">{sub}</main> : (
        <main className="menu-body">
          <div className="menu-title">
            <span className="seal big" aria-hidden="true" />
            <h1>Едір - Тендаріс</h1>
            <span className="menu-rule" aria-hidden="true" />
          </div>
          <section className="menu-panel" aria-label="Всесвіти">
            <h2>Ваші всесвіти</h2>
            <Shelf />
          </section>
          <ModuleShelf />
          <Footer />
        </main>
      )}
    </div>
  );
}
