import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const readJson = (relativePath: string) => JSON.parse(read(relativePath));

test('версия приложения одна на app.json, package.json, lock и JS-константу', () => {
  const app = readJson('app.json');
  const pkg = readJson('package.json');
  const lock = readJson('package-lock.json');
  const version: string = app.expo.version;

  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.version, version);
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  assert.equal(Number.isInteger(app.expo.android.versionCode), true);
  assert.ok(app.expo.android.versionCode >= 1);

  const appVersionSource = read('src/appVersion.ts');
  assert.ok(
    appVersionSource.includes(`export const APP_VERSION = '${version}';`),
    'src/appVersion.ts должен совпадать с версией из app.json',
  );
});

test('Android Gradle берёт versionName и versionCode из app.json, а не из констант', () => {
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /new File\(projectRoot, "app\.json"\)/);
  assert.match(gradle, /versionName appVersionName/);
  assert.match(gradle, /versionCode appVersionCode/);
  assert.doesNotMatch(gradle, /versionName "1\./);
});
