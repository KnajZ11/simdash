import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Modal, PanResponder, StyleSheet, View } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { loadServerUrl, saveServerUrl } from './src/addressStore';
import { ConnectionModal } from './src/components/ConnectionModal';
import { TabBar } from './src/components/TabBar';
import { DiagProvider, useDiag } from './src/diag/DiagProvider';
import { TABS, type TabId } from './src/navigation';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { DamageScreen } from './src/screens/DamageScreen';
import { DiagnosticsScreen } from './src/screens/DiagnosticsScreen';
import { FuelScreen } from './src/screens/FuelScreen';
import { PitScreen } from './src/screens/PitScreen';
import { RivalsScreen } from './src/screens/RivalsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TyresScreen } from './src/screens/TyresScreen';
import { colors } from './src/theme';
import { useAutoConnect } from './src/useAutoConnect';
import { useTelemetry } from './src/useTelemetry';

export default function App() {
  return (
    <SafeAreaProvider>
      <DiagProvider>
        <Root />
      </DiagProvider>
    </SafeAreaProvider>
  );
}

/** Следующая вкладка по кругу: после «Соперников» снова «Приборка». */
function nextTab(id: TabId): TabId {
  const index = TABS.findIndex((tab) => tab.id === id);
  return TABS[(index + 1) % TABS.length].id;
}

/** Предыдущая вкладка: перед «Приборкой» — «Соперники». */
function prevTab(id: TabId): TabId {
  const index = TABS.findIndex((tab) => tab.id === id);
  return TABS[(index - 1 + TABS.length) % TABS.length].id;
}

/**
 * Оболочка: один экран из шести и нижняя панель вкладок.
 * Без библиотеки навигации — стейта хватает. Вкладки листаются свайпом
 * влево/вправо по экрану; вертикальная прокрутка не трогается.
 * Телеметрия подключается один раз на всё приложение, а не на каждый экран.
 */
function Root() {
  const [tab, setTab] = useState<TabId>('dash');
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [overlay, setOverlay] = useState<'settings' | 'diagnostics' | null>(null);
  const [diagFrom, setDiagFrom] = useState<'home' | 'settings'>('home');
  const insets = useSafeAreaInsets();
  const diag = useDiag();
  const telemetry = useTelemetry(savedUrl, diag.onTelemetryEvent);

  useEffect(() => {
    let active = true;
    void loadServerUrl().then((stored) => {
      if (active && stored) setSavedUrl(stored);
    });
    return () => {
      active = false;
    };
  }, []);

  const connectTo = (url: string) => {
    diag.log('info', `Выбран адрес сервера: ${url}`);
    setSavedUrl(url);
    setConnectionOpen(false);
    void saveServerUrl(url);
  };

  const openDiagnostics = (from: 'home' | 'settings') => {
    setDiagFrom(from);
    setOverlay('diagnostics');
  };

  const closeDiagnostics = () => {
    setOverlay(diagFrom === 'settings' ? 'settings' : null);
  };

  // Пока связи нет (включая повторные попытки connecting→offline), ищем ПК
  // в сети сами. Раньше условие link === 'offline' сбрасывало таймер поиска
  // на каждой попытке переподключения раз в 2 с, и автопоиск не срабатывал.
  useAutoConnect({ enabled: telemetry.link !== 'live', onFound: connectTo });

  const swipe = useRef(
    PanResponder.create({
      // Capture-фаза нужна, чтобы перехватить жест раньше ScrollView внутри
      // экранов: вертикальную прокрутку отдаём ему, горизонтальную забираем.
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -40) setTab((current) => nextTab(current));
        else if (gesture.dx > 40) setTab((current) => prevTab(current));
      },
    }),
  ).current;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={[styles.body, { paddingTop: insets.top }]} {...swipe.panHandlers}>
        {tab === 'dash' ? (
          <DashboardScreen
            telemetry={telemetry}
            onOpenConnection={() => setConnectionOpen(true)}
            onOpenDiagnostics={() => openDiagnostics('home')}
            onOpenSettings={() => setOverlay('settings')}
          />
        ) : null}
        {tab === 'fuel' ? <FuelScreen /> : null}
        {tab === 'tyres' ? <TyresScreen telemetry={telemetry} /> : null}
        {tab === 'pit' ? <PitScreen telemetry={telemetry} /> : null}
        {tab === 'damage' ? <DamageScreen telemetry={telemetry} /> : null}
        {tab === 'rivals' ? <RivalsScreen telemetry={telemetry} /> : null}
      </View>
      <TabBar value={tab} onChange={setTab} />
      {connectionOpen ? (
        <ConnectionModal
          url={telemetry.url}
          link={telemetry.link}
          onConnect={connectTo}
          onClose={() => setConnectionOpen(false)}
        />
      ) : null}
      {overlay ? (
        <Modal
          visible
          animationType="slide"
          statusBarTranslucent
          onRequestClose={() => {
            if (overlay === 'diagnostics') closeDiagnostics();
            else setOverlay(null);
          }}
        >
          {overlay === 'settings' ? (
            <SettingsScreen
              onClose={() => setOverlay(null)}
              onOpenDiagnostics={() => openDiagnostics('settings')}
              onOpenConnection={() => {
                setOverlay(null);
                setConnectionOpen(true);
              }}
            />
          ) : (
            <DiagnosticsScreen telemetry={telemetry} onClose={closeDiagnostics} />
          )}
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  body: {
    flex: 1,
  },
});
