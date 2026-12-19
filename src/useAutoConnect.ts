/**
 * Автоподключение к ПК, когда связи нет: приложение само ищет сервер
 * в локальной сети и переключает адрес. Первая попытка через 3 с после
 * обрыва, дальше — раз в 30 с, пока сервер не найдётся или связь не оживёт.
 * Результаты поиска и ошибки попадают в диагностику.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Network from 'expo-network';

import { useDiag } from './diag/DiagProvider';
import { discoverServer } from './discovery';

const FIRST_DELAY_MS = 3000;
const RETRY_DELAY_MS = 30000;

type Options = {
  enabled: boolean;
  onFound: (url: string) => void;
};

export function useAutoConnect({ enabled, onFound }: Options): void {
  const onFoundRef = useRef(onFound);
  onFoundRef.current = onFound;
  const diag = useDiag();
  const diagRef = useRef(diag);
  diagRef.current = diag;

  useEffect(() => {
    const { setDiscovery, recordError } = diagRef.current;

    if (Platform.OS === 'web') {
      setDiscovery('off', 'Автопоиск доступен только в Android-приложении');
      return;
    }

    if (!enabled) {
      setDiscovery('idle', 'Связь с ПК есть — автопоиск не нужен');
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const run = async () => {
      if (cancelled) return;
      setDiscovery('searching', 'Ищу ПК в сети…');

      try {
        const ip = (await Network.getIpAddressAsync()).trim();
        if (cancelled) return;

        if (!ip || ip === '0.0.0.0') {
          setDiscovery('error', 'не удалось получить IP телефона — проверьте Wi-Fi или USB-модем');
        } else {
          const found = await discoverServer({ localIp: ip });
          if (cancelled) return;

          if (found) {
            setDiscovery('found', found.url);
            onFoundRef.current(found.url);
            return;
          }
          setDiscovery('not-found', 'ПК не найден в сети');
        }
      } catch (error) {
        console.warn('автопоиск ПК не удался', error);
        if (!cancelled) {
          recordError(
            `Автопоиск ПК: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      if (!cancelled) timer = setTimeout(() => void run(), RETRY_DELAY_MS);
    };

    timer = setTimeout(() => void run(), FIRST_DELAY_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled]);
}
