// Пробні доповнення для перевірок реєстру: «журнал сесій» і «карта», яка від нього залежить.
export const journal = (over: Record<string, unknown> = {}) => ({
  id: 'probe.journal', name: 'Пробний журнал', version: '1.2.0', description: 'Перевірка каркаса.', author: 'Едір', icon: 'own', api: 1, app: '^1.4.0', requires: {}, optional: {},
  permissions: ['library:read', 'links:write'],
  collections: { heroes: { label: 'Герої', version: 1, shared: true }, secrets: { label: 'Таємниці', version: 1, shared: false } },
  accepts: { character: { collection: 'heroes', fields: { name: 'name', story: 'bio', title: 'titles' } }, artifact: { collection: 'heroes', fields: { name: 'name' } } },
  views: [{ id: 'main', title: 'Партія', icon: 'persons' }], settings: { dice: { label: 'Кубики', initial: true, scope: 'account' }, port: { label: 'Екран', initial: 1, scope: 'device' } },
  ...over,
});
export const map = (over: Record<string, unknown> = {}) => ({
  id: 'probe.map', name: 'Пробна карта', version: '0.3.0', description: '', author: '', icon: 'place', api: 1, app: '>=1.4.0 <2.0.0', requires: { 'probe.journal': '^1.0.0' }, optional: {},
  permissions: ['library:read', 'module:probe.journal:read'], collections: { pins: { label: 'Позначки', version: 1, shared: false } },
  accepts: { place: { collection: 'pins', fields: { name: 'name' } }, 'probe.journal/heroes': { collection: 'pins', fields: { name: 'name' } } }, views: [], settings: {}, ...over,
});
