const PRAGUE = 'Europe/Prague';

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: PRAGUE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function pragueWallClockAsUtc(ms: number): number {
  const p = Object.fromEntries(partsFormat.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

export function pragueHour(ms: number): number {
  return new Date(pragueWallClockAsUtc(ms)).getUTCHours();
}

/** IS prints Prague local time, the server runs in UTC. "2026-12-16T15:00" -> epoch ms */
export function pragueIsoToMs(iso: string | null): number | null {
  if (!iso) return null;
  const wall = Date.parse(`${iso}:00Z`);
  if (Number.isNaN(wall)) return null;
  const minute = Math.floor(wall / 60_000) * 60_000;
  let guess = minute - (pragueWallClockAsUtc(minute) - minute);
  guess = minute - (pragueWallClockAsUtc(guess) - guess);
  return guess;
}
