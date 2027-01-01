// Сторінки модуля окремим файлом збірки: програма завантажує їх, лише коли модуль відкрили.
export { default as home } from './views/Home';
export { default as heroes } from './views/Heroes';
export { default as spells } from './views/Spells';
export { default as items } from './views/Items';
export { default as workshop } from './views/Workshop';
export { default as campaigns } from './views/Campaigns';
export { default as journal } from './views/Journal';
export { default as rules } from './views/Guide';
import './rpg.css';
