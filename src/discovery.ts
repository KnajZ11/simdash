/**
 * Автопоиск сервера телеметрии в локальной сети.
 *
 * Сервер отвечает JSON на `GET http://<IP ПК>:8088/simdash`. Приложение берёт
 * IPv4 телефона (expo-network), перебирает адреса своей подсети /24 и общих
 * сетей USB-модема/хот-спота, и первый ответ даёт готовый `ws://host:8088`.
 * Чистые функции с подставляемым fetch — проверяются тестами в Node.
 */
import { parsePairingCode, isValidHost } from './serverAddress.ts';
import { TELEMETRY_PORT } from './telemetry.ts';

export const DISCOVERY_PATH = '/simdash';
export const DISCOVERY_TIMEOUT_MS = 450;
export const DISCOVERY_CONCURRENCY = 64;

/** Сети, которые не видны по IP телефона: USB-модем Android и хот-спот Windows/Android. */
export const COMMON_TETHERING_PREFIXES = ['192.168.42', '192.168.137', '192.168.43'];

export type DiscoveryResult = { url: string; host: string };

export type DiscoverOptions = {
  localIp: string;
  port?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  concurrency?: number;
  extraPrefixes?: string[];
  onProgress?: (checked: number, total: number) => void;
};

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Только частные сети LAN: публичный IP (например, на web) не сканируем. */
function isPrivatePrefix(octets: number[]): boolean {
  if (octets[0] === 10) return true;
  if (octets[0] === 192 && octets[1] === 168) return true;
  if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
  return false;
}

/** Первые три октета частного IPv4 телефона; null для 0.0.0.0, loopback, публичного IP и мусора. */
export function localSubnet(ip: string): string | null {
  const match = IPV4.exec(ip.trim());
  if (!match) return null;

  const octets = match.slice(1).map(Number);
  if (octets.some((octet) => octet > 255)) return null;
  if (!isPrivatePrefix(octets)) return null;

  return octets.slice(0, 3).join('.');
}

function isSubnetPrefix(prefix: string): boolean {
  return localSubnet(`${prefix}.1`) === prefix;
}

/** Хосты /24: от .1 до .254 — без адреса сети и широковещательного. */
export function subnetHosts(prefix: string): string[] {
  if (!isSubnetPrefix(prefix)) return [];

  const hosts: string[] = [];
  for (let last = 1; last <= 254; last += 1) hosts.push(`${prefix}.${last}`);
  return hosts;
}

/**
 * Адреса для перебора: сначала своя подсеть телефона, потом сети USB-модема
 * и хот-спота. Дубли не проверяются дважды.
 */
export function discoveryCandidates(
  localIp: string,
  extraPrefixes: string[] = COMMON_TETHERING_PREFIXES,
): string[] {
  const prefixes: string[] = [];
  const own = localSubnet(localIp);
  // Без своего частного адреса (нет сети или web с публичным IP) не сканируем.
  if (!own) return [];
  prefixes.push(own);

  for (const prefix of extraPrefixes) {
    if (isSubnetPrefix(prefix) && !prefixes.includes(prefix)) prefixes.push(prefix);
  }

  const hosts: string[] = [];
  const seen = new Set<string>();
  for (const prefix of prefixes) {
    for (const host of subnetHosts(prefix)) {
      if (!seen.has(host)) {
        seen.add(host);
        hosts.push(host);
      }
    }
  }
  return hosts;
}

/** Проверяет ответ `/simdash`: только наше приложение и рабочий ws-адрес. */
export function parseDiscoveryPayload(
  payload: unknown,
  host: string,
  port = TELEMETRY_PORT,
): DiscoveryResult | null {
  if (!payload || typeof payload !== 'object') return null;

  const record = payload as Record<string, unknown>;
  if (record.app !== 'simdash') return null;

  const fromPayload = typeof record.ws === 'string'
    ? parsePairingCode(record.ws, port)
    : null;
  const url = fromPayload ?? (isValidHost(host) ? `ws://${host.toLowerCase()}:${port}` : null);
  if (!url) return null;

  const match = /^ws:\/\/([^:/]+)(?::\d+)?/.exec(url);
  return { url, host: match?.[1] ?? host };
}

/** Один адрес: короткий HTTP-запрос без права вешать экран надолго. */
export async function probeHost(
  host: string,
  {
    port = TELEMETRY_PORT,
    timeoutMs = DISCOVERY_TIMEOUT_MS,
    fetchImpl = fetch,
  }: { port?: number; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<DiscoveryResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`http://${host}:${port}${DISCOVERY_PATH}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    return parseDiscoveryPayload(payload, host, port);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ищет ПК параллельно по всем адресам. Как только один ответил — остальные
 * проверки прекращаются; если ПК в сети нет, возвращает null.
 */
export async function discoverServer({
  localIp,
  port = TELEMETRY_PORT,
  fetchImpl = fetch,
  timeoutMs = DISCOVERY_TIMEOUT_MS,
  concurrency = DISCOVERY_CONCURRENCY,
  extraPrefixes = COMMON_TETHERING_PREFIXES,
  onProgress,
}: DiscoverOptions): Promise<DiscoveryResult | null> {
  const hosts = discoveryCandidates(localIp, extraPrefixes);
  if (hosts.length === 0) return null;

  let nextIndex = 0;
  let found: DiscoveryResult | null = null;

  const worker = async () => {
    while (found === null) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= hosts.length) return;

      const result = await probeHost(hosts[index], { port, timeoutMs, fetchImpl });
      if (result && found === null) found = result;
      onProgress?.(Math.min(nextIndex, hosts.length), hosts.length);
    }
  };

  const workers = Math.min(Math.max(1, concurrency), hosts.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return found;
}
