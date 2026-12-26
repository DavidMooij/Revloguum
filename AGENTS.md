# Revloguum Agent Instructions

## Project Context

- Revloguum is a local-first React Native app built with Expo and TypeScript, primarily targeting Android. iOS is configured but unverified.
- Architecture: `src/domain/` → `src/data/` → `src/hooks/` → `src/screens/` (and `src/app/` for navigation).
- Persistence belongs in `src/data/repositories/` using SQLite/SQLCipher. Zustand owns shared app state in `src/store/appStore.ts`. React Navigation owns navigation.
- All user-facing text goes through i18next and must exist in both `src/i18n/locales/en.json` and `src/i18n/locales/de.json`.
- Security and data behavior: see `SECURITY.md`.
- Functional behavior and limitations: see `USECASES.md`.
- Contribution rules and architecture: see `CONTRIBUTING.md`.
- Screenshot gallery: see `SCREENSHOTS.md`.

## Do Not Run Without Explicit User Request

- Do not run `adb`, `fastboot`, `emulator`, or any device/emulator/device-inspection command.
- Do not run `expo run:android`, `expo run:ios`, `expo prebuild`, `expo export`, Gradle (`gradlew`/`gradle`), Xcode, or EAS/native builds.
- Do not install, update, upgrade, or remove dependencies (`npm install`, `npm ci`, `npm update`, `npm audit fix`, etc.).
- Do not run destructive Git or filesystem commands (`git push`, `git reset --hard`, `git clean`, `rm -rf`, etc.).
- Do not edit `opencode.json`, `opencode.jsonc`, `.opencode/opencode.json`, or `.opencode/opencode.jsonc` unless the user explicitly asks.
- Do not edit generated/ignored directories: `android/`, `ios/`, `.expo/`, `node_modules/`, `modules/backup-service/android/build/`, `modules/backup-service/android/.gradle/`.

If a task seems to require one of these, stop and ask the user.

## Validation

Run these after changes where applicable:

```bash
npm run release:check
```

Or individually:

```bash
npm test
./node_modules/.bin/tsc --noEmit --pretty false
node -e "JSON.parse(require('fs').readFileSync('src/i18n/locales/en.json','utf8')); JSON.parse(require('fs').readFileSync('src/i18n/locales/de.json','utf8'))"
git diff --check
```

- Automated tests require Node.js 22 or newer.
- `npm run release:check` also checks version metadata, locale parity, local Markdown/image links, tracked artifacts, the screenshot wordlist, screenshot metadata, gitleaks (if installed), Expo Doctor, dependency audit summary, and whitespace.
- State clearly which checks were run and which device flows remain untested. Never imply that TypeScript compilation or unit tests replace on-device testing.
- Do not run native builds, `adb`, or device commands just to validate a change unless the user explicitly asks.

## Coding Rules

- Keep the dependency direction `domain -> data -> hooks -> UI`; UI must not own persistence rules.
- Read the nearest existing implementation before changing behavior and follow its patterns.
- Never hardcode user-facing text; update both locale files in the same change.
- Add a numbered migration for every persistent schema change and preserve existing user data.
- Keep backup/restore, PDF export, file cleanup, and full-data deletion in sync with data-model changes.
- Encrypt managed images through `src/security/imageEncryption.ts`; treat decrypted previews as temporary cache artifacts.
- Never log keys, passwords, decrypted content, personal vehicle data, or document contents.
- Keep backup compatibility deliberate: do not change authenticated metadata, KDF parameters, or cipher parameters without an explicit compatibility path for existing `.rvlg` files.
- Clear View mode: use `useThemedStyles` / `useTheme` from `src/theme/readability.ts`; base/default appearance must remain unchanged when Clear View is off.
- Prefer self-explanatory code, small focused functions, and named constants over comments and magic numbers. Add comments only where logic cannot be made self-explanatory.
- When behavior changes, update the relevant docs (`README.md`, `SECURITY.md`, `USECASES.md`, `CONTRIBUTING.md`) and keep the English/German locale files in sync.
- Detailed project guidance also lives in `.github/copilot-instructions.md` and `.github/instructions/`.
