// Доступ до збереження та системи. У програмі це Rust через Tauri; запасний варіант у пам'яті
// браузера потрібен лише для розробки та тестів інтерфейсу (там немає акаунтів і паролів).
import { invoke } from '@tauri-apps/api/core';

export interface Item { id: string; kind: string; u: number; data: string }
export interface HistoryRow { seq: number; entity_id: string; at: number; action: string; before: string | null }
export interface Attachment { id: string; mime: string; name: string; data: string }
export interface Snapshot { name: string; size: number; at: number }

export interface Account { id: string; nickname: string; provider: string }
export type Role = 'owner' | 'editor' | 'viewer';
export interface Universe { id: string; uid: string; name: string; layout: 'legacy' | 'v2'; role: Role; archived: boolean; pending_name: boolean; created: number }
export interface Member { id: string; nickname: string; role: Role }
export interface Deleted { folder: string; name: string; at: number }
export interface AuthState { accounts: Account[]; current: Account | null; opened: string | null; data_dir: string }

/** Постачальник входу. Зараз є лише локальний; сюди ж під’єднається серверний, коли з’явиться сервер. */
export interface AuthProvider {
  id: string;
  state(): Promise<AuthState>;
  register(nickname: string, password: string, remember: boolean): Promise<{ account: Account; recovery: string }>;
  login(nickname: string, password: string, remember: boolean): Promise<Account>;
  logout(): Promise<void>;
  changePassword(old: string, next: string): Promise<void>;
  /** Повертає новий код відновлення. */
  resetPassword(nickname: string, code: string, password: string): Promise<string>;
  rename(nickname: string): Promise<Account>;
}

export interface Library {
  list(): Promise<Universe[]>;
  create(name: string, uid?: string, layout?: string): Promise<Universe>;
  open(id: string): Promise<Universe>;
  close(): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  setTitle(id: string, name: string): Promise<void>;
  archive(id: string, archived: boolean): Promise<void>;
  remove(id: string, confirm: string): Promise<string>;
  deleted(): Promise<Deleted[]>;
  restore(folder: string): Promise<Universe>;
  purge(folder: string): Promise<void>;
  exportData(id: string): Promise<{ entities: string[]; attachments: Attachment[] }>;
  members(id: string): Promise<Member[]>;
  setMember(id: string, account: string, role: Role): Promise<void>;
  removeMember(id: string, account: string): Promise<void>;
}

/** Налаштування поточного акаунта. */
export interface AccountSettings {
  all(): Promise<[string, string][]>;
  set(key: string, value: string): Promise<void>;
}

export interface UpdateInfo { version: string; endpoint: string; built_in: string; updated_at: string; auto: boolean; checked_at: string }
export interface UpdateCheck { current: string; available: boolean; version: string | null; date: string | null; notes: string | null }
export type UpdateEvent = { stage: 'backup' | 'download' | 'install' } | { downloaded: number; total: number | null };
export interface Updates {
  info(): Promise<UpdateInfo>;
  check(): Promise<UpdateCheck>;
  install(onEvent: (e: UpdateEvent) => void): Promise<void>;
  set(key: 'autoUpdate' | 'updateEndpoint' | 'updateChecked', value: string): Promise<void>;
}

/** Дані одного всесвіту. */
export interface Data {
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
}

export interface Backend extends Data {
  native: boolean;
  /** Прив’язати дані до відкритого всесвіту (раз на запуск вікна). */
  bind(universe: string): void;
  /** Дані конкретного всесвіту, наприклад щойно створеного під час імпорту. */
  dataFor(universe: string): Data;
  auth: AuthProvider;
  library: Library;
  settings: AccountSettings;
  updates: Updates;
  setZoom(scale: number): Promise<void>;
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

/* ---------- Програма ---------- */
function tauriBackend(): Backend {
  // Rust відхиляє запит, якщо цей всесвіт уже не відкритий, тож «чужі» дані записати неможливо.
  let bound = '';
  const data = (universe: () => string): Data => ({
    load: () => invoke('db_load', { universe: universe() }),
    save: (items) => invoke('db_save', { universe: universe(), items }),
    metaSet: (key, value) => invoke('meta_set', { universe: universe(), key, value }),
    history: (entityId, limit) => invoke('history_list', { universe: universe(), entityId, limit }),
    attachPut: (a) => invoke('attach_put', { universe: universe(), ...a }),
    attachGet: (id) => invoke('attach_get', { universe: universe(), id }),
    attachIds: () => invoke('attach_ids', { universe: universe() }),
    snapshotCreate: (label) => invoke('snapshot_create', { universe: universe(), label }),
    snapshotList: () => invoke('snapshot_list', { universe: universe() }),
    snapshotRead: (name) => invoke('snapshot_read', { universe: universe(), name }),
  });
  return {
    native: true,
    ...data(() => bound),
    bind: (universe) => { bound = universe; },
    dataFor: (universe) => data(() => universe),
    auth: {
      id: 'local',
      state: () => invoke('auth_state'),
      register: (nickname, password, remember) => invoke('auth_register', { nickname, password, remember }),
      login: (nickname, password, remember) => invoke('auth_login', { nickname, password, remember }),
      logout: () => invoke('auth_logout'),
      changePassword: (old, next) => invoke('auth_change_password', { old, new: next }),
      resetPassword: (nickname, code, password) => invoke('auth_reset_password', { nickname, code, password }),
      rename: (nickname) => invoke('auth_rename', { nickname }),
    },
    library: {
      list: () => invoke('universe_list'),
      create: (name, uid, layout) => invoke('universe_create', { name, uid: uid ?? null, layout: layout ?? null }),
      open: (id) => invoke('universe_open', { id }),
      close: () => invoke('universe_close'),
      rename: (id, name) => invoke('universe_rename', { id, name }),
      setTitle: (id, name) => invoke('universe_set_title', { id, name }),
      archive: (id, archived) => invoke('universe_archive', { id, archived }),
      remove: (id, confirm) => invoke('universe_delete', { id, confirm }),
      deleted: () => invoke('universe_deleted'),
      restore: (folder) => invoke('universe_restore', { folder }),
      purge: (folder) => invoke('universe_purge', { folder }),
      exportData: (id) => invoke('universe_export', { id }),
      members: (id) => invoke('member_list', { id }),
      setMember: (id, account, role) => invoke('member_set', { id, account, role }),
      removeMember: (id, account) => invoke('member_remove', { id, account }),
    },
    settings: {
      all: () => invoke('settings_all'),
      set: (key, value) => invoke('settings_set', { key, value }),
    },
    updates: {
      info: () => invoke('update_info'),
      check: () => invoke('update_check'),
      async install(onEvent) {
        const { listen } = await import('@tauri-apps/api/event');
        const off = [
          await listen<'backup' | 'download' | 'install'>('update-stage', (e) => onEvent({ stage: e.payload })),
          await listen<{ downloaded: number; total: number | null }>('update-progress', (e) => onEvent(e.payload)),
        ];
        try { await invoke('update_install'); } finally { off.forEach((f) => f()); }
      },
      set: (key, value) => invoke('app_setting_set', { key, value }),
    },
    async setZoom(scale) {
      const { getCurrentWebview } = await import('@tauri-apps/api/webview');
      await getCurrentWebview().setZoom(scale);
    },
    fsList: (root, ext) => invoke('fs_list', { root, ext }),
    fsRead: (root, rel) => invoke('fs_read', { root, rel }),
    fsWrite: (root, rel, text) => invoke('fs_write', { root, rel, data: text }),
    async pickFolder(title) {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const r = await open({ directory: true, title });
      return typeof r === 'string' ? r : null;
    },
    async saveAs(filename, content) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const path = await save({ defaultPath: filename });
      if (!path) return false;
      const binary = typeof content !== 'string';
      await invoke('save_as', { path, data: binary ? toBase64(content as Uint8Array) : content, base64: binary });
      return true;
    },
  };
}

/* ---------- Браузер (розробка й тести) ---------- */
function memory(): Backend {
  const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(`edir-dev:${k}`) || '') as T; } catch { return d; } };
  const write = (k: string, v: unknown) => localStorage.setItem(`edir-dev:${k}`, JSON.stringify(v));
  const data = (p: string): Data => ({
    async load() {
      return { entities: Object.values(read<Record<string, string>>(`${p}entities`, {})), meta: Object.entries(read<Record<string, string>>(`${p}meta`, {})), data_dir: '(режим розробки у браузері)' };
    },
    async save(items) {
      const all = read<Record<string, string>>(`${p}entities`, {});
      const h = read<HistoryRow[]>(`${p}history`, []);
      for (const it of items) {
        if (all[it.id] === it.data) continue;
        h.unshift({ seq: Date.now() + h.length, entity_id: it.id, at: Date.now(), action: all[it.id] ? 'update' : 'create', before: all[it.id] || null });
        all[it.id] = it.data;
      }
      write(`${p}entities`, all);
      write(`${p}history`, h.slice(0, 200));
    },
    async metaSet(k, v) { write(`${p}meta`, { ...read(`${p}meta`, {}), [k]: v }); },
    async history(id, limit) { return read<HistoryRow[]>(`${p}history`, []).filter((r) => !id || r.entity_id === id).slice(0, limit); },
    async attachPut(a) { write(`${p}att`, { ...read(`${p}att`, {}), [a.id]: a }); },
    async attachGet(id) { return Object.values(read<Record<string, Attachment>>(`${p}att`, {})).filter((a) => !id || a.id === id); },
    async attachIds() { return Object.keys(read(`${p}att`, {})); },
    async snapshotCreate(label) {
      const name = `edir-${Date.now()}-${label}.db`;
      write(`${p}snaps`, [{ name, at: Date.now(), entities: (await this.load()).entities }, ...read<any[]>(`${p}snaps`, [])].slice(0, 5));
      return name;
    },
    async snapshotList() { return read<any[]>(`${p}snaps`, []).map((s) => ({ name: s.name, at: s.at, size: JSON.stringify(s).length })); },
    async snapshotRead(name) { return { entities: read<any[]>(`${p}snaps`, []).find((s) => s.name === name)?.entities || [], attachments: [] }; },
  });
  const me: Account = { id: 'dev', nickname: 'Розробка', provider: 'dev' };
  const only: Universe = { id: 'main', uid: 'legacy', name: 'Мій всесвіт', layout: 'legacy', role: 'owner', archived: false, pending_name: false, created: 0 };
  const unavailable = async (): Promise<never> => { throw new Error('Це доступно лише в програмі, а не в браузері.'); };
  return {
    native: false,
    ...data(''),
    bind() {},
    dataFor: (universe) => data(universe === 'main' ? '' : `u:${universe}:`),
    auth: {
      id: 'dev',
      async state() { return { accounts: [me], current: me, opened: 'main', data_dir: '' }; },
      register: unavailable, login: unavailable, logout: unavailable, changePassword: unavailable, resetPassword: unavailable, rename: unavailable,
    },
    library: {
      async list() { return [only]; }, async open() { return only; }, async close() {}, async setTitle() {},
      create: unavailable, rename: unavailable, archive: unavailable, remove: unavailable, async deleted() { return []; }, restore: unavailable, purge: unavailable,
      exportData: unavailable, async members() { return []; }, setMember: unavailable, removeMember: unavailable,
    },
    settings: {
      async all() { return Object.entries(read<Record<string, string>>('settings', {})); },
      async set(k, v) { write('settings', { ...read('settings', {}), [k]: v }); },
    },
    updates: {
      async info() { return { version: 'dev', endpoint: '', built_in: '', updated_at: '', auto: false, checked_at: '' }; },
      check: unavailable, install: unavailable, async set() {},
    },
    async setZoom() {},
    async fsList(root, ext) { return Object.keys(read<Record<string, string>>('fs', {})).filter((p) => p.startsWith(`${root}/`) && p.endsWith(ext)).map((p) => p.slice(root.length + 1)).sort(); },
    async fsRead(root, rel) { return read<Record<string, string>>('fs', {})[`${root}/${rel}`] ?? null; },
    async fsWrite(root, rel, text) { write('fs', { ...read('fs', {}), [`${root}/${rel}`]: text }); },
    async pickFolder() { return prompt('Шлях до папки'); },
    async saveAs(filename, content) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([content as BlobPart]));
      a.download = filename;
      a.click();
      return true;
    },
  };
}

export const backend: Backend = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? tauriBackend() : memory();
