// Три способи роботи з Obsidian: експорт, пряме підключення Vault та імпорт.
import React, { useState } from 'react';
import JSZip from 'jszip';
import { backend } from '../lib/backend';
import { settings, setSetting, list, get, nameOf, flush, KIND_LABEL } from '../lib/store';
import { buildNotes, entityNote, safeName, EXPORT_KINDS, FOLDERS, type Scope } from '../lib/markdown';
import { planVault, applyVault, parseNote, importNotes, matchExisting, IMPORT_KINDS, VAULT_DIR, type VaultPlan, type Choice } from '../lib/obsidian';
import type { Entity, Kind } from '../lib/model';
import { confirmBox, toast } from '../ui';
import { ExportBox, saveFile } from '../files';
import { IMAGE_DIR, loadImages } from '../lib/noteImages';
import Select from './Select';

export function FolderField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="field wide">
      <label htmlFor={label}>{label}</label>
      <div className="row nowrap">
        <input id={label} className="grow-x" value={value} placeholder={placeholder || 'C:\\Users\\…\\Папка'} onChange={(e) => onChange(e.target.value)} />
        <button className="btn" onClick={async () => { const p = await backend.pickFolder(label); if (p) onChange(p); }}>Обрати…</button>
      </div>
    </div>
  );
}

/** Старі файли перейменованих записів не видаляються: про них лише повідомляємо. */
const staleNote = (stale: string[]) => (stale.length ? ` Після перейменування лишилися старі файли (${stale.length}): ${stale.slice(0, 3).join(', ')}${stale.length > 3 ? '…' : ''}` : '');

/** Запис у Vault із запитом перед будь-яким перезаписом. */
async function send(scope: Scope, setPlan: (p: VaultPlan | null) => void) {
  if (!settings.vault) return toast('Спершу вкажіть папку Vault на сторінці Obsidian.');
  await flush();
  try {
    const plan = await planVault(settings.vault, buildNotes(scope));
    if (plan.blocked.length) return setPlan(plan);
    const r = await applyVault(settings.vault, plan);
    toast(`Записано файлів: ${r.written}, без змін: ${r.unchanged}.${staleNote(r.stale)}${missingNote(r.missing)}`);
  } catch (e) { toast(String(e)); }
}

function Blocked({ plan, close }: { plan: VaultPlan; close: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const apply = async () => {
    if (picked.size && !(await confirmBox({ title: `Перезаписати файлів: ${picked.size}?`, text: 'Правки, зроблені в цих файлах поза програмою, буде втрачено.', ok: 'Перезаписати' }))) return;
    const r = await applyVault(settings.vault, plan, picked);
    toast(`Записано: ${r.written}, залишено без змін: ${r.skipped + r.unchanged}.${staleNote(r.stale)}${missingNote(r.missing)}`);
    close();
  };
  return (
    <div className="card">
      <h4>Ці файли не чіпаю без вашого дозволу</h4>
      {plan.blocked.map((b) => (
        <details key={b.path}>
          <summary>
            <label className="check"><input type="checkbox" checked={picked.has(b.path)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(b.path); else n.delete(b.path); setPicked(n); }} /> перезаписати</label>{' '}
            {b.path} <span className="muted">— {b.reason === 'edited' ? 'змінений після останнього запису' : 'створений не програмою'}</span>
          </summary>
          <div className="diff"><div><span className="muted">Зараз у Vault</span><pre>{b.current}</pre></div><div><span className="muted">З програми</span><pre>{b.text}</pre></div></div>
        </details>
      ))}
      <div className="row end">
        <button className="btn ghost" onClick={close}>Скасувати</button>
        <button className="btn primary" onClick={apply}>Записати решту{picked.size ? ` і вибрані (${picked.size})` : ''}</button>
      </div>
    </div>
  );
}

async function zip(scope: Scope, filename: string) {
  const notes = buildNotes(scope);
  if (!notes.length) return toast('Поки нічого експортувати');
  const z = new JSZip();
  notes.forEach((n) => z.file(n.path, n.text));
  const images = await loadImages(notes.flatMap((n) => n.images));
  images.files.forEach((i) => z.file(`${IMAGE_DIR}/${i.file}`, i.data, { base64: true }));
  if (await backend.saveAs(filename, await z.generateAsync({ type: 'uint8array' }))) {
    toast(`Архів збережено${images.files.length ? `, зображень: ${images.files.length}` : ''}.${missingNote(images.missing)}`);
  }
}
const missingNote = (n: number) => (n ? ` Зображень, яких ще немає на цьому комп’ютері: ${n}.` : '');

/** Одна нотатка: текст для копіювання та збереження; із зображеннями — архівом, щоб картинки не загубилися. */
function NoteBox({ entity }: { entity: Entity }) {
  const note = entityNote(entity);
  const name = safeName(nameOf(entity)) || 'Запис';
  const save = async () => {
    const z = new JSZip();
    z.file(`${name}.md`, note.text);
    const images = await loadImages(note.images);
    images.files.forEach((i) => z.file(`${IMAGE_DIR}/${i.file}`, i.data, { base64: true }));
    if (await saveFile(`${name}.zip`, await z.generateAsync({ type: 'uint8array' })) && images.missing) toast(missingNote(images.missing));
  };
  return (
    <React.Fragment>
      {note.images.length > 0 && <p className="hint">У нотатці є зображення ({note.images.length}). «Записати у Vault» та архів .zip переносять і самі файли, у копійованому тексті — лише посилання на них.</p>}
      {note.images.length > 0
        ? <ExportBox text={note.text} filename={`${name}.md`} copyLabel="Копіювати Markdown" saveLabel="Зберегти .zip із зображеннями" onSave={save} />
        : <ExportBox text={note.text} filename={`${name}.md`} copyLabel="Копіювати Markdown" saveLabel="Зберегти .md" />}
    </React.Fragment>
  );
}

/** Експорт одного запису: вкладка «Obsidian» держави або вибраний запис. */
export function ExportPanel({ entity }: { entity: Entity }) {
  const [made, setMade] = useState(false);
  const [plan, setPlan] = useState<VaultPlan | null>(null);
  return (
    <React.Fragment>
      <p className="hint">У нотатку потрапляє все заповнене про цей запис і його зв’язки. Порожні розділи пропускаються.</p>
      {!made ? <button className="btn primary big" onClick={() => setMade(true)}>ЕКСПОРТУВАТИ В OBSIDIAN</button> : (
        <NoteBox entity={entity} />
      )}
      <div className="row">
        <button className="btn" onClick={() => send({ type: 'one', id: entity.id }, setPlan)}>Записати у Vault</button>
        {!settings.vault && <span className="hint">Папку Vault задайте в розділі «Obsidian».</span>}
      </div>
      {plan && <Blocked plan={plan} close={() => setPlan(null)} />}
    </React.Fragment>
  );
}

function Importer() {
  const [folder, setFolder] = useState(settings.vault);
  const [files, setFiles] = useState<string[] | null>(null);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [sources, setSources] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState('');
  const scan = async () => {
    try {
      const found = (await backend.fsList(folder, '.md')).filter((p) => !p.startsWith(`${VAULT_DIR}/`) || folder !== settings.vault);
      setFiles(found); setMarked(new Set()); setChoices(null);
      if (!found.length) toast('Нотаток .md тут не знайдено');
    } catch (e) { toast(String(e)); }
  };
  const preview = async () => {
    const out: Choice[] = [];
    const read: Record<string, string> = {};
    for (const path of files!.filter((f) => marked.has(f))) {
      const source = await backend.fsRead(folder, path);
      if (source === null) continue;
      read[path] = source;
      const note = parseNote(path, source);
      out.push({ note, kind: note.kind, action: !note.kind ? 'skip' : matchExisting(note, note.kind) ? 'fill' : 'create' });
    }
    setSources(read);
    setChoices(out);
  };
  const setChoice = (i: number, ch: Partial<Choice>) => setChoices(choices!.map((c, k) => (k === i ? { ...c, ...ch } : c)));
  const run = async () => {
    const r = await importNotes(choices!);
    toast(`Створено: ${r.created}, доповнено: ${r.updated}, нових зв’язків: ${r.linked}.`);
    setChoices(null); setMarked(new Set());
  };
  const shown = (files || []).filter((f) => f.toLocaleLowerCase('uk').includes(filter.toLocaleLowerCase('uk')));
  return (
    <React.Fragment>
      <p className="hint">Програма читає лише ті нотатки, які ви позначите. Розпізнаються заголовок, підписані поля («Дата народження: …»), [[посилання]] та текст. Довільну нотатку вона може зрозуміти лише частково, тому спершу буде попередній перегляд.</p>
      <div className="form"><FolderField label="Папка з нотатками" value={folder} onChange={setFolder} /></div>
      <div className="row"><button className="btn" disabled={!folder} onClick={scan}>Показати нотатки</button></div>
      {files && files.length > 0 && !choices && (
        <div className="card">
          <div className="row">
            <input type="search" placeholder="Фільтр" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Фільтр нотаток" />
            <button className="btn small" onClick={() => setMarked(new Set([...marked, ...shown]))}>Позначити видимі</button>
            <span className="spacer" />
            <button className="btn primary" disabled={!marked.size} onClick={preview}>Попередній перегляд ({marked.size})</button>
          </div>
          <div className="filelist">
            {shown.map((f) => <label className="check" key={f}><input type="checkbox" checked={marked.has(f)} onChange={(e) => { const n = new Set(marked); if (e.target.checked) n.add(f); else n.delete(f); setMarked(n); }} /> {f}</label>)}
          </div>
        </div>
      )}
      {choices && (
        <div className="card">
          <h4>Попередній перегляд: ще нічого не змінено</h4>
          {choices.map((c, i) => {
            const match = c.kind ? matchExisting(c.note, c.kind as Kind) : null;
            return (
              <div className="import-row" key={c.note.path}>
                <div className="row">
                  <strong>{c.note.title}</strong><span className="muted">{c.note.path}</span><span className="spacer" />
                  <Select aria-label="Вид запису" value={c.kind} onChange={(e) => { const kind = e.target.value as Kind | ''; const note = parseNoteAs(c, kind); setChoice(i, { kind, note, action: !kind ? 'skip' : matchExisting(note, kind) ? 'fill' : 'create' }); }}>
                    <option value="">вид не визначено</option>
                    {IMPORT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </Select>
                  <Select aria-label="Дія" value={c.action} disabled={!c.kind} onChange={(e) => setChoice(i, { action: e.target.value as Choice['action'] })}>
                    <option value="skip">пропустити</option>
                    <option value="create">створити новий запис</option>
                    {match && <option value="fill">доповнити порожні поля «{nameOf(match)}»</option>}
                    {match && <option value="replace">замінити поля «{nameOf(match)}»</option>}
                  </Select>
                </div>
                <p className="hint">
                  Поля: {Object.keys(c.note.fields).length}. Дати: {c.note.dates.join('; ') || 'немає'}. Посилання: {c.note.wiki.join(', ') || 'немає'}.
                  {c.note.text && !c.note.id ? ` Решта тексту (${c.note.text.length} симв.) піде в опис.` : ''}
                </p>
              </div>
            );
          })}
          <div className="row end">
            <button className="btn ghost" onClick={() => setChoices(null)}>Назад</button>
            <button className="btn primary" disabled={!choices.some((c) => c.action !== 'skip')} onClick={run}>Імпортувати</button>
          </div>
        </div>
      )}
    </React.Fragment>
  );
  /** Повторний розбір нотатки, якщо користувач сам указав вид запису. */
  function parseNoteAs(c: Choice, kind: Kind | '') {
    const source = sources[c.note.path];
    return source !== undefined && kind ? { ...parseNote(c.note.path, `---\ntype: ${kind}\n---\n${source.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '')}`), id: c.note.id } : c.note;
  }
}

export default function ObsidianPage() {
  const [plan, setPlan] = useState<VaultPlan | null>(null);
  const [kind, setKind] = useState<Kind>('state');
  const [one, setOne] = useState('');
  const selected = get(one);
  const scope = (): Scope => (one ? { type: 'one', id: one } : { type: 'kind', kind });
  return (
    <div className="page narrow">
      <h1>Obsidian</h1>
      <p className="hint">Програма працює й без Obsidian. Тут можна передати записи туди або забрати нотатки звідти.</p>

      <h3>Підключений Vault</h3>
      <div className="form"><FolderField label="Папка Obsidian Vault" value={settings.vault} onChange={(v) => void setSetting('vault', v)} /></div>
      <p className="hint">Файли створюються в підпапці «{VAULT_DIR}». Чужі чи змінені вами файли не перезаписуються без підтвердження.</p>
      <div className="row">
        <button className="btn primary" disabled={!settings.vault} onClick={() => send({ type: 'all' }, setPlan)}>Записати весь проєкт у Vault</button>
        <span className="muted">Відстежується файлів: {Object.keys(settings.obsFiles).filter((k) => k.startsWith(`${settings.vault}|`)).length}</span>
      </div>

      <h3>Експорт</h3>
      <div className="row">
        <Select aria-label="Розділ" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setOne(''); }}>
          {EXPORT_KINDS.map((k) => <option key={k} value={k}>{FOLDERS[k]}</option>)}
        </Select>
        <Select aria-label="Запис" value={one} onChange={(e) => setOne(e.target.value)}>
          <option value="">увесь розділ</option>
          {list(kind).map((e) => <option key={e.id} value={e.id}>{nameOf(e)}</option>)}
        </Select>
      </div>
      <div className="row">
        <button className="btn" disabled={!settings.vault} onClick={() => send(scope(), setPlan)}>У Vault</button>
        <button className="btn" onClick={() => zip(scope(), `Едір - Тендаріс ${selected ? safeName(nameOf(selected)) : FOLDERS[kind]}.zip`)}>Зберегти .zip</button>
        <button className="btn" onClick={() => zip({ type: 'all' }, 'Едір - Тендаріс увесь проєкт.zip')}>Увесь проєкт у .zip</button>
      </div>
      {selected && <NoteBox key={selected.id} entity={selected} />}
      {plan && <Blocked plan={plan} close={() => setPlan(null)} />}

      <h3>Імпорт із Markdown</h3>
      <Importer />
    </div>
  );
}
