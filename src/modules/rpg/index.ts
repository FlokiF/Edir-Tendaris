// Zerra RPG — Character Manager: перше справжнє доповнення Едір - Тендаріс. Опис будови — docs/rpg/README.md.
import { lazy } from 'react';
import type { ModulePackage } from '../../lib/modules/registry';
import { manifest } from './manifest';
import { migrate } from './upgrade';

type Pages = typeof import('./pages');
const page = (name: keyof Pages) => lazy(() => import('./pages').then((m) => ({ default: m[name] })));
export const rpg = { manifest, migrate, views: Object.fromEntries(manifest.views.map((v) => [v.id, page(v.id as keyof Pages)])) } as unknown as ModulePackage;
