/**
 * Чистая логика диагностики: превращает текущее состояние связи, чек-лист
 * полученных данных, последнюю ошибку и журнал в понятный экран и в
 * текстовый отчёт `report-latest.txt`. Никаких React Native импортов —
 * проверяется тестами в Node.
 */
import type { Electronics, Link, Pit, Rival, Sample } from '../telemetry.ts';
import { APP_NAME, APP_VERSION } from '../appVersion.ts';

export { APP_NAME, APP_VERSION };
export const REPORT_FILE_NAME = 'report-latest.txt';
export const MAX_DIAG_ENTRIES = 200;
export const DIAG_SCREEN_TAIL = 18;

export type DiagLevel = 'info' | 'warn' | 'error';

export type DiagEntry = {
  id: number;
  at: number;
  level: DiagLevel;
  message: string;
};

export type DiagErrorInfo = {
  at: number;
  message: string;
};

export type DiscoveryStatus =
  | 'idle'
  | 'searching'
  | 'found'
  | 'not-found'
  | 'off'
  | 'error';

export type DiagDiscovery = {
  status: DiscoveryStatus;
  detail: string | null;
  at: number | null;
};

export type DiagNetwork = {
  ip: string | null;
  connected: boolean | null;
  type?: string | null;
};

export type DiagTelemetry = {
  link: Link;
  url: string;
  gameId: string | null;
  sample: Sample | null;
  electronics: Electronics | null;
  pit: Pit | null;
  rivals: Rival[] | null;
};

export type SocketDiagEvent = {
  type: 'open' | 'close' | 'bad-message';
  url: string;
  code?: number;
  reason?: string;
  message?: string;
};

export type DiagInput = {
  telemetry: DiagTelemetry;
  lastError: DiagErrorInfo | null;
  discovery: DiagDiscovery;
  entries: readonly DiagEntry[];
  network?: DiagNetwork | null;
  platform?: string;
  appVersion?: string;
};

export type DiagCheckStatus = 'ok' | 'warn' | 'no-data' | 'error';

export type DiagCheck = {
  id: string;
  label: string;
  status: DiagCheckStatus;
  detail: string;
};

export type DiagSeverity = 'ok' | 'warn' | 'error';

export type DiagSummary = {
  severity: DiagSeverity;
  title: string;
  explanation: string;
  checks: DiagCheck[];
  counts: Record<DiagCheckStatus, number>;
};

export const STATUS_LABEL: Record<DiagCheckStatus, string> = {
  ok: 'РАБОТАЕТ',
  warn: 'ВНИМАНИЕ',
  'no-data': 'НЕТ ДАННЫХ',
  error: 'ОШИБКА',
};

const DISCOVERY_LABEL: Record<DiscoveryStatus, string> = {
  idle: 'не запускался',
  searching: 'идёт поиск',
  found: 'ПК найден',
  'not-found': 'ПК не найден',
  off: 'недоступен',
  error: 'ошибка',
};

const OPTIONAL_CHECKS = new Set(['pit', 'rivals', 'discovery', 'errors', 'network']);

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDiagTime(at: number): string {
  const date = new Date(at);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatDiagDateTime(at: number): string {
  const date = new Date(at);
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${formatDiagTime(at)}`;
}

export function gameLabel(gameId: string | null): string {
  if (!gameId) return 'не найдена';
  if (gameId === 'acc') return 'ACC';
  if (gameId === 'ac') return 'AC';
  if (gameId === 'acevo') return 'AC Evo';
  if (gameId === 'acrally') return 'AC Rally';
  if (gameId === 'ams2') return 'AMS2';
  if (gameId === 'fake') return 'тестовый круг (fake)';
  return gameId;
}

function levelLabel(level: DiagLevel): string {
  if (level === 'error') return 'ОШИБКА';
  if (level === 'warn') return 'ВНИМАНИЕ';
  return 'ИНФО';
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function wheelCheck(
  id: string,
  label: string,
  values: unknown,
  predicate: (value: number) => boolean,
  hasSample: boolean,
): DiagCheck {
  if (!hasSample) {
    return { id, label, status: 'no-data', detail: 'ждём замер телеметрии' };
  }

  const list = Array.isArray(values) ? values : [];
  let count = 0;
  for (let index = 0; index < 4; index += 1) {
    const value = list[index];
    if (finite(value) && predicate(value)) count += 1;
  }

  return count === 4
    ? { id, label, status: 'ok', detail: '4/4 колеса' }
    : { id, label, status: 'no-data', detail: `получено ${count}/4 колёс` };
}

function baseFields(sample: Sample | null): DiagCheck {
  if (!sample) {
    return {
      id: 'base',
      label: 'Базовые поля замера',
      status: 'no-data',
      detail: 'замер ещё не получен',
    };
  }

  const fields: Array<[string, unknown]> = [
    ['газ', sample.gas],
    ['тормоз', sample.brake],
    ...(sample.steer === null ? [] : [['руль', sample.steer] as [string, unknown]]),
    ['скорость', sample.speed],
    ['передача', sample.gear],
    ['обороты', sample.rpm],
    ['топливо', sample.fuel],
    ['отсечка', sample.maxRpm],
  ];
  const missing = fields
    .filter(([, value]) => !finite(value))
    .map(([name]) => name);

  return missing.length === 0
    ? {
        id: 'base',
        label: 'Базовые поля замера',
        status: 'ok',
        detail: 'скорость, обороты, передача, топливо, педали, отсечка',
      }
    : {
        id: 'base',
        label: 'Базовые поля замера',
        status: 'no-data',
        detail: `не пришло: ${missing.join(', ')}`,
      };
}

function electronicsCheck(electronics: Electronics | null, hasSample: boolean): DiagCheck {
  if (!hasSample && !electronics) {
    return {
      id: 'electronics',
      label: 'Настройки руля (MAP/TC/ABS/BB)',
      status: 'no-data',
      detail: 'нет данных',
    };
  }

  if (!electronics) {
    return {
      id: 'electronics',
      label: 'Настройки руля (MAP/TC/ABS/BB)',
      status: 'no-data',
      detail: 'не получены',
    };
  }

  const values = [
    electronics.map,
    electronics.tc,
    electronics.tcCut,
    electronics.abs,
    electronics.brakeBias,
  ];
  const filled = values.filter((value) => finite(value)).length;

  return filled > 0
    ? {
        id: 'electronics',
        label: 'Настройки руля (MAP/TC/ABS/BB)',
        status: 'ok',
        detail: 'получены',
      }
    : {
        id: 'electronics',
        label: 'Настройки руля (MAP/TC/ABS/BB)',
        status: 'no-data',
        detail: 'поля пустые',
      };
}

function discoveryCheck(discovery: DiagDiscovery): DiagCheck {
  const label = 'Автопоиск ПК';
  const detail = discovery.detail ?? DISCOVERY_LABEL[discovery.status];

  if (discovery.status === 'found') {
    return { id: 'discovery', label, status: 'ok', detail };
  }
  if (discovery.status === 'searching') {
    return { id: 'discovery', label, status: 'warn', detail };
  }
  if (discovery.status === 'not-found') {
    return { id: 'discovery', label, status: 'warn', detail };
  }
  if (discovery.status === 'error') {
    return { id: 'discovery', label, status: 'error', detail };
  }
  return { id: 'discovery', label, status: 'no-data', detail };
}

function networkCheck(network: DiagNetwork | null | undefined): DiagCheck | null {
  if (!network) return null;

  if (network.connected === false) {
    return {
      id: 'network',
      label: 'Сеть телефона',
      status: 'error',
      detail: 'нет подключения к сети',
    };
  }
  if (network.ip && network.ip !== '0.0.0.0') {
    return {
      id: 'network',
      label: 'Сеть телефона',
      status: 'ok',
      detail: `IP ${network.ip}`,
    };
  }
  return {
    id: 'network',
    label: 'Сеть телефона',
    status: 'warn',
    detail: 'IP не определён',
  };
}

/**
 * Собирает итог связи, чек-лист «что работает / что нет / чего не хватает»
 * и пояснение человеческим языком. Используется и на экране, и в отчёте.
 */
export function buildDiagnosis(input: DiagInput): DiagSummary {
  const { telemetry, lastError, discovery, entries } = input;
  const sample = telemetry.sample;
  const hasSample = telemetry.link === 'live' && sample !== null;

  const checks: DiagCheck[] = [];

  if (telemetry.link === 'live') {
    checks.push({
      id: 'link',
      label: 'Связь с ПК',
      status: 'ok',
      detail: `WebSocket подключён: ${telemetry.url}`,
    });
  } else if (telemetry.link === 'connecting') {
    checks.push({
      id: 'link',
      label: 'Связь с ПК',
      status: 'warn',
      detail: `идёт подключение: ${telemetry.url}`,
    });
  } else {
    checks.push({
      id: 'link',
      label: 'Связь с ПК',
      status: 'error',
      detail: `нет соединения: ${telemetry.url}`,
    });
  }

  const network = networkCheck(input.network);
  if (network) checks.push(network);

  if (telemetry.gameId) {
    checks.push({
      id: 'game',
      label: 'Игра',
      status: 'ok',
      detail: `найдена: ${gameLabel(telemetry.gameId)}`,
    });
  } else if (telemetry.link === 'live') {
    checks.push({
      id: 'game',
      label: 'Игра',
      status: 'warn',
      detail: 'не найдена — запустите ACC / AC / AC Evo / AC Rally / AMS2 и зайдите в сессию',
    });
  } else {
    checks.push({
      id: 'game',
      label: 'Игра',
      status: 'no-data',
      detail: 'нет связи с ПК',
    });
  }

  if (telemetry.link !== 'live') {
    checks.push({
      id: 'sample',
      label: 'Замер телеметрии',
      status: 'no-data',
      detail: 'нет связи с ПК',
    });
  } else if (!sample) {
    checks.push({
      id: 'sample',
      label: 'Замер телеметрии',
      status: 'no-data',
      detail: telemetry.gameId
        ? 'игра найдена, но замеры не приходят (гараж, пауза или загрузка)'
        : 'игра не найдена — замеров нет',
    });
  } else {
    checks.push({
      id: 'sample',
      label: 'Замер телеметрии',
      status: 'ok',
      detail: 'живые данные приходят',
    });
  }

  checks.push(baseFields(hasSample ? sample : null));
  checks.push(
    wheelCheck('tyres', 'Температура шин', sample?.tyres, (value) => value > 0, hasSample),
  );
  checks.push(
    wheelCheck('pressure', 'Давление шин', sample?.pressure, (value) => value > 0, hasSample),
  );
  checks.push(
    wheelCheck(
      'brakes',
      'Температура тормозов',
      sample?.brakeTemp,
      (value) => value > 0 && value <= 1500,
      hasSample,
    ),
  );
  checks.push(
    wheelCheck('wear', 'Износ шин', sample?.wear, (value) => value >= 0 && value <= 1, hasSample),
  );
  checks.push(wheelCheck('camber', 'Развал колёс', sample?.camber, () => true, hasSample));
  checks.push(electronicsCheck(telemetry.electronics, hasSample));

  if (telemetry.pit) {
    checks.push({
      id: 'pit',
      label: 'Пит-стоп',
      status: 'ok',
      detail: 'состояние пита получено',
    });
  } else {
    checks.push({
      id: 'pit',
      label: 'Пит-стоп',
      status: 'no-data',
      detail: 'нет данных (сессия не загружена или игра не отдаёт)',
    });
  }

  if (sample?.lap) {
    checks.push({
      id: 'lap',
      label: 'Круг и позиция',
      status: 'ok',
      detail: `круг ${sample.lap.count ?? '—'}, позиция ${sample.lap.position > 0 ? sample.lap.position : '—'}`,
    });
  } else {
    checks.push({
      id: 'lap',
      label: 'Круг и позиция',
      status: 'no-data',
      detail: hasSample ? 'нет данных круга' : 'замер ещё не получен',
    });
  }

  if (Array.isArray(telemetry.rivals) && telemetry.rivals.length > 0) {
    checks.push({
      id: 'rivals',
      label: 'Соперники',
      status: 'ok',
      detail: `${telemetry.rivals.length} машин в Broadcasting`,
    });
  } else {
    checks.push({
      id: 'rivals',
      label: 'Соперники',
      status: 'no-data',
      detail: 'Broadcasting выключен или игра не поддерживает',
    });
  }

  checks.push(discoveryCheck(discovery));

  const errorCount = entries.filter((entry) => entry.level === 'error').length;
  if (lastError) {
    checks.push({
      id: 'errors',
      label: 'Критические ошибки',
      status: 'error',
      detail: `зафиксировано: ${errorCount}, последняя в ${formatDiagTime(lastError.at)}`,
    });
  } else if (errorCount > 0) {
    checks.push({
      id: 'errors',
      label: 'Критические ошибки',
      status: 'error',
      detail: `зафиксировано в журнале: ${errorCount}`,
    });
  } else {
    checks.push({
      id: 'errors',
      label: 'Критические ошибки',
      status: 'ok',
      detail: 'не зафиксированы',
    });
  }

  const counts: Record<DiagCheckStatus, number> = {
    ok: 0,
    warn: 0,
    'no-data': 0,
    error: 0,
  };
  for (const check of checks) counts[check.status] += 1;

  let severity: DiagSeverity;
  let title: string;
  let explanation: string;

  if (telemetry.link === 'offline') {
    severity = 'error';
    title = 'Нет связи с ПК';
    explanation =
      'Телефон не подключён к серверу телеметрии. Запустите SIMDASH-Server.exe на ПК, проверьте, что телефон и ПК в одной сети (Wi-Fi или USB-модем), и нажмите «Найти ПК» на экране подключения.';
  } else if (telemetry.link === 'connecting') {
    severity = 'warn';
    title = 'Идёт подключение к ПК';
    explanation = `Приложение подключается к ${telemetry.url}. Если подключение не завершается, проверьте SIMDASH-Server.exe на ПК, общую сеть (Wi-Fi или USB-модем) и порт 8088.`;
  } else if (!telemetry.gameId) {
    severity = 'warn';
    title = 'ПК на связи, игра не найдена';
    explanation =
      'Сервер телеметрии отвечает, но не видит страниц памяти игры. Запустите ACC, AC, AC Evo, AC Rally или AMS2 и зайдите в сессию.';
  } else if (!telemetry.sample) {
    severity = 'warn';
    title = 'ПК на связи, данных из игры нет';
    explanation = `Игра ${gameLabel(telemetry.gameId)} найдена, но живые замеры не приходят. Обычно так в гараже, на паузе или во время загрузки сессии.`;
  } else {
    severity = 'ok';
    title = 'Связь с ПК в норме';
    explanation = `Связь с ПК есть, телеметрия ${gameLabel(telemetry.gameId)} идёт.`;
    const missing = checks
      .filter((check) => check.status === 'no-data' && !OPTIONAL_CHECKS.has(check.id))
      .map((check) => check.label.toLowerCase());
    if (missing.length > 0) {
      explanation += ` Не все данные получены: ${missing.join(', ')}.`;
    }
  }

  return { severity, title, explanation, checks, counts };
}

function reportLine(status: DiagCheckStatus): string {
  return `[${STATUS_LABEL[status]}]`;
}

/**
 * Полный текст отчёта для файла `report-latest.txt` и системного «Поделиться».
 */
export function buildReport(input: DiagInput, generatedAt = Date.now()): string {
  const diagnosis = buildDiagnosis(input);
  const { telemetry, lastError, discovery, entries } = input;
  const tail = entries.slice(-50);
  const version = input.appVersion ?? APP_VERSION;
  const lines: string[] = [
    `${APP_NAME} ${version} — диагностический отчёт`,
    `Сформирован: ${formatDiagDateTime(generatedAt)}`,
    `Приложение: ${APP_NAME} ${version} · платформа: ${input.platform ?? 'неизвестна'}`,
    '',
    'СОСТОЯНИЕ СВЯЗИ',
    `Итог: ${diagnosis.title}`,
    `Пояснение: ${diagnosis.explanation}`,
    `Ссылка: ${telemetry.link}`,
    `Адрес сервера: ${telemetry.url}`,
    `Игра: ${gameLabel(telemetry.gameId)}`,
    `Автопоиск ПК: ${DISCOVERY_LABEL[discovery.status]}${discovery.detail ? ` — ${discovery.detail}` : ''}`,
    `Сеть телефона: ${
      input.network
        ? `${input.network.connected === false ? 'нет сети' : 'есть сеть'}, IP ${input.network.ip ?? 'не определён'}`
        : 'не проверялась'
    }`,
    `Последняя ошибка: ${
      lastError ? `${lastError.message} (${formatDiagTime(lastError.at)})` : 'нет'
    }`,
    '',
    `ЧТО РАБОТАЕТ / ЧТО НЕ РАБОТАЕТ (работает ${diagnosis.counts.ok}, нет данных ${diagnosis.counts['no-data']}, ошибок ${diagnosis.counts.error}, внимание ${diagnosis.counts.warn})`,
    ...diagnosis.checks.map(
      (check) => `${reportLine(check.status)} ${check.label}: ${check.detail}`,
    ),
    '',
    `ХВОСТ ЖУРНАЛА (последние ${tail.length} из ${entries.length})`,
  ];

  if (tail.length === 0) {
    lines.push('(журнал пуст)');
  } else {
    for (const entry of tail) {
      lines.push(`[${formatDiagTime(entry.at)}] ${levelLabel(entry.level)}: ${entry.message}`);
    }
  }

  return `${lines.join('\n')}\n`;
}
