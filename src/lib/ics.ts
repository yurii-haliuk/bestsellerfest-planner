import type { Event, Notes } from '../types';
import { zonedToUtc } from './clock';
import type { Program } from './program';

const esc = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** RFC 5545: рядок не довший за 75 октетів; UTF-8-символи не розриваємо. */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // продовження починається з пробілу
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/**
 * Календар (.ics) із подій програми. Час переводиться в UTC з поясу фестивалю,
 * тож календар на телефоні покаже його правильно в будь-якому поясі.
 */
export function buildIcs(
  p: Program,
  events: Event[],
  opts: { notes?: Notes; reminderMin?: number; now?: Date } = {},
): string {
  const dayById = new Map(p.days.map((d) => [d.id, d]));
  const dtstamp = stamp(opts.now ?? new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//fest-planner//${p.meta.id}//UK`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(`${p.meta.title} ${p.meta.edition}`)}`,
  ];
  const sorted = [...events].sort(
    (a, b) =>
      dayById.get(a.dayId)!.date.localeCompare(dayById.get(b.dayId)!.date) ||
      a.startMin - b.startMin,
  );
  for (const e of sorted) {
    const date = dayById.get(e.dayId)!.date;
    const stage = p.stageById.get(e.stageId)?.name ?? '';
    const desc: string[] = [];
    if (e.description) desc.push(e.description);
    if (e.speakers.length) desc.push(`Учасники: ${e.speakers.join(', ')}`);
    if (e.moderator) desc.push(`Модерація: ${e.moderator}`);
    if (e.isOnline) desc.push('Зустріч онлайн');
    if (e.isPaid) desc.push('Вхід за окремим квитком');
    const note = opts.notes?.[e.id];
    if (note) desc.push(`Нотатка: ${note}`);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@${p.meta.id}.fest-planner`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp(zonedToUtc(date, e.startMin, p.meta.timezone))}`,
      `DTEND:${stamp(zonedToUtc(date, e.endMin, p.meta.timezone))}`,
      `SUMMARY:${esc(e.title)}`,
      `LOCATION:${esc([stage, p.meta.venue, p.meta.city].filter(Boolean).join(', '))}`,
    );
    if (desc.length) lines.push(`DESCRIPTION:${esc(desc.join('\n'))}`);
    if (opts.reminderMin && opts.reminderMin > 0)
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${esc(e.title)}`,
        `TRIGGER:-PT${opts.reminderMin}M`,
        'END:VALARM',
      );
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
