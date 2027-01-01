import { DATA_VERSION } from './upgrade';
const c = (label: string, open = '') => ({ label, version: DATA_VERSION, shared: true, open });
/** Опис доповнення: за ним програма малює книгу, бічну панель, дозволи й налаштування. */
export const MODULE = 'zerra.rpg';
export const manifest = {
  id: MODULE, name: 'Zerra RPG — Character Manager', version: '1.0.0', author: 'Едір - Тендаріс', icon: 'conflict', api: 1, app: '^1.8.0', requires: {}, optional: {},
  description: 'Модуль для створення та розвитку персонажів, управління ігровими характеристиками, закляттями, предметами та проведення RPG-сесій у всесвіті Зерри.',
  permissions: ['library:read', 'library:write'],
  collections: { heroes: c('Персонаж гри', 'heroes'), spells: c('Закляття', 'spells'), items: c('Предмет гри', 'items'), recipes: c('Рецепт', 'workshop'), races: c('Раса гри'), campaigns: c('Кампанія', 'campaigns'), journal: c('Журнал гри') },
  accepts: {},
  views: [
    { id: 'home', title: 'Головна RPG', icon: 'world' }, { id: 'heroes', title: 'Персонажі гри', icon: 'persons' }, { id: 'spells', title: 'Закляття', icon: 'god' }, { id: 'items', title: 'Предмети', icon: 'archive' },
    { id: 'workshop', title: 'Майстерня', icon: 'hammer' }, { id: 'campaigns', title: 'Кампанії', icon: 'truce' }, { id: 'journal', title: 'Журнал гри', icon: 'annals' }, { id: 'rules', title: 'Довідник правил', icon: 'library' },
  ],
  settings: {
    realDice: { label: 'Кидаю справжні кубики: питати результат', initial: false, scope: 'account' },
    metres: { label: 'Показувати відстані ще й у метрах', initial: true, scope: 'account' },
  },
};
