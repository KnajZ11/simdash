/**
 * Адрес сервера телеметрии из QR или ручного ввода.
 *
 * Чистые функции без React Native — проверяются тестами в Node.
 * Поддерживаются три вида записи:
 *  - `simdash://connect?host=192.168.1.5&port=8088` — QR с экрана ПК;
 *  - `ws://192.168.1.5:8088` — готовый адрес WebSocket;
 *  - `192.168.1.5:8088` или просто `192.168.1.5` — хост с портом по умолчанию.
 */
import { TELEMETRY_PORT } from './telemetry.ts';

const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_SHAPE = /^\d+(?:\.\d+){3}$/;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Допустим ли хост: IPv4 без ведущих нулей не проверяем, но октеты 0–255 и метки RFC 1123. */
export function isValidHost(raw: string): boolean {
  if (!raw || raw.length > 253) return false;

  const host = raw.toLowerCase();

  if (IPV4_SHAPE.test(host)) {
    return host.split('.').every((part) => Number(part) <= 255);
  }

  // Только цифры и точки, но не четыре октета — это не хост.
  if (/^[\d.]+$/.test(host)) return false;

  return host.split('.').every((label) => HOST_LABEL.test(label));
}

function parsePort(raw: string | null, fallback: number): number | null {
  if (raw === null) return fallback;
  if (!/^\d{1,5}$/.test(raw)) return null;

  const port = Number(raw);
  return port >= 1 && port <= 65535 ? port : null;
}

function toSocketUrl(host: string, port: number | null): string | null {
  if (port === null || !isValidHost(host)) return null;
  return `ws://${host.toLowerCase()}:${port}`;
}

function parseHostPort(raw: string, defaultPort: number): string | null {
  const text = raw.replace(/\/$/, '');
  const colon = text.lastIndexOf(':');
  const host = colon === -1 ? text : text.slice(0, colon);
  const portText = colon === -1 ? null : text.slice(colon + 1);

  return toSocketUrl(host, parsePort(portText, defaultPort));
}

function parseDeepLink(body: string, defaultPort: number): string | null {
  const queryStart = body.indexOf('?');
  if (queryStart === -1) return null;

  const action = body.slice(0, queryStart).toLowerCase();
  const query = body.slice(queryStart + 1);
  if (action !== 'connect' || !query || query.includes('?')) return null;

  const params = new Map<string, string>();
  for (const pair of query.split('&')) {
    const equals = pair.indexOf('=');
    if (equals <= 0) return null;

    let value: string;
    try {
      value = decodeURIComponent(pair.slice(equals + 1));
    } catch {
      return null;
    }

    params.set(pair.slice(0, equals).toLowerCase(), value);
  }

  const host = params.get('host');
  if (!host) return null;

  return toSocketUrl(host, parsePort(params.get('port') ?? null, defaultPort));
}

/**
 * Разбирает QR с ПК или ручной ввод. Возвращает канонический `ws://host:port`
 * или `null`, если строка не похожа на адрес сервера телеметрии.
 */
export function parsePairingCode(
  input: string,
  defaultPort = TELEMETRY_PORT,
): string | null {
  const text = input.trim();
  if (!text) return null;

  if (/^simdash:\/\//i.test(text)) {
    return parseDeepLink(text.slice('simdash://'.length), defaultPort);
  }

  if (/^ws:\/\//i.test(text)) {
    return parseHostPort(text.slice('ws://'.length), defaultPort);
  }

  // Прочие схемы (http, https) — не наш формат.
  if (HAS_SCHEME.test(text)) return null;

  return parseHostPort(text, defaultPort);
}
