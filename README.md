# Едір - Тендаріс

Настільна програма для ведення вигаданого світу: Tauri 2 + React + TypeScript + SQLite + SVG.
Користувацька інструкція: `installer/Інструкція.txt`. Випуск версій: `docs/RELEASING.md`.
Звіт про 1.1.0: `docs/Звіт 1.1.0.md`.

## Будова

| Шлях | Вміст |
|---|---|
| `src-tauri/src/core.rs` | акаунти, всесвіти, ролі (`app.db`) |
| `src-tauri/src/updates.rs` | перевірка й установлення оновлень |
| `src-tauri/src/db.rs` | SQLite: записи, журнал змін, вкладення, знімки, міграції |
| `src-tauri/src/files.rs` | доступ до обраних користувачем папок без виходу за їхні межі |
| `src/lib/model.ts` | єдина модель усіх сутностей та перенесення з Kingdom Chronicle |
| `src/lib/store.ts` | стан, збереження, кошик, резервні копії |
| `src/lib/merge.ts`, `sync.ts` | версійні вектори та обмін через папку |
| `src/lib/session.ts`, `updater.ts` | вхід, перемикання всесвітів, стан оновлення |
| `src/lib/atlas.ts`, `geo.ts` | атлас часу; володіння місцями |
| `src/lib/kin.ts`, `tree.ts` | родинні зв’язки та розкладка дерева |
| `src/lib/markdown.ts`, `obsidian.ts` | експорт, Vault, імпорт |
| `src/views/`, `src/*.jsx` | екрани |

Записи зберігаються як JSON-документи з видом і версійним вектором. Новий вид сутності
додається в `SCHEMA` (`model.ts`) без зміни таблиць бази. Зміна самої схеми бази робиться
новим кроком за `user_version` у `db.rs`, перед яким створюється знімок.

Мобільний клієнт: логіка в `src/lib` не залежить від вікна чи Windows; Tauri 2 підтримує
Android та iOS. Обмін файлами в `sync.ts` на телефоні потребуватиме власного способу доступу
до хмарної папки. Мобільної версії зараз немає.

## Збірка у Windows

Потрібні Node.js, Rust (MSVC) та WebView2.

    npm ci
    npm test
    npm run tauri build

## Перевірки

- `npm test` — логіка: дати, злиття, міграція, дерево, копії, синхронізація, Obsidian.
- `cargo test` у `src-tauri` — база та файли.
- `node tests/desktop.e2e.mjs` — справжня програма на Linux (Xvfb, tauri-driver, WebKitWebDriver).
- `node tests/upgrade.e2e.mjs` — перехід з 1.0.0 (`EDIR_OLD_APP` — стара програма).
- `node tests/update.e2e.mjs` — оновлення кнопкою (налагоджувальна збірка й ключ підпису).

Інсталятор можна зібрати і з Linux: `cargo build --release --target x86_64-pc-windows-gnu`,
далі `LC_ALL=C.UTF-8 makensis installer/edir.nsi`.
