import { ARMORS, DAMAGE, WEAPON_PROPS } from '../rules/tables';
import { ITEM_KINDS, TARGETS, type Item, type Owned } from '../model';
/** Один рядок про предмет. */
export function itemLine(i: Item | Owned): string {
  const w = i.weapon, a = i.artifact;
  return [ITEM_KINDS[i.kind], w && `${w.dice} ${DAMAGE[w.damage].toLocaleLowerCase('uk')}`, w && w.far > 0 && `${w.near}/${w.far} кл.`, w && w.props.map((p) => WEAPON_PROPS[p].name.toLocaleLowerCase('uk')).join(', '), i.kind === 'armor' && `${ARMORS[i.armor].name.toLocaleLowerCase('uk')}, КБ ${i.acBase ?? ARMORS[i.armor].base}`, i.kind === 'shield' && `+${i.shieldBonus ?? 2} КБ`, i.potion && [i.potion.hp && `${i.potion.hp} ЗД`, i.potion.mn && `${i.potion.mn} МН`, i.potion.cures && `проти: ${i.potion.cures}`, i.potion.stabilises && 'стабілізує'].filter(Boolean).join(', '), a && a.manaMax > 0 && `мана ${a.mana}/${a.manaMax}`, a && a.works.length > 0 && `конструкцій: ${a.works.length}`, ...i.bonuses.map((b) => `${TARGETS[b.target]} ${b.value < 0 ? '−' : '+'}${Math.abs(b.value)}`), ...i.props.filter((p) => p.name).map((p) => `${p.name}: ${p.value}`), i.weight > 0 && `${String(i.weight).replace('.', ',')} кг`].filter(Boolean).join(' · ');
}
