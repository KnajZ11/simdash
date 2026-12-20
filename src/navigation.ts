import { Ionicons } from '@expo/vector-icons';

/** Страницы приложения. Порядок = порядок вкладок слева направо. */
export type TabId =
  | 'dash'
  | 'fuel'
  | 'tyres'
  | 'pit'
  | 'damage'
  | 'rivals'
  | 'settings';

export type TabDef = {
  id: TabId;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
};

export const TABS: readonly TabDef[] = [
  { id: 'dash', label: 'Приборка', icon: 'speedometer-outline', iconActive: 'speedometer' },
  { id: 'fuel', label: 'Топливо', icon: 'water-outline', iconActive: 'water' },
  { id: 'tyres', label: 'Шины', icon: 'disc-outline', iconActive: 'disc' },
  { id: 'pit', label: 'Пит', icon: 'flag-outline', iconActive: 'flag' },
  { id: 'damage', label: 'Повреждения', icon: 'car-outline', iconActive: 'car' },
  { id: 'rivals', label: 'Соперники', icon: 'people-outline', iconActive: 'people' },
  { id: 'settings', label: 'Настройки', icon: 'settings-outline', iconActive: 'settings' },
];
