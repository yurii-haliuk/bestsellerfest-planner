/** «1 подія», «3 події», «5 подій», «11 подій», «21 подія». */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = Math.abs(n) % 10;
  const dd = Math.abs(n) % 100;
  const word = d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
  return `${n} ${word}`;
}

/** «2026-08-09» → «9 серпня 2026». */
export function humanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const text = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
  return `${text} ${y}`;
}
