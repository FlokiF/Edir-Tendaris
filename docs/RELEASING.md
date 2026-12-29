# Випуск нових версій

Друзі оновлюються кнопкою «Завантажити та встановити». Щоб вона працювала, релізи мають
лежати за постійною адресою. Тут це GitHub Releases.

## Один раз: налаштувати

1. Створіть **публічний** репозиторій на GitHub (з приватного програма не зможе
   завантажити оновлення без пароля).
2. Покладіть туди вміст теки з кодом (без `node_modules`, `dist`, `target`).
3. Settings → Secrets and variables → Actions → New repository secret:
   - `TAURI_SIGNING_PRIVATE_KEY` — увесь вміст файлу `edir-update.key`;
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — лише якщо ключ має пароль.
4. Випустіть версію 1.1.0: вкладка **Actions** → ліворуч **Release** → **Run workflow** →
   зелена кнопка **Run workflow**. GitHub збере програму, інсталятор, підпис і `latest.json`
   та створить реліз `v1.1.0`.
5. **Друзям давайте інсталятор із цього релізу**: у ньому вже вшита адреса оновлень.
   Інсталятор, зібраний без GitHub, адреси не має — її треба один раз вставити на сторінці
   «Оновлення програми»:
   `https://github.com/ВЛАСНИК/РЕПОЗИТОРІЙ/releases/latest/download/latest.json`

## Кожна нова версія

1. `node scripts/set-version.mjs 1.1.1`
2. Допишіть зміни зверху в `src/changelog.ts` (цей текст побачать користувачі).
3. `npm test && npm run typecheck`
4. `git commit -am "1.1.1"`, `git push`
5. Actions → Release → **Run workflow**.

Після успішної збірки Release оновлює й гілку `server`: телефон із HomeDroid помічає це за п’ять хвилин і перезапускає сервер.
Перед зміною схеми бази сервер сам робить копію.

**Пробна версія**: `node scripts/set-version.mjs 1.6.0-rc.1`. Вона публікується як prerelease, тож друзям її не пропонує,
а після виходу 1.6.0 оновиться сама. Перевірка сервера в середовищі телефона: Actions → **Server on Alpine ARM**.

Після публікації натисніть у своїй програмі «Перевірити оновлення» і переконайтеся, що
нова версія видна та встановлюється.

## Ключ підпису

- Програма встановлює лише пакети, підписані вашим приватним ключем; відкритий ключ
  вшитий у `src-tauri/tauri.conf.json`.
- **Ніколи не кладіть `edir-update.key` у репозиторій** і не надсилайте друзям.
- Збережіть дві копії в надійних місцях. Якщо ключ загубиться, уже встановлені програми
  не приймуть нових оновлень — друзям доведеться ставити інсталятор уручну.
- Ключ, виданий разом із 1.1.0, не має пароля. Щоб задати свій із паролем — **до того, як
  роздавати програму**:

      npx tauri signer generate -w edir-update.key

  вставте вміст `edir-update.key.pub` у `plugins.updater.pubkey`, перезберіть і оновіть секрети.

## Випуск без GitHub Actions (у Windows)

Потрібні Node.js, Rust (MSVC), WebView2 і NSIS.

    npm ci
    npm run build
    $env:EDIR_UPDATE_URL="https://…/latest.json"
    cargo build --release --manifest-path src-tauri/Cargo.toml
    makensis /INPUTCHARSET UTF8 /DVERSION=1.1.1 /DREL=..\src-tauri\target\release installer\edir.nsi
    npx tauri signer sign -f edir-update.key --app-version 1.1.1 installer\Edir-Tendaris-Setup-1.1.1.exe
    node scripts/make-latest-json.mjs installer/Edir-Tendaris-Setup-1.1.1.exe https://…/тека-релізу

Викладіть інсталятор і `latest.json` на сервер із HTTPS.

Третім аргументом `make-latest-json.mjs` можна задати найменшу версію, з якої дозволено
оновлюватися цим пакетом (`minVersion`).
