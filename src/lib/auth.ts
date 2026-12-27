// Вхід до програми, відокремлений від даних. Усесвіти, права та налаштування знають лише сталий
// ідентифікатор акаунта, а не спосіб входу. Зараз є тільки локальний постачальник; майбутній серверний
// реалізує той самий AuthProvider, а наявні локальні акаунти залишаться зі своїми ідентифікаторами.
import { invoke } from '@tauri-apps/api/core';

export interface Account {
  /** Випадковий і сталий: не залежить від нікнейма. */
  id: string;
  nickname: string;
  /** Хто перевіряв особу: 'local' (пароль на цьому комп’ютері). */
  provider: string;
}
export interface AuthState { accounts: Account[]; current: Account | null; opened: string | null; data_dir: string }

export interface AuthProvider {
  id: string;
  state(): Promise<AuthState>;
  register(nickname: string, password: string, remember: boolean): Promise<{ account: Account; recovery: string }>;
  login(nickname: string, password: string, remember: boolean): Promise<Account>;
  logout(): Promise<void>;
  changePassword(old: string, next: string): Promise<void>;
  /** Повертає новий код відновлення. */
  resetPassword(nickname: string, code: string, password: string): Promise<string>;
  rename(nickname: string): Promise<Account>;
}

/** Локальні акаунти: паролі перевіряє Rust, у базі лежать лише їхні Argon2-хеші. */
export const localAuthProvider = (): AuthProvider => ({
  id: 'local',
  state: () => invoke('auth_state'),
  register: (nickname, password, remember) => invoke('auth_register', { nickname, password, remember }),
  login: (nickname, password, remember) => invoke('auth_login', { nickname, password, remember }),
  logout: () => invoke('auth_logout'),
  changePassword: (old, next) => invoke('auth_change_password', { old, new: next }),
  resetPassword: (nickname, code, password) => invoke('auth_reset_password', { nickname, code, password }),
  rename: (nickname) => invoke('auth_rename', { nickname }),
});
