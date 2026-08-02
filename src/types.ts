export type Rating = 'must' | 'yes' | 'maybe' | 'no';
export type ProfileId = 'yura' | 'dima';
export type DayId = 'd1' | 'd2' | 'd3';

export interface Day {
  id: DayId;
  date: string;
  label: string;
  weekday: string;
}

export type StageType = 'fair' | 'stage' | 'autograph';

export interface Stage {
  id: string;
  name: string;
  type: StageType;
}

/** Подія так, як лежить у program.json: end є лише у блоків. */
export interface RawEvent {
  id: string;
  dayId: DayId;
  stageId: string;
  start: string;
  end?: string;
  title: string;
  description?: string;
  speakers: string[];
  moderator?: string;
  isTop20: boolean;
  isOnline: boolean;
  isPaid: boolean;
  isBlock: boolean;
  authorSlugs: string[];
}

/** Подія з обчисленою тривалістю (правило 2.4). */
export interface Event extends RawEvent {
  end: string;
  durationMin: number;
  startMin: number;
  endMin: number;
}

export interface ProgramData {
  days: Day[];
  stages: Stage[];
  events: RawEvent[];
}

export interface Top20Author {
  slug: string;
  name: string;
  photo: string;
  books: { title: string; cover: string }[];
  eventIds: string[];
}

export type Ratings = Record<string, Rating>;
export type Notes = Record<string, string>;

export type Agreement = 'agreed' | 'soft' | 'conflict' | 'pending';

export const RATING_WEIGHT: Record<Rating, number> = { must: 3, yes: 2, maybe: 1, no: 0 };
export const RATING_LABEL: Record<Rating, string> = {
  must: 'Маст-хев',
  yes: 'Так',
  maybe: 'Може',
  no: 'Ні',
};
export const PROFILE_LABEL: Record<ProfileId, string> = { yura: 'Юра', dima: 'Діма' };
