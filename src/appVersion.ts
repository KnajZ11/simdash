/**
 * Версия приложения в одном месте для JS-кода. Обновляется скриптом
 * `node scripts/bump-version.mjs patch|minor|major|x.y.z` вместе с app.json,
 * package.json и android versionCode; тест `src/version.test.mts` следит,
 * чтобы значения не разъезжались.
 */
export const APP_NAME = 'SIMDASH MV';
export const APP_VERSION = '1.1.5';
