import Constants from 'expo-constants';

import { APP_NAME, APP_VERSION } from './appVersion';

/** Версия из манифеста Expo; запасной вариант — константа из appVersion.ts. */
export const appVersion = Constants.expoConfig?.version ?? APP_VERSION;

export const appName = Constants.expoConfig?.name ?? APP_NAME;

export const appVersionLabel = `${appName} ${appVersion}`;
