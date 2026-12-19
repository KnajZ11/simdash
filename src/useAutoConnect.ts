/**
 * Автоподключение к ПК, когда связи нет: приложение само ищет сервер
 * в локальной сети и переключает адрес. Первая попытка через 3 с после
 * обрыва, дальше — раз в 30 с, пока сервер не найдётся или связь не оживёт.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Network from 'expo-network';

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

  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const run = async () => {
      try {
        const ip = (await Network.getIpAddressAsync()).trim();
        if (cancelled) return;

        if (ip && ip !== '0.0.0.0') {
          const found = await discoverServer({ localIp: ip });
          if (!cancelled && found) {
            onFoundRef.current(found.url);
            return;
          }
        }
      } catch (error) {
        console.warn('автопоиск ПК не удался', error);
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
