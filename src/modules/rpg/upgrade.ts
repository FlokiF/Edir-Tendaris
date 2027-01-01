// Перенесення на нову будову. Версія 1 — перша, тож переносити ще нічого: перелік чекає на наступну.
// Збірка: registry.migrateData робить знімок бази й застосовує або все, або нічого. Відсутні поля заповнює shape.fit без міграції.
import type { ModulePackage } from '../../lib/modules/registry';

export const DATA_VERSION = 1;
/** n → перетворення файлу з будови n на n+1. */
export const RpgFileUpgrades: Record<number, (kind: string, data: unknown) => unknown> = {};
export const migrate: NonNullable<ModulePackage['migrate']> = {};
