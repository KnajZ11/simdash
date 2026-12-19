/**
 * Время в том виде, как его пишут гонщики: «1:45.3», «1:45», «1,75».
 * Возвращаются минуты — экран сам переводит их в секунды.
 */
export function parseMinutes(raw: string): number | null {
  const text = raw.trim().replace(/\s+/g, '');
  if (text === '') return null;

  if (text.includes(':')) {
    const parts = text.split(':');
    if (parts.length !== 2) return null;

    const [minutesPart, secondsPart] = parts;
    const minutes = minutesPart === '' ? 0 : Number(minutesPart.replace(',', '.'));
    const seconds = Number(secondsPart.replace(',', '.'));

    if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
    if (minutes < 0 || seconds < 0 || seconds >= 60) return null;

    return minutes + seconds / 60;
  }

  const minutes = Number(text.replace(',', '.'));
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  return minutes;
}
