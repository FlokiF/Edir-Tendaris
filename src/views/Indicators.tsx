// Верхня панель: два окремі індикатори. Колір і форма показують стан, слова — у підказці.
import React, { useSyncExternalStore } from 'react';
import { status } from '../lib/store';
import { cloud, type CloudState } from '../lib/cloud';
import { updateState, onUpdate, updateVersion } from '../lib/updater';
import { go } from '../ui';
import Icon, { type IconName } from './Icon';

function Indicator({ name, tone, icon, text, onClick }: { name: string; tone: string; icon: IconName; text: string; onClick: () => void }) {
  return <button className={`indicator ${tone}`} data-indicator={name} data-hint={text} aria-label={text} onClick={onClick}><Icon name={icon} size={17} /><i aria-hidden="true" /></button>;
}

const CLOUD: Record<CloudState, [string, IconName]> = { off: ['off', 'cloudOff'], waiting: ['wait', 'cloudWait'], ok: ['ok', 'cloudOk'], error: ['bad', 'cloudBad'] };

export function Indicators() {
  const c = cloud().status();
  const [tone, icon] = CLOUD[c.state];
  return (
    <React.Fragment>
      {status.error
        ? <Indicator name="local" tone="bad" icon="unsaved" text={`Є незбережені зміни. ${status.error} Збережіть копію у файл.`} onClick={() => go('backups')} />
        : status.saving
          ? <Indicator name="local" tone="wait" icon="saved" text="Записую зміни на комп’ютер…" onClick={() => go('backups')} />
          : <Indicator name="local" tone="ok" icon="saved" text="Усі зміни збережено на цьому комп’ютері." onClick={() => go('backups')} />}
      <Indicator name="cloud" tone={tone} icon={icon} text={c.text} onClick={() => go('sync')} />
    </React.Fragment>
  );
}

export function SettingsButton({ current }: { current: boolean }) {
  useSyncExternalStore(onUpdate, updateVersion);
  const update = updateState.check?.available ? updateState.check.version : '';
  return <button className={`indicator gear${update ? ' has-news' : ''}`} aria-current={current ? 'page' : undefined} aria-label="Налаштування" data-hint={update ? `Налаштування. Доступна версія ${update}` : 'Налаштування'} onClick={() => go(update && !current ? 'updates' : 'options')}><Icon name="gear" size={18} />{update && <i aria-hidden="true" />}</button>;
}
