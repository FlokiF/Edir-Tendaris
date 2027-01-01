// Похідні показники персонажа: усе, що випливає з характеристик, стану та спорядження. Ніде більше це не рахується.
import type { Effect, Hero, Owned } from '../model';
import { ABILITIES, ARMORS, CHANNELS, CLASSES, EMOTIONS, JOBS, ORIGINS, SKILLS, STATS, WEAPONS, type Ability } from './tables';
import * as F from './formulas';

export interface ChannelInfo { key: string; rank: number; mk: number; natural: boolean }
export interface SkillInfo { key: string; rank: number; job: number; /** Без штрафу стану. */ bonus: number; /** Зі штрафом. */ total: number; origin: string }
export interface Derived {
  mods: Record<Ability, number>; will: number | null; level: number; toNext: number; levelFrom: number; levelTo: number;
  hpMax: number; mana: { max: number; now: number; sealed: number; free: number; pools: { element: string; max: number; now: number; sealed: number; free: number }[] };
  hpState: string; soulState: F.State; manaState: F.State; phys: number; magic: number;
  dead: boolean; dying: boolean; out: string; ac: number; armor: string; shield: boolean; shieldIdle: boolean; init: number; walk: number; fly: number; walkBase: number; flyBase: number;
  safe: number; slots: number; prepared: number; conc: { max: number; used: number }; channels: ChannelInfo[]; main: ChannelInfo | null; charges: number;
  skills: SkillInfo[]; emotion: number; day: number; hour: number; attack: number; damage: number; barrier: number;
}
export const bonusOf = (h: Hero, target: string) => h.items.filter((i) => i.equipped).flatMap((i) => i.bonuses).concat(h.tweaks).filter((b) => b.target === target).reduce((n, b) => n + b.value, 0);
export const naturalOf = (h: Hero): string[] => CLASSES[h.klass]?.channels || [];
export const mine = (e: Effect) => e.mine && e.conc;
export const HOURS_DAY = 24;
export const dayOf = (time: number) => Math.floor(time / HOURS_DAY + 1e-9);

export function derive(h: Hero): Derived {
  const mods = Object.fromEntries(ABILITIES.map((a) => [a, F.mod(h.ab[a])])) as Record<Ability, number>;
  const hpMax = Math.max(1, F.maxHp(h.ab.con) + bonusOf(h, 'hpMax')), mnMax = Math.max(0, F.maxMana(h.ab.con) + bonusOf(h, 'mnMax'));
  // Два елементи — дві половини; у істот майстра запасів може бути більше, ділимо так само рівно, непарні одиниці першим.
  const n = Math.max(1, h.pools.length), share = n === 2 ? F.split(mnMax) : h.pools.map((_, i) => Math.floor(mnMax / n) + (i < mnMax % n ? 1 : 0));
  const pools = h.pools.map((p, i) => {
    const now = Math.min(p.now, share[i]), sealed = Math.min(now, Math.max(0, ...h.effects.filter((e) => e.onMe && e.sealed && e.pool === i).map((e) => e.sealed)));
    return { element: p.element, max: share[i], now, sealed, free: now - sealed };
  });
  const now = pools.reduce((a, p) => a + p.now, 0), sealed = pools.reduce((a, p) => a + p.sealed, 0);
  const hp = Math.min(h.hp, hpMax), soulState = F.soulState(h.soul), manaState = F.manaState(now, mnMax);
  const dead = h.soul <= 0, out = dead ? 'мертвий' : hp <= 0 ? 'непритомний: 0 ЗД' : h.drained || now <= 0 ? 'непритомний: мана вичерпана' : '';
  const phys = F.worst(soulState.phys, manaState.phys), magic = F.worst(soulState.magic, manaState.magic);
  const armorItem = [...h.items].reverse().find((i) => i.equipped && i.kind === 'armor'), shieldItem = h.items.find((i) => i.equipped && i.kind === 'shield');
  const hands = h.items.some((i) => i.equipped && i.weapon && (i.weapon.props.includes('two') || i.both)), armor = armorItem?.armor || 'none', shield = !!shieldItem && !hands;
  const own = armorItem && armorItem.acBase !== null ? armorItem.acBase - ARMORS[armor].base : 0, extra = shield && shieldItem!.shieldBonus !== null ? shieldItem!.shieldBonus - 2 : 0;
  const walkBase = Math.max(0, h.walk + bonusOf(h, 'walk')), flyBase = Math.max(0, h.fly + (h.fly ? bonusOf(h, 'fly') : 0)), k = out ? 0 : 1;
  const natural = naturalOf(h), mkBonus = bonusOf(h, 'mk');
  const channels = Object.keys(CHANNELS).map((key) => ({ key, rank: h.channels[key]?.rank || 0, natural: natural.includes(key) })).map((c) => ({ ...c, mk: F.control(h.ab.wis, c.rank) + mkBonus }));
  const usable = channels.filter((c) => c.rank > 0).sort((a, b) => Number(b.natural) - Number(a.natural) || b.rank - a.rank);
  const level = F.levelOf(h.xp.total), job = JOBS[h.job], originSkill = h.origin ? ORIGINS[h.origin].skill : h.originOwn.skill;
  const skills = Object.entries(SKILLS).map(([key, s]) => {
    const rank = h.skills[key]?.rank || 0, j = job.plus === key ? 2 : job.minus === key ? -2 : 0, bonus = mods[s.ability] + rank + j + bonusOf(h, `skill.${key}`);
    return { key, rank, job: j, bonus, total: bonus + (['str', 'dex', 'con'].includes(s.ability) ? phys : 0), origin: originSkill === key ? (h.origin ? ORIGINS[h.origin].when : h.originOwn.when) : '' };
  });
  return {
    mods, will: h.wil === null ? null : F.mod(h.wil), level, toNext: F.toNext(h.xp.total), levelFrom: F.levelAt(level), levelTo: F.levelAt(level + 1),
    hpMax, mana: { max: mnMax, now, sealed, free: now - sealed, pools }, hpState: F.hpState(hp, hpMax), soulState, manaState, phys, magic,
    dead, dying: !dead && hp <= 0 && !h.stable, out, ac: F.armorClass(h.ab.dex, armor, shield) + own + extra + bonusOf(h, 'ac'), armor, shield, shieldIdle: !!shieldItem && hands, init: mods.dex + bonusOf(h, 'init'),
    walkBase, flyBase, walk: k && F.speedNow(walkBase, soulState.speed, manaState.speed), fly: k && F.speedNow(flyBase, soulState.speed, manaState.speed),
    safe: h.ab.int, slots: F.slots(h.ab.int) + bonusOf(h, 'slots'), prepared: h.spells.filter((s) => s.prepared).length, conc: { max: F.maxConcentration(h.ab.wis) + bonusOf(h, 'conc'), used: h.effects.filter(mine).length },
    channels, main: usable[0] || null, charges: h.klass === 'archer' ? F.maxCharges(h.channels.infusion?.rank || 0) : 0,
    skills, emotion: EMOTIONS[h.emotion].k, day: dayOf(h.time) + 1, hour: h.time % HOURS_DAY, attack: bonusOf(h, 'attack'), damage: bonusOf(h, 'damage'), barrier: h.effects.filter((e) => e.onMe).reduce((a, e) => a + e.barrier, 0),
  };
}

export interface AttackInfo { item: Owned | null; name: string; ability: Ability; rank: number; hit: number; dice: string; plus: number; type: string; reach: number; near: number; far: number; penalty: number; both: boolean }
/** Чим атакує персонаж: зброя в руках і кулак. ability — якщо зброя точна, вибір за людиною. */
export function attackWith(h: Hero, d: Derived, item: Owned | null, o: { ability?: Ability; throwing?: boolean } = {}): AttackInfo {
  const fist = WEAPONS.fist, wp = item?.weapon || { type: 'fist', dice: fist.dice, damage: fist.type, reach: 1, near: 0, far: 0, props: [] as string[] };
  const finesse = wp.props.includes('finesse'), ranged = wp.props.includes('ranged');
  const ability: Ability = ranged ? 'dex' : finesse ? (o.ability === 'str' || o.ability === 'dex' ? o.ability : d.mods.dex >= d.mods.str ? 'dex' : 'str') : 'str';
  const rank = h.weapons[wp.type]?.rank || 0, both = !!item?.both && wp.props.includes('versatile') && !o.throwing;
  return { item, name: item?.name || fist.name, ability, rank, hit: d.mods[ability] + rank + d.phys + d.attack, dice: both ? F.biggerDie(wp.dice) : wp.dice, plus: d.mods[ability] + d.damage, type: wp.damage, reach: wp.reach, near: ranged || o.throwing ? wp.near : 0, far: ranged || o.throwing ? wp.far : 0, penalty: d.phys, both };
}
/** Що зміниться в листі: для показу перед підтвердженням розвитку. */
export function changes(before: Hero, after: Hero): { name: string; was: string; now: string }[] {
  const a = derive(before), b = derive(after), out: { name: string; was: string; now: string }[] = [], s = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
  const put = (name: string, was: string | number, now: string | number) => { if (was !== now) out.push({ name, was: String(was), now: String(now) }); };
  for (const k of ABILITIES) { put(STATS[k].name, before.ab[k], after.ab[k]); put(`${STATS[k].short}, модифікатор`, s(a.mods[k]), s(b.mods[k])); }
  put('Воля', before.wil ?? '—', after.wil ?? '—'); put('ВОЛ, модифікатор', a.will === null ? '—' : s(a.will), b.will === null ? '—' : s(b.will));
  put('Максимум ЗД', a.hpMax, b.hpMax); put('Максимум МН', a.mana.max, b.mana.max); put('Безпечна ціна закляття', a.safe, b.safe); put('Комірки заклять', a.slots, b.slots); put('Концентрації', a.conc.max, b.conc.max);
  put('КБ', a.ac, b.ac); put('Ініціатива', s(a.init), s(b.init)); put('Швидкість, кл.', a.walk, b.walk);
  a.channels.forEach((c, i) => { if (c.rank || b.channels[i].rank) { put(`МК: ${CHANNELS[c.key].name}`, c.rank ? s(c.mk) : 'немає', b.channels[i].rank ? s(b.channels[i].mk) : 'немає'); } });
  put('Заряди Стрільця', a.charges, b.charges);
  a.skills.forEach((x, i) => put(SKILLS[x.key].name, s(x.bonus), s(b.skills[i].bonus)));
  return out;
}
