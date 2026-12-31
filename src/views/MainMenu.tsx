// Головне меню: перший екран після входу. Полиці архіву, всесвіти акаунта, стан програми.
import React, { useEffect, useSyncExternalStore } from 'react';
import { session, signOut } from '../lib/session';
import { updateState, updateVersion, onUpdate, loadInfo } from '../lib/updater';
import { useRoute, go, oops } from '../ui';
import { Shelf } from './UniversesPage';
import SettingsPage from './SettingsPage';
import Icon from './Icon';
import MenuShelves, { ModuleRow } from './MenuShelves';
import AmbientButton from './AmbientButton';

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
  const [route, part = ''] = useRoute().split('-');
  const sub = ['options', 'account', 'updates', 'server', 'discord'].includes(route) ? <SettingsPage focus={route === 'options' ? part : route} /> : null;
  return (
    <div className="menu-screen">
      {!sub && <MenuShelves />}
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
          <ModuleRow />
          <Footer />
        </main>
      )}
    </div>
  );
}
