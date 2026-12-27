// Доступ до збереження. У програмі це SQLite через Tauri; запасний варіант у пам'яті
// браузера потрібен лише для розробки та тестів інтерфейсу.
import { invoke } from '@tauri-apps/api/core';

export interface Item { id: string; kind: string; u: number; data: string }
export interface HistoryRow { seq: number; entity_id: string; at: number; action: string; before: string | null }
export interface Attachment { id: string; mime: string; name: string; data: string }
export interface Snapshot { name: string; size: number; at: number }

export interface Backend {
  native: boolean;
  load(): Promise<{ entities: string[]; meta: [string, string][]; data_dir: string }>;
  save(items: Item[]): Promise<void>;
  metaSet(key: string, value: string): Promise<void>;
  history(entityId: string | null, limit: number): Promise<HistoryRow[]>;
  attachPut(a: Attachment): Promise<void>;
  attachGet(id: string | null): Promise<Attachment[]>;
  attachIds(): Promise<string[]>;
  snapshotCreate(label: string): Promise<string>;
  snapshotList(): Promise<Snapshot[]>;
  snapshotRead(name: string): Promise<{ entities: string[]; attachments: Attachment[] }>;
  fsList(root: string, ext: string): Promise<string[]>;
  fsRead(root: string, rel: string): Promise<string | null>;
  fsWrite(root: string, rel: string, data: string): Promise<void>;
  pickFolder(title: string): Promise<string | null>;
  /** Системне «Зберегти як»; false, якщо користувач скасував. */
  saveAs(filename: string, data: string | Uint8Array): Promise<boolean>;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const tauri: Backend = {
  native: true,
  load: () => invoke('db_load'),
  save: (items) => invoke('db_save', { items }),
  metaSet: (key, value) => invoke('meta_set', { key, value }),
  history: (entityId, limit) => invoke('history_list', { entityId, limit }),
  attachPut: (a) => invoke('attach_put', { ...a }),
  attachGet: (id) => invoke('attach_get', { id }),
  attachIds: () => invoke('attach_ids'),
  snapshotCreate: (label) => invoke('snapshot_create', { label }),
  snapshotList: () => invoke('snapshot_list'),
  snapshotRead: (name) => invoke('snapshot_read', { name }),
  fsList: (root, ext) => invoke('fs_list', { root, ext }),
  fsRead: (root, rel) => invoke('fs_read', { root, rel }),
  fsWrite: (root, rel, data) => invoke('fs_write', { root, rel, data }),
  async pickFolder(title) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const r = await open({ directory: true, title });
    return typeof r === 'string' ? r : null;
  },
  async saveAs(filename, data) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: filename });
    if (!path) return false;
    const binary = typeof data !== 'string';
    await invoke('save_as', { path, data: binary ? toBase64(data as Uint8Array) : data, base64: binary });
    return true;
  },
};

function memory(): Backend {
  const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(`edir-dev:${k}`) || '') as T; } catch { return d; } };
  const write = (k: string, v: unknown) => localStorage.setItem(`edir-dev:${k}`, JSON.stringify(v));
  return {
    native: false,
    async load() {
      return { entities: Object.values(read<Record<string, string>>('entities', {})), meta: Object.entries(read<Record<string, string>>('meta', {})), data_dir: '(режим розробки у браузері)' };
    },
    async save(items) {
      const all = read<Record<string, string>>('entities', {});
      const h = read<HistoryRow[]>('history', []);
      for (const it of items) {
        if (all[it.id] === it.data) continue;
        h.unshift({ seq: Date.now() + h.length, entity_id: it.id, at: Date.now(), action: all[it.id] ? 'update' : 'create', before: all[it.id] || null });
        all[it.id] = it.data;
      }
      write('entities', all);
      write('history', h.slice(0, 200));
    },
    async metaSet(k, v) { write('meta', { ...read('meta', {}), [k]: v }); },
    async history(id, limit) { return read<HistoryRow[]>('history', []).filter((r) => !id || r.entity_id === id).slice(0, limit); },
    async attachPut(a) { write('att', { ...read('att', {}), [a.id]: a }); },
    async attachGet(id) { return Object.values(read<Record<string, Attachment>>('att', {})).filter((a) => !id || a.id === id); },
    async attachIds() { return Object.keys(read('att', {})); },
    async snapshotCreate(label) {
      const name = `edir-${Date.now()}-${label}.db`;
      write('snaps', [{ name, at: Date.now(), entities: (await this.load()).entities }, ...read<any[]>('snaps', [])].slice(0, 5));
      return name;
    },
    async snapshotList() { return read<any[]>('snaps', []).map((s) => ({ name: s.name, at: s.at, size: JSON.stringify(s).length })); },
    async snapshotRead(name) { return { entities: read<any[]>('snaps', []).find((s) => s.name === name)?.entities || [], attachments: [] }; },
    async fsList(root, ext) { return Object.keys(read<Record<string, string>>('fs', {})).filter((p) => p.startsWith(`${root}/`) && p.endsWith(ext)).map((p) => p.slice(root.length + 1)).sort(); },
    async fsRead(root, rel) { return read<Record<string, string>>('fs', {})[`${root}/${rel}`] ?? null; },
    async fsWrite(root, rel, data) { write('fs', { ...read('fs', {}), [`${root}/${rel}`]: data }); },
    async pickFolder() { return prompt('Шлях до папки'); },
    async saveAs(filename, data) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data as BlobPart]));
      a.download = filename;
      a.click();
      return true;
    },
  };
}

export const backend: Backend = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? tauri : memory();
