// Налаштування проєкту: назва, літочислення, видимі розділи, власні категорії.
import React from 'react';
import { list, patch, create, trash, restore, project, projectName, setProject, newId, everything, nameOf, status } from '../lib/store';
import { Field, confirmBox, toast } from '../ui';
import Appearance from './Appearance';
import type { Era } from '../lib/dates';

export const OPTIONAL: [string, string][] = [['chars', 'Персонажі'], ['dyns', 'Династії'], ['rels', 'Релігії'], ['peoples', 'Народи та раси'], ['history', 'Історія'], ['places', 'Географія'], ['orgs', 'Організації'], ['obsidian', 'Obsidian'], ['sync', 'Синхронізація']];

export default function SettingsPage() {
  const eras: Era[] = project()?.eras || [];
  const hidden: string[] = project()?.hidden || [];
  const setEra = (id: string, c: Partial<Era>) => setProject({ eras: eras.map((e) => (e.id === id ? { ...e, ...c } : e)) });
  const removeCategory = async (id: string, name: string) => {
    if (!(await confirmBox({ title: `Видалити категорію «${name}»?`, text: 'Категорія та її записи будуть приховані разом із нею. Повернути можна з кошика.' }))) return;
    trash(id);
    toast('Категорію перенесено в кошик', { label: 'Повернути', run: () => restore(id) });
  };
  const wipe = async () => {
    if (!(await confirmBox({ title: 'Перенести весь проєкт у кошик?', text: 'Спершу радимо зберегти повну копію.', requireWord: 'ВИДАЛИТИ', ok: 'Перенести в кошик' }))) return;
    everything().filter((e) => !e.del && e.kind !== 'project').forEach((e) => trash(e.id));
    toast('Проєкт у кошику');
  };
  return (
    <div className="page narrow">
      <h1>Налаштування</h1>
      <h3>Вигляд</h3>
      <p className="hint">Особисті параметри вашого акаунта: в інших акаунтів на цьому комп’ютері вони свої.</p>
      <Appearance />
      <h3>Цей всесвіт</h3>
      <Field label="Назва вашого всесвіту" value={projectName()} onChange={(v: string) => setProject({ name: v })} placeholder="необов’язково" />

      <h3>Літочислення</h3>
      <p className="hint">Дати пишуться довільно. Якщо у вас кілька епох, вкажіть, з якого року спільної шкали починається кожна. Тоді «5 рік» певної епохи стане на правильне місце на атласі. Для епохи, що рахується назад, позначте це.</p>
      {eras.map((e) => (
        <div className="row era" key={e.id}>
          <input aria-label="Назва епохи" placeholder="Назва епохи, як у ваших датах" value={e.name} onChange={(x) => setEra(e.id, { name: x.target.value })} />
          <input aria-label="Рік початку на спільній шкалі" className="year-input" inputMode="numeric" placeholder="з року" value={e.offset} onChange={(x) => setEra(e.id, { offset: x.target.value })} />
          <label className="check"><input type="checkbox" checked={e.back} onChange={(x) => setEra(e.id, { back: x.target.checked })} /> рахується назад</label>
          <button className="btn small ghost" onClick={() => setProject({ eras: eras.filter((x) => x.id !== e.id) })}>Прибрати</button>
        </div>
      ))}
      <button className="btn" onClick={() => setProject({ eras: [...eras, { id: newId('r'), name: '', offset: '', back: false }] })}>Додати епоху</button>

      <h3>Розділи в меню</h3>
      <p className="hint">Непотрібні можна сховати. Записи в них не зникають.</p>
      <div className="row">
        {OPTIONAL.map(([k, label]) => (
          <label className="check" key={k}><input type="checkbox" checked={!hidden.includes(k)} onChange={(e) => setProject({ hidden: e.target.checked ? hidden.filter((x) => x !== k) : [...hidden, k] })} /> {label}</label>
        ))}
      </div>

      <h3>Власні категорії</h3>
      <p className="hint">Свій вид записів зі своїми полями, якщо готових розділів замало.</p>
      {list('category').map((c) => {
        const fields = c.fields as { id: string; label: string; long: boolean }[];
        const set = (next: typeof fields) => patch(c.id, { fields: next });
        return (
          <div className="card" key={c.id}>
            <Field label="Назва категорії" value={c.name} onChange={(v: string) => patch(c.id, { name: v })} />
            {fields.map((f) => (
              <div className="row era" key={f.id}>
                <input aria-label="Назва поля" placeholder="Назва поля" value={f.label} onChange={(e) => set(fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)))} />
                <label className="check"><input type="checkbox" checked={f.long} onChange={(e) => set(fields.map((x) => (x.id === f.id ? { ...x, long: e.target.checked } : x)))} /> довгий текст</label>
                <button className="btn small ghost" onClick={() => set(fields.filter((x) => x.id !== f.id))}>Прибрати</button>
              </div>
            ))}
            <div className="row">
              <button className="btn small" onClick={() => set([...fields, { id: newId('f'), label: '', long: false }])}>Додати поле</button>
              <span className="spacer" />
              <button className="btn small danger ghost" onClick={() => removeCategory(c.id, nameOf(c))}>Видалити категорію</button>
            </div>
          </div>
        );
      })}
      <button className="btn" onClick={() => create('category')}>Створити категорію</button>

      <h3>Дані на цьому комп’ютері</h3>
      <p className="path">{status.dataDir}</p>
      <p className="hint">Оновлення програми цю папку не чіпає.</p>

      <h3>Небезпечна дія</h3>
      <button className="btn danger ghost" onClick={wipe}>Очистити весь проєкт</button>
    </div>
  );
}
