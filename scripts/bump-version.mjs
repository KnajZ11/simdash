#!/usr/bin/env node
/**
 * Поднимает версию приложения перед каждым обновлением:
 *   node scripts/bump-version.mjs            # patch: 1.1.0 -> 1.1.1
 *   node scripts/bump-version.mjs minor      # 1.1.0 -> 1.2.0
 *   node scripts/bump-version.mjs major      # 1.1.0 -> 2.0.0
 *   node scripts/bump-version.mjs 1.3.0      # явная версия
 *
 * Меняет app.json (expo.version + android.versionCode), package.json,
 * package-lock.json и src/appVersion.ts. Android Gradle читает versionName
 * и versionCode прямо из app.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
}

function writeJson(relativePath, value) {
  fs.writeFileSync(path.join(root, relativePath), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function nextVersion(current, kind = 'patch') {
  const match = SEMVER.exec(current);
  if (!match) throw new Error(`Текущая версия не semver: ${current}`);

  const [major, minor, patch] = match.slice(1).map(Number);

  if (kind === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (kind === 'minor') return `${major}.${minor + 1}.0`;
  if (kind === 'major') return `${major + 1}.0.0`;
  if (SEMVER.test(kind)) return kind;

  throw new Error(`Неизвестный тип версии: ${kind}. Используй patch, minor, major или x.y.z`);
}

function main() {
  const target = process.argv[2] ?? 'patch';
  const appConfig = readJson('app.json');
  const current = appConfig.expo.version;
  const version = nextVersion(current, target);
  if (version === current) {
    throw new Error(`Версия не изменилась (${current}); укажи patch, minor, major или другую x.y.z`);
  }

  appConfig.expo.android ??= {};
  const oldCode = Number(appConfig.expo.android.versionCode ?? 1);
  const newCode = oldCode + 1;
  appConfig.expo.version = version;
  appConfig.expo.android.versionCode = newCode;
  writeJson('app.json', appConfig);

  const packageJson = readJson('package.json');
  packageJson.version = version;
  writeJson('package.json', packageJson);

  const lockPath = path.join(root, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const lock = readJson('package-lock.json');
    lock.version = version;
    if (lock.packages?.['']) lock.packages[''].version = version;
    writeJson('package-lock.json', lock);
  }

  const appVersionPath = path.join(root, 'src', 'appVersion.ts');
  if (fs.existsSync(appVersionPath)) {
    const source = fs.readFileSync(appVersionPath, 'utf8');
    const updated = source.replace(
      /export const APP_VERSION = '[^']+';/,
      `export const APP_VERSION = '${version}';`,
    );
    if (updated === source) {
      throw new Error('В src/appVersion.ts не найдена строка APP_VERSION');
    }
    fs.writeFileSync(appVersionPath, updated, 'utf8');
  }

  console.log(`Версия: ${current} -> ${version} (versionCode ${oldCode} -> ${newCode})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
