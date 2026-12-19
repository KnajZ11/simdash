import { useEffect, useRef, useState } from 'react';
import { NativeModules } from 'react-native';
import Constants from 'expo-constants';

import type { SocketDiagEvent } from './diag/diagnostics';
import {
  resolveTelemetryUrl,
  type Electronics,
  type Link,
  type Pit,
  type Rival,
  type Sample,
  type Snapshot,
} from './telemetry';

/** Сколько замеров держим для следа педалей: 50 при 10 Гц — это 5 секунд. */
const HISTORY = 50;

/** Пауза перед переподключением, мс. */
const RETRY = 2000;

export type TelemetryState = {
  link: Link;
  sample: Sample | null;
  /** Какая игра пишет в память: `acc`, `acevo`, `fake`; null — игры нет. */
  gameId: string | null;
  /** Настройки руля: живут и без движения, поэтому отдельно от `sample`. */
  electronics: Electronics | null;
  /** Состояние пита: окно, обязательные питы, шина — тоже без движения. */
  pit: Pit | null;
  /** Соперники из Broadcasting API ACC. Пусто — протокол не отдаёт или выключен. */
  rivals: Rival[] | null;
  /** Последние 5 секунд — из них рисуется след педалей. */
  history: Sample[];
  /** Адрес, к которому подключались: нужен на экране, если связи нет. */
  url: string;
};

/**
 * Адрес сервера из сохранённой настройки, иначе — из бандла Expo.
 * В Expo Go `SourceCode.scriptURL` не всегда заполнен, поэтому второй
 * источник — манифест Expo: там лежит адрес ПК, с которого взят бандл.
 */
function resolveServerUrl(savedUrl?: string | null): string {
  const scriptUrl: string | undefined = NativeModules?.SourceCode?.scriptURL;
  const hostUri: string | undefined =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    undefined;

  return resolveTelemetryUrl(
    savedUrl ?? process.env.EXPO_PUBLIC_TELEMETRY_URL,
    scriptUrl,
    hostUri,
  );
}

/**
 * Подключение к серверу телеметрии на ПК.
 *
 * `savedUrl` — адрес, выбранный QR или вручную на экране «Подключение».
 * Пока его нет, адрес берётся из бандла (как раньше). При смене адреса
 * соединение пересоздаётся, а старые цифры стираются. Если сервер не
 * отвечает, хук молча переподключается раз в 2 секунды — экран при этом
 * показывает прочерки, а не последние старые цифры.
 */
export function useTelemetry(
  savedUrl?: string | null,
  onDiag?: (event: SocketDiagEvent) => void,
): TelemetryState {
  const [link, setLink] = useState<Link>('connecting');
  const onDiagRef = useRef(onDiag);
  onDiagRef.current = onDiag;
  const [sample, setSample] = useState<Sample | null>(null);
  const [gameId, setGameId] = useState<string | null>(null);
  const [electronics, setElectronics] = useState<Electronics | null>(null);
  const [pit, setPit] = useState<Pit | null>(null);
  const [rivals, setRivals] = useState<Rival[] | null>(null);
  const [history, setHistory] = useState<Sample[]>([]);

  const url = resolveServerUrl(savedUrl);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    // Адрес сменился: всё, что пришло с прежнего сервера, к новому не относится.
    setLink('connecting');
    setSample(null);
    setGameId(null);
    setElectronics(null);
    setPit(null);
    setRivals(null);
    setHistory([]);

    const connect = () => {
      if (closed) return;
      setLink('connecting');

      try {
        socket = new WebSocket(url);
      } catch (error) {
        onDiagRef.current?.({
          type: 'close',
          url,
          code: 0,
          reason: error instanceof Error ? error.message : String(error),
        });
        setLink('offline');
        retry = setTimeout(connect, RETRY);
        return;
      }

      socket.onopen = () => {
        if (!closed) {
          setLink('live');
          onDiagRef.current?.({ type: 'open', url });
        }
      };

      socket.onmessage = (event) => {
        if (closed) return;

        let message: Snapshot;
        try {
          message = JSON.parse(String(event.data));
        } catch {
          onDiagRef.current?.({ type: 'bad-message', url });
          return;
        }

        // Настройки руля приходят и в гараже: это реальные значения из игры,
        // поэтому прочерк у них — только когда игра молчит совсем.
        setGameId(message.game ?? null);
        setElectronics(message.electronics ?? message.sample?.electronics ?? null);
        setPit(message.pit ?? null);
        setRivals(message.rivals ?? null);

        if (!message.live || !message.sample) {
          // Гараж или пауза: ACC пишет нули, показывать их нельзя.
          setSample(null);
          setHistory([]);
          return;
        }

        const fresh = message.sample;
        setSample(fresh);
        setHistory((previous) => {
          const next = [...previous, fresh];
          return next.length > HISTORY ? next.slice(next.length - HISTORY) : next;
        });
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = (event) => {
        if (closed) return;
        onDiagRef.current?.({
          type: 'close',
          url,
          code: event.code,
          reason: event.reason,
        });
        // Цифры с прошлого круга на приборке опаснее пустоты: стираем.
        setLink('offline');
        setSample(null);
        setGameId(null);
        setElectronics(null);
        setPit(null);
        setRivals(null);
        setHistory([]);
        retry = setTimeout(connect, RETRY);
      };
    };

    connect();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      socket?.close();
    };
  }, [url]);

  return { link, sample, gameId, electronics, pit, rivals, history, url };
}
