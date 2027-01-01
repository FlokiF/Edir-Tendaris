// Доповнення, що постачаються разом із програмою. Як додати ще одне — docs/Доповнення.md.
import type { ModulePackage } from '../lib/modules/registry';
import { rpg } from './rpg';

export const BUILTIN: ModulePackage[] = [rpg];
