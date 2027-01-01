// Розбір закляття: ціна, складність, що саме станеться й чого бракує. Єдиний для конструктора, комірок, зарядів і артефактів.
import type { Known, Part, Spell } from '../model';
import { AREAS, CONTROL, DEFENCES, DETECT, DURATIONS, ELEMENTS, FUNCTIONS, MAX_POWER, RANGES } from './tables';
import { creature, createDc, massLimit, metres, moveCells, sealLimit, spellCost, supportBonus } from './formulas';

export type Design = Pick<Spell | Known, 'name' | 'element' | 'parts' | 'range' | 'area' | 'duration' | 'defence' | 'channel'>;
/** Класові особливості, які змінюють ефект, але ніколи не ціну. Діють лише через природжений канал. */
export interface Gift { heal?: boolean; ward?: boolean; summon?: boolean; seal?: boolean; support?: boolean }
export const partDice = (p: Part, g: Gift = {}): string => (p.fn === 'destroy' ? `${p.power}к6` : p.fn === 'heal' ? `${p.power}к${g.heal ? 8 : 6}` : p.fn === 'ward' ? `${p.power}к${g.ward ? 8 : 6}` : '');
export const partDefence = (p: Part, s: Design): string => {
  const zone = AREAS[s.area].zone;
  const own = p.fn === 'destroy' ? (zone ? 'dex' : 'attack') : p.fn === 'move' ? (s.range === 0 ? 'none' : 'dex') : p.fn === 'control' ? (p.mode === 'body' ? 'str' : 'wil') : p.fn === 'seal' && p.mode === 'inner' ? 'wil' : 'none';
  return own !== 'none' && s.defence ? s.defence : own;
};
export function partText(p: Part, g: Gift = {}): string {
  const f = FUNCTIONS[p.fn], dice = partDice(p, g), again = p.times > 1 ? `, спрацьовує разів: ${p.times}` : '';
  switch (p.fn) {
    case 'destroy': return `${dice} шкоди${again}`;
    case 'heal': return `${dice} ЗД${again}`;
    case 'ward': return `бар’єр ${dice} ЗД`;
    case 'create': case 'transform': return `до ${massLimit(p.power)} кг ${p.fn === 'create' ? 'тимчасової магічної матерії' : 'неживої матерії'}`;
    case 'move': return `до ${moveCells(p.power)} кл. (${metres(moveCells(p.power))} м)`;
    case 'control': return (CONTROL[p.power].find((c) => c.key === p.choice) || CONTROL[p.power][0]).text;
    case 'enchant': return 'ефект закріплено в предметі';
    case 'summon': { const c = creature(p.power, g.summon); return `істота: ${c.hp} ЗД, КБ ${c.ac}, атака +${c.attack}, шкода ${c.damage}`; }
    case 'detect': return `${DETECT[p.power].toLocaleLowerCase('uk')}${p.choice ? `: ${p.choice}` : ''}`;
    case 'support': return `+${supportBonus(p.power)} до однієї перевірки`;
    case 'seal': return `${p.mode === 'outer' ? 'зовнішня печать: вклад' : 'внутрішня печать: блокує'} до ${sealLimit(p.power, g.seal)} МН`;
    default: return f.result;
  }
}
export interface SpellInfo { cost: number; dc: number; /** Чи займає концентрацію. */ conc: boolean; rounds: number; defences: string[]; errors: string[]; warnings: string[] }
export const sealMode = (s: Design) => s.parts.find((p) => p.fn === 'seal')?.mode || '';
export function analyse(s: Design): SpellInfo {
  const errors: string[] = [], warnings: string[] = [], d = DURATIONS[s.duration], instant = s.duration === 'instant';
  const names = (list: Part[]) => list.map((p) => FUNCTIONS[p.fn].name).join(', ');
  if (!s.parts.length) errors.push('Додайте хоча б одну функцію.');
  const lasting = s.parts.filter((p) => !FUNCTIONS[p.fn].instant);
  if (instant && lasting.length) errors.push(`Потрібна тривалість: ${names(lasting)}.`);
  if (s.parts.some((p) => p.power < 1 || p.power > MAX_POWER)) errors.push(`Сила ефекту — від 1 до ${MAX_POWER}.`);
  const enchants = s.parts.filter((p) => p.fn === 'enchant').length;
  if (enchants > 1) errors.push('Зачарування додається один раз.');
  if (enchants && enchants === s.parts.length) errors.push('Зачаруванню потрібна функція, яку воно закріплює в предметі.');
  for (const p of s.parts) {
    if (p.times > 1 && !FUNCTIONS[p.fn].repeat) errors.push(`${FUNCTIONS[p.fn].name}: повтори можна оплатити лише для шкоди та зцілення.`);
    else if (p.times > 1 && p.times > Math.max(1, d.rounds)) errors.push(`${FUNCTIONS[p.fn].name}: повторів більше, ніж раундів тривалості.`);
    if (p.fn === 'control') {
      if (p.power >= 4 && !instant && s.duration !== 'r1') errors.push('Контроль П4–5 діє лише один раунд і не продовжується тривалістю.');
      if (!CONTROL[p.power]?.some((c) => c.key === p.choice) && CONTROL[p.power]?.length > 1) warnings.push('Оберіть один ефект контролю.');
    }
    if (p.fn === 'seal') {
      if (!['outer', 'inner'].includes(p.mode)) errors.push('Оберіть вид печаті: зовнішня чи внутрішня.');
      if (p.mode === 'outer' && (s.range > 1 || s.area !== 'one')) errors.push('Зовнішня печать — лише дотиком і в один предмет.');
      if (p.mode === 'inner' && s.range === 0) errors.push('Внутрішня печать блокує ману іншої істоти: оберіть дальність.');
    }
    if (p.fn === 'detect' && !p.choice) warnings.push('Виявлення: назвіть, що саме шукає чаклун.');
  }
  if (s.parts.filter((p) => p.fn === 'seal').length > 1) errors.push('Печаті не складаються: лишіть одну.');
  const cost = s.parts.length ? spellCost(s.parts, s.area, s.range, s.duration) : 0;
  return {
    cost, dc: createDc(cost), rounds: d.rounds, errors: [...new Set(errors)], warnings: [...new Set(warnings)],
    conc: !instant && !(s.parts.length > 0 && s.parts.every((p) => p.fn === 'enchant' || (p.fn === 'seal' && p.mode === 'outer')) && sealMode(s) === 'outer'),
    defences: [...new Set(s.parts.map((p) => partDefence(p, s)))].filter((x) => x !== 'none'),
  };
}
export const rangeName = (r: number) => RANGES.find(([x]) => x === r)?.[1] || `До ${r} кл.`;
/** Один рядок про закляття для карток і журналу. */
export function spellLine(s: Design, g: Gift = {}): string {
  return [ELEMENTS[s.element].name, ...s.parts.map((p) => `${FUNCTIONS[p.fn].name}${FUNCTIONS[p.fn].flat ? '' : ` П${p.power}`} (${partText(p, g)})`), rangeName(s.range), AREAS[s.area].name, DURATIONS[s.duration].name].join(' · ');
}
export const defenceLine = (s: Design) => { const d = analyse(s).defences; return d.length ? d.map((k) => DEFENCES[k]).join('; ') : DEFENCES.none; };
/** Кубик мовчки не змінюється: яка особливість класу діє через цей канал. */
export function giftOf(klass: string, natural: boolean, channel: string, big = false): Gift {
  if (!natural) return {};
  return { heal: klass === 'healer', ward: klass === 'tank' && big, summon: klass === 'summoner', seal: klass === 'oracle', support: klass === 'bard' && channel === 'sound' };
}
