export type Rating = 'must' | 'yes' | 'maybe' | 'no';

// ── Пакет фестивалю (статичні дані, src/festivals/*.json) ───────────────
export interface Day {
  id: string;
  /** Календарна дата у часовому поясі фестивалю, YYYY-MM-DD. */
  date: string;
  label: string;
  weekday: string;
}

/** stage — звичайна сцена; autograph — короткі слоти; fair — фонова активність. */
export type StageType = 'fair' | 'stage' | 'autograph';

export interface Stage {
  id: string;
  name: string;
  type: StageType;
}

/** Як вивести тривалість, коли джерело дає лише час початку. */
export interface DurationRules {
  /** Стеля, якщо до наступної події на сцені далеко. */
  capMin: number;
  /** Остання подія дня на сцені. */
  lastMin: number;
  /** Фіксована тривалість для типу сцени (наприклад, автограф-слоти). */
  fixedByStageType: Partial<Record<StageType, number>>;
}

export interface FestivalMeta {
  /** Стабільний ключ: під ним лежать плани й групи на сервері. */
  id: string;
  title: string;
  edition: string;
  city: string;
  venue: string;
  /** IANA-пояс, у якому записано всі часи програми. */
  timezone: string;
  sourceUrl: string;
  /** Коли програму востаннє звіряли з джерелом. */
  dataAsOf: string;
  official: boolean;
  dayStart: string;
  dayEnd: string;
  featuredLabel?: string;
  featuredTitle?: string;
  durations: DurationRules;
}

/** Подія програми так, як лежить у пакеті: end є лише у блоків. */
export interface RawEvent {
  id: string;
  dayId: string;
  stageId: string;
  start: string;
  end?: string;
  title: string;
  description?: string;
  speakers: string[];
  moderator?: string;
  isFeatured: boolean;
  isOnline: boolean;
  isPaid: boolean;
  /** Фоновий діапазон (ярмарок, бізнес-програма): не оцінюється. */
  isBlock: boolean;
  personSlugs: string[];
}

export interface Person {
  slug: string;
  name: string;
  photo?: string;
  books?: { title: string; cover: string }[];
}

export interface FestivalPack {
  meta: FestivalMeta;
  days: Day[];
  stages: Stage[];
  events: RawEvent[];
  people: Person[];
}

/** Подія з обчисленою тривалістю. */
export interface Event extends RawEvent {
  end: string;
  durationMin: number;
  startMin: number;
  endMin: number;
}

// ── План користувача ────────────────────────────────────────────────────
export type Ratings = Record<string, Rating>;
export type Notes = Record<string, string>;

/** Зріз плану для відображення (без службових міток часу). */
export interface PlanData {
  ratings: Ratings;
  notes: Notes;
}

// ── Групи ───────────────────────────────────────────────────────────────
export interface GroupRef {
  id: string;
  festivalId: string;
  name: string;
  ownerId: string;
}

export interface Member {
  id: string;
  name: string;
  isOwner: boolean;
  isMe: boolean;
  /** Чи дозволив учасник показувати свої оцінки групі. */
  shares: boolean;
  /** Скільки подій оцінено — видно завжди, зміст не розкриває. */
  rated: number;
  /** Оцінки; null, якщо учасник їх не відкрив. */
  ratings: Ratings | null;
}

export interface GroupDetail extends GroupRef {
  inviteCode: string;
  members: Member[];
}

/** Поріг «спільної події» групи. */
export type Threshold = 'all' | 'majority' | 'two' | 'any';

/** Чиї (відкриті) оцінки показувати поруч зі своїми. */
export type Visibility = 'mine' | 'all' | string[];

export const RATINGS: Rating[] = ['must', 'yes', 'maybe', 'no'];
export const RATING_WEIGHT: Record<Rating, number> = { must: 3, yes: 2, maybe: 1, no: 0 };
export const RATING_LABEL: Record<Rating, string> = {
  must: 'Маст-хев',
  yes: 'Так',
  maybe: 'Може',
  no: 'Ні',
};
export const isRating = (v: unknown): v is Rating =>
  typeof v === 'string' && (RATINGS as string[]).includes(v);
