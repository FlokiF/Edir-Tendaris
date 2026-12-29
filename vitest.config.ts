import { defineConfig, mergeConfig } from 'vitest/config';
import app from './vite.config';

// Перевірка пароля на сервері навмисно дорога, і на повільній машині кільком спробам типових 5 секунд замало.
export default mergeConfig(app, defineConfig({ test: { testTimeout: 30_000 } }));
