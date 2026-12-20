/**
 * Экран «Подключение к ПК»: автопоиск сервера в сети, QR с экрана сервера
 * телеметрии или ручной ввод адреса. Сюда попадают тапом по строке связи
 * в подвале приборки.
 */
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDiag } from '../diag/DiagProvider';
import { discoverServer } from '../discovery';
import { parsePairingCode } from '../serverAddress';
import { colors } from '../theme';
import type { Link } from '../telemetry';

const SERVER_DOWNLOAD_URL =
  'https://github.com/KnajZ11/simdash/releases/latest/download/SIMDASH-Server-win64.zip';
const INVALID_QR =
  'Это не QR сервера SIMDASH. Нужен QR с экрана сервера на ПК или адрес вида 192.168.1.5:8088.';
const INVALID_MANUAL =
  'Адрес не распознан. Пример: 192.168.1.5:8088 или ws://192.168.1.5:8088.';
const CAMERA_DENIED =
  'Камера не разрешена. Разрешите доступ в настройках телефона или введите адрес вручную.';
const CAMERA_FAILED = 'Камера недоступна. Введите адрес вручную.';
const NO_NETWORK =
  'Телефон не в сети. Включите Wi-Fi или USB-модем и нажмите «Найти ПК» ещё раз.';
const NOT_FOUND =
  'ПК не найден в сети. Проверьте, что на ПК запущен SIMDASH-Server.exe и разрешён доступ к сети. Или отсканируйте QR с экрана ПК.';
const SEARCH_FAILED =
  'Не удалось выполнить поиск. Проверьте Wi-Fi или USB-модем и нажмите «Найти ПК» ещё раз.';

type Props = {
  /** Адрес, к которому приложение подключено сейчас (или пытается). */
  url: string;
  link: Link;
  onConnect: (url: string) => void;
  onClose: () => void;
};

export function ConnectionModal({ url, link, onConnect, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { log, recordError, setDiscovery } = useDiag();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchNote, setSearchNote] = useState('Смотрю адреса в сети…');
  const [linkNote, setLinkNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const lastScanned = useRef<string | null>(null);
  const searchingRef = useRef(false);

  const findPc = useCallback(async () => {
    if (searchingRef.current) return;

    if (Platform.OS === 'web') {
      setError('Автопоиск работает в Android-приложении. Здесь отсканируйте QR или введите адрес вручную.');
      return;
    }

    searchingRef.current = true;
    setSearching(true);
    setError(null);
    setSearchNote('Смотрю адреса в сети…');
    setDiscovery('searching', 'Поиск ПК с экрана подключения');

    try {
      const ip = (await Network.getIpAddressAsync()).trim();
      if (!ip || ip === '0.0.0.0') {
        setError(NO_NETWORK);
        setDiscovery('error', 'Не удалось получить IP телефона — проверьте Wi-Fi или USB-модем');
        return;
      }

      const found = await discoverServer({
        localIp: ip,
        onProgress: (checked, total) => {
          if (checked === total || checked % 64 === 0) {
            setSearchNote(`Проверено ${checked} из ${total} адресов…`);
          }
        },
      });

      if (found) {
        setDiscovery('found', found.url);
        onConnect(found.url);
        return;
      }
      setError(NOT_FOUND);
      setDiscovery('not-found', NOT_FOUND);
    } catch (reason) {
      console.warn('автопоиск ПК не удался', reason);
      setError(SEARCH_FAILED);
      setDiscovery(
        'error',
        `Поиск ПК не удался: ${reason instanceof Error ? reason.message : String(reason)}`,
      );
    } finally {
      searchingRef.current = false;
      setSearching(false);
    }
  }, [onConnect, setDiscovery]);

  // Открыли экран, а связи нет — сразу ищем ПК сами, без нажатий.
  useEffect(() => {
    if (link === 'live' || Platform.OS === 'web') return;
    void findPc();
    // Автопоиск только при открытии экрана; дальше — кнопка или QR.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startScan = async () => {
    setError(null);
    try {
      if (!permission?.granted) {
        const next = await requestPermission();
        if (!next.granted) {
          setError(CAMERA_DENIED);
          log('warn', 'Камера не разрешена для сканирования QR');
          return;
        }
      }
      lastScanned.current = null;
      setScanning(true);
    } catch (reason) {
      console.warn('камера не открылась', reason);
      setError(CAMERA_FAILED);
      recordError(
        `Камера не открылась: ${reason instanceof Error ? reason.message : String(reason)}`,
      );
    }
  };

  const handleBarcode = (result: BarcodeScanningResult) => {
    const raw = result.data.trim();
    if (!raw || raw === lastScanned.current) return;
    lastScanned.current = raw;

    const parsed = parsePairingCode(raw);
    if (!parsed) {
      setError(INVALID_QR);
      log('warn', 'Отсканирован не QR сервера SIMDASH');
      return;
    }

    onConnect(parsed);
  };

  const connectManual = () => {
    const parsed = parsePairingCode(manual);
    if (!parsed) {
      setError(INVALID_MANUAL);
      log('warn', 'Введён адрес сервера в неверном формате');
      return;
    }
    onConnect(parsed);
  };

  const copyServerLink = async () => {
    try {
      const copied = await Clipboard.setStringAsync(SERVER_DOWNLOAD_URL);
      if (!copied) throw new Error('буфер обмена недоступен');
      setLinkNote({
        tone: 'ok',
        text: 'Ссылка скопирована. Вставьте её в браузер на компьютере — скачается SIMDASH-Server-win64.zip.',
      });
      log('info', 'Ссылка на сервер для ПК скопирована');
    } catch (reason) {
      console.warn('не удалось скопировать ссылку на сервер', reason);
      setLinkNote({
        tone: 'error',
        text: 'Не удалось скопировать автоматически. Выделите ссылку выше и скопируйте вручную.',
      });
      recordError(
        `Не удалось скопировать ссылку на сервер: ${reason instanceof Error ? reason.message : String(reason)}`,
      );
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.title}>Подключение к ПК</Text>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <Text style={styles.closeText}>Закрыть</Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>ТЕКУЩИЙ АДРЕС</Text>
            <Text style={styles.address} selectable>
              {url}
            </Text>
            <Text style={styles.status}>
              {link === 'live'
                ? 'ПК на связи'
                : link === 'connecting'
                  ? 'идёт подключение…'
                  : 'ПК не отвечает'}
            </Text>
          </View>

          <View style={styles.serverCard}>
            <Text style={styles.serverTitle}>НУЖНА ПРОГРАММА НА КОМПЬЮТЕРЕ</Text>
            <Text style={styles.serverText}>
              Это приложение — только экран на телефоне. Данные игры приходят с
              компьютера. Без SIMDASH-Server на компьютере оно ничего показывать не будет.
            </Text>
            <Text style={styles.linkLabel}>ССЫЛКА НА АРХИВ ДЛЯ КОМПЬЮТЕРА</Text>
            <Text selectable style={styles.linkBox}>
              {SERVER_DOWNLOAD_URL}
            </Text>
            <View style={styles.linkButtons}>
              <Pressable
                onPress={() => void copyServerLink()}
                accessibilityRole="button"
                accessibilityLabel="Скопировать ссылку на сервер для ПК"
                style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
              >
                <Text style={styles.copyText}>СКОПИРОВАТЬ ССЫЛКУ</Text>
              </Pressable>
              <Pressable
                onPress={() => void Linking.openURL(SERVER_DOWNLOAD_URL)}
                accessibilityRole="link"
                accessibilityLabel="Открыть ссылку на сервер"
                style={({ pressed }) => [styles.openButton, pressed && styles.pressed]}
              >
                <Text style={styles.openText}>ОТКРЫТЬ</Text>
              </Pressable>
            </View>
            {linkNote ? (
              <Text style={[styles.linkNote, linkNote.tone === 'error' && styles.linkNoteError]}>
                {linkNote.text}
              </Text>
            ) : (
              <Text style={styles.serverNote}>
                Скопируйте ссылку и откройте её в браузере на компьютере — скачается
                SIMDASH-Server-win64.zip (около 35 МБ). Скачивать и запускать на
                компьютере, не на телефоне.
              </Text>
            )}
          </View>

          <View style={styles.steps}>
            <Text style={styles.stepsTitle}>КАК ПОДКЛЮЧИТЬ</Text>
            <Text style={styles.step}>
              1. На компьютере вставьте скопированную ссылку в браузер — скачается архив
              SIMDASH-Server-win64.zip.
            </Text>
            <Text style={styles.step}>
              2. Распакуйте архив на компьютере и запустите SIMDASH-Server.exe. Откроется
              страница с QR-кодом. Ничего доустанавливать не нужно — всё уже в архиве.
            </Text>
            <Text style={styles.step}>
              3. Телефон и компьютер — в одной Wi-Fi сети. Или по USB: на телефоне
              включите «USB-модем» (Настройки → Сеть и интернет → Точка доступа и модем;
              на Huawei: Мобильная сеть → Точка доступа → USB-модем).
            </Text>
            <Text style={styles.step}>
              4. Нажмите «Найти ПК» — приложение само найдёт сервер. Не нашёлся —
              отсканируйте QR с экрана компьютера или введите адрес вручную.
            </Text>
            <Text style={styles.stepsNote}>
              Если Windows спросит про доступ к сети — нажмите «Разрешить». ПК не
              находится — разрешите порт 8088 в брандмауэре Windows.
            </Text>
          </View>

          <View style={styles.persistCard}>
            <Text style={styles.persistTitle}>ПОДКЛЮЧЕНИЕ СОХРАНЯЕТСЯ</Text>
            <Text style={styles.persistText}>
              Телефон запоминает адрес: при следующем открытии приложения оно подключится
              к компьютеру само. Заново сканировать QR не нужно.
            </Text>
            <Text style={styles.persistText}>
              Сервер на компьютере можно не закрывать: окно можно свернуть, а игру
              закрывать и запускать сколько угодно. Если окно сервера закрыли или
              перезагрузили компьютер — снова запустите SIMDASH-Server.exe, телефон
              подключится сам.
            </Text>
          </View>

          <Pressable
            onPress={() => void findPc()}
            disabled={searching}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.primaryButton,
              searching && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.primaryText}>
              {searching ? 'ИЩУ ПК В СЕТИ…' : 'НАЙТИ ПК'}
            </Text>
          </Pressable>
          {searching ? <Text style={styles.searchNote}>{searchNote}</Text> : null}

          {scanning ? (
            <View style={styles.cameraBox}>
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleBarcode}
              />
              <Text style={styles.cameraHint}>Наведите камеру на QR на экране ПК</Text>
              <Pressable
                onPress={() => setScanning(false)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Остановить камеру</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => void startScan()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>Сканировать QR с экрана ПК</Text>
            </Pressable>
          )}

          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerText}>или вручную</Text>
            <View style={styles.divider} />
          </View>

          <TextInput
            style={styles.input}
            value={manual}
            onChangeText={(text) => {
              setManual(text);
              if (error) setError(null);
            }}
            placeholder="192.168.1.5:8088"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
            onSubmitEditing={connectManual}
            accessibilityLabel="Адрес сервера телеметрии"
          />

          <Pressable
            onPress={connectManual}
            disabled={manual.trim().length === 0}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.secondaryButton,
              manual.trim().length === 0 && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryText}>Подключить</Text>
          </Pressable>

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: 20,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  closeButton: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  closeText: {
    color: colors.textDim,
    fontSize: 14,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 10,
    padding: 14,
    gap: 4,
  },
  label: {
    color: colors.textDim,
    fontSize: 10,
    letterSpacing: 1,
  },
  address: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  status: {
    color: colors.accent,
    fontSize: 12,
  },
  serverCard: {
    backgroundColor: '#17181C',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: 14,
    gap: 8,
  },
  serverTitle: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  serverText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  linkLabel: {
    color: colors.textDim,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 2,
  },
  linkBox: {
    color: colors.text,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  linkButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  copyButton: {
    flex: 1,
    backgroundColor: colors.accent,
    borderRadius: 9,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  copyText: {
    color: colors.bg,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  openButton: {
    backgroundColor: colors.cardActive,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  linkNote: {
    color: colors.ok,
    fontSize: 12,
    lineHeight: 17,
  },
  linkNoteError: {
    color: colors.danger,
  },
  serverNote: {
    color: colors.textDim,
    fontSize: 12,
    lineHeight: 17,
  },
  steps: {
    backgroundColor: colors.card,
    borderRadius: 10,
    padding: 14,
    gap: 6,
  },
  stepsTitle: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  step: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  stepsNote: {
    color: colors.textDim,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  persistCard: {
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  persistTitle: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  persistText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
  primaryButton: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: {
    color: colors.bg,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  searchNote: {
    color: colors.textDim,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  secondaryButton: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.6,
  },
  cameraBox: {
    gap: 10,
  },
  camera: {
    height: 280,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  cameraHint: {
    color: colors.textDim,
    fontSize: 12,
    textAlign: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    color: colors.textMuted,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 16,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
  },
});
