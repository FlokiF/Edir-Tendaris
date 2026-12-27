// Файл перенесення особистих налаштувань. Паролі, прив’язки акаунта та записи всесвітів у нього не потрапляють.
import type { Account } from './auth';

export const TRANSFERABLE = /^(pref:|u:|defaultSyncFolder$)/;

export interface SettingsFile { account: { id: string; nickname: string } | null; exportedAt: string; settings: [string, string][] }

export function writeSettingsFile(account: Account, all: [string, string][]): string {
  return JSON.stringify({
    app: 'edir-tendaris-settings', version: 2, account: { id: account.id, nickname: account.nickname }, exportedAt: new Date().toISOString(),
    settings: Object.fromEntries(all.filter(([k]) => TRANSFERABLE.test(k))),
  }, null, 1);
}

export function readSettingsFile(text: string): SettingsFile {
  let data: any;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { data = null; }
  if (data?.app !== 'edir-tendaris-settings' || !data.settings || typeof data.settings !== 'object') throw new Error('Це не файл налаштувань Едір - Тендаріс.');
  if (Number(data.version) > 2) throw new Error('Файл створено новішою версією програми. Спершу оновіть Едір - Тендаріс.');
  const a = data.account;
  return {
    account: a && typeof a.id === 'string' ? { id: a.id, nickname: String(a.nickname || '') } : null,
    exportedAt: String(data.exportedAt || ''),
    settings: Object.entries(data.settings).filter((x): x is [string, string] => TRANSFERABLE.test(x[0]) && typeof x[1] === 'string'),
  };
}

/** Що зміниться в поточному акаунті; replaced — скільки з цього перезапише вже наявні значення. */
export function compareSettings(file: SettingsFile, current: [string, string][]) {
  const have = new Map(current);
  const changed = file.settings.filter(([k, v]) => have.get(k) !== v);
  return { changed, replaced: changed.filter(([k]) => have.has(k)).length };
}
