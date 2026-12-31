// Книги доповнень у головному меню: справжні доповнення з реєстру та ті, що лише заплановані.
// Щойно пакет із таким самим id з'явиться в реєстрі, він сам заступить заплановану книгу: меню переробляти не треба.
import { allPackages, installedOf, stateOf } from './registry';

/**
 * active — увімкнене, відкривається; installed — встановлене, але вимкнене; available — є в програмі, не встановлене;
 * blocked — несумісне або бракує потрібного; future — заплановане; unknown — таємниця.
 */
export type BookStatus = 'active' | 'installed' | 'available' | 'blocked' | 'future' | 'unknown';
export const STATUS_LABEL: Record<BookStatus, string> = { active: 'увімкнено', installed: 'вимкнено', available: 'не встановлено', blocked: 'не працює', future: 'майбутнє', unknown: 'невідоме' };
/** Обкладинка: один із тонів корінців, спільний для всіх тем. */
export type Cover = 'wine' | 'moss' | 'ink' | 'amber' | 'slate';

export interface Book {
  id: string; name: string; about: string; icon: string; cover: Cover; status: BookStatus;
  /** Версія доповнення; у запланованих її ще немає. */
  version: string;
  /** Чому не працює. */
  problems: string[];
  /** Що доповнення потенційно вмітиме. Лише для запланованих: це намір, а не обіцянка. */
  plans: string[];
  /** Сторінка, яку відкриває книга. */
  view: string;
}
interface Planned { id: string; name: string; about: string; icon: string; cover: Cover; plans?: string[]; secret?: boolean }

const PLANNED: Planned[] = [
  { id: 'zerra.map', name: 'Карта Зерри', icon: 'place', cover: 'ink', about: 'Мапа вашого світу, пов’язана з державами, містами й політикою.', plans: ['держави й міста на мапі', 'відносини та війни з політичної мапи', 'перегляд світу в об’ємі'] },
  { id: 'tabletop', name: 'Настільні пригоди', icon: 'persons', cover: 'wine', about: 'Ваш світ як місце для настільної рольової гри.', plans: ['персонажі та сутності у грі', 'журнал зустрічей', 'нотатки ведучого'] },
  { id: 'secret.1', name: 'Невідома книга', icon: 'key', cover: 'slate', about: 'Замок ще не відкрито. Що всередині, поки не вирішено.', secret: true },
  { id: 'secret.2', name: 'Невідома книга', icon: 'key', cover: 'moss', about: 'Замок ще не відкрито. Що всередині, поки не вирішено.', secret: true },
  { id: 'secret.3', name: 'Невідома книга', icon: 'key', cover: 'amber', about: 'Замок ще не відкрито. Що всередині, поки не вирішено.', secret: true },
];
const COVERS: Cover[] = ['wine', 'ink', 'moss', 'amber', 'slate'];
/** Та сама книга щоразу має ту саму обкладинку. */
const coverOf = (id: string): Cover => PLANNED.find((p) => p.id === id)?.cover ?? COVERS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COVERS.length];

export function books(): Book[] {
  const real = allPackages().map(({ manifest: m }): Book => {
    const { state, problems } = stateOf(m.id);
    return { id: m.id, name: m.name, about: m.description, icon: m.icon, cover: coverOf(m.id), status: state === 'inactive' ? 'installed' : state, version: installedOf(m.id)?.version || m.version, problems, plans: [], view: m.views[0]?.id || '' };
  });
  const known = new Set(real.map((b) => b.id));
  const order: BookStatus[] = ['active', 'installed', 'blocked', 'available'];
  real.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return [...real, ...PLANNED.filter((p) => !known.has(p.id)).map((p): Book => ({ id: p.id, name: p.name, about: p.about, icon: p.icon, cover: p.cover, status: p.secret ? 'unknown' : 'future', version: '', problems: [], plans: p.plans || [], view: '' }))];
}
/** Книга веде кудись, лише коли там справді щось є. */
export const opens = (b: Book) => b.status === 'active' ? !!b.view : ['installed', 'available', 'blocked'].includes(b.status);
