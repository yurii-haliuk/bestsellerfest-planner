import programJson from './data/program.json';
import { loadProgram } from './lib/schedule';
import type { Day, Event, ProgramData, Stage } from './types';

const data = programJson as unknown as ProgramData;

export const DAYS: Day[] = data.days as Day[];
export const STAGES: Stage[] = data.stages;
export const { events: EVENTS, byId: EVENT_BY_ID } = loadProgram(data);

export const RATABLE_EVENTS: Event[] = EVENTS.filter((e) => !e.isBlock);
export const RATABLE_TOTAL = RATABLE_EVENTS.length;

export const STAGE_BY_ID = new Map(STAGES.map((s) => [s.id, s]));

export function eventsOfDay(dayId: string): Event[] {
  return EVENTS.filter((e) => e.dayId === dayId);
}

export function dayLabel(dayId: string): string {
  const d = DAYS.find((x) => x.id === dayId);
  return d ? `${d.label}, ${d.weekday}` : dayId;
}
