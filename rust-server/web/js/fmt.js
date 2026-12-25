export const EMPTY = '—';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isNum(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function fmtNum(value, digits = 1) {
  if (!isNum(value)) return EMPTY;
  return value.toFixed(digits);
}

export function fmtInt(value) {
  if (!isNum(value)) return EMPTY;
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function fmtLap(ms) {
  if (!isNum(ms) || ms <= 0 || ms > 3_600_000) return EMPTY;
  const total = Math.round(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const rest = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(rest).padStart(3, '0')}`;
}

export function fmtDelta(ms) {
  if (!isNum(ms)) return EMPTY;
  const seconds = ms / 1000;
  const sign = seconds < 0 ? '-' : '+';
  return `${sign}${Math.abs(seconds).toFixed(2)}`;
}

export function fmtGap(ms) {
  if (!isNum(ms) || ms <= 0) return EMPTY;
  return `${(ms / 1000).toFixed(1)} с`;
}

export function fmtSteer(degrees) {
  if (!isNum(degrees)) return EMPTY;
  const value = Math.round(degrees);
  return value > 0 ? `+${value}°` : `${value}°`;
}

export function fmtFuel(value) {
  if (!isNum(value)) return EMPTY;
  return `${value.toFixed(1)} л`;
}

export function fmtTime(ts) {
  if (!isNum(ts)) return EMPTY;
  const d = new Date(ts);
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function tyreClass(temp) {
  if (!isNum(temp) || temp <= 0) return '';
  if (temp < 70) return 'cold';
  if (temp > 90) return 'hot';
  return 'ok';
}

export function validBadge(valid) {
  if (valid === true) return '<span class="badge ok">зачтён</span>';
  if (valid === false) return '<span class="badge bad">срез</span>';
  return '<span class="badge">без отметки</span>';
}

const GAME_TITLES = {
  acc: 'ACC',
  ac: 'AC',
  acevo: 'AC Evo',
  acrally: 'AC Rally',
  ams2: 'AMS2',
  fake: 'демо',
};

export function gameLabel(game) {
  if (!game) return EMPTY;
  return GAME_TITLES[game] ?? game;
}

export function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}
