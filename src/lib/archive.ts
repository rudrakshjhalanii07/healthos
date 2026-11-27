import { addDays, type DateKey, startOfWeek, weekDates, weekRangeLabel } from './dates';
import { addM, type Macros, subM, ZERO } from './macros';
import { buildModel } from './model';
import type { Data } from './store';

/** Past weeks shown in the archive (the week in progress is shown on top of these). */
export const ARCHIVE_WEEKS = 4;

export type HistoryDay = {
  date: DateKey;
  /**
   * `before` – earlier than the user's first day (never a miss),
   * `missed` – tracked day with nothing logged (counted at target, not as a miss),
   * `logged` – finished day with entries, `open` – today or later and still changing.
   */
  state: 'before' | 'missed' | 'logged' | 'open';
  target: Macros;
  eaten: Macros;
  /** eaten − target; only for `logged` days. */
  diff: Macros;
};

export type HistoryWeek = {
  start: DateKey;
  label: string;
  current: boolean;
  complete: boolean;
  /** Settings goal, the amount carried in, and their sum. */
  baseGoal: number;
  carryIn: number;
  goal: number;
  /** What this week hands to the next one (null until the week is over). */
  carryOut: number | null;
  /** The part of the miss beyond the cap that was let go. */
  forgiven: number;
  days: HistoryDay[];
  /** Sums over `logged` days only. */
  target: Macros;
  eaten: Macros;
  diff: Macros;
  loggedDays: number;
  missedDays: number;
};

export type History = {
  /** Oldest first, ending with the week in progress. */
  weeks: HistoryWeek[];
  /** Calories carried into the week starting `start` (0 when unknown, e.g. future weeks). */
  carryInFor: (start: DateKey) => number;
};

/** The first day the app has any record of for this user. */
export function trackingStart(data: Data): DateKey | null {
  const first = data.entries.reduce<DateKey | null>((m, e) => (m === null || e.date < m ? e.date : m), null);
  const cal = data.calibrationStart;
  if (first && cal) return first < cal ? first : cal;
  return first ?? cal;
}

const clamp = (n: number, lim: number) => Math.max(-lim, Math.min(lim, n));

/**
 * Walks week by week from the user's first tracked week, rolling each finished week's leftover
 * (budget − accounted) into the next, capped at `carryCapPct` of the weekly goal. Days before the
 * user's first day count as on-target, so joining mid-week never creates a miss.
 */
export function buildHistory(data: Data, today: DateKey): History {
  const startsOn = data.settings.weekStartsOn;
  const current = startOfWeek(today, startsOn);
  const tracked = trackingStart(data);
  if (!tracked) return { weeks: [], carryInFor: () => 0 };

  // One extra week back so the oldest week shown still gets its carry-in.
  const earliest = addDays(current, -7 * (ARCHIVE_WEEKS + 1));
  let cursor = startOfWeek(tracked, startsOn);
  if (cursor < earliest) cursor = earliest;

  const base = data.settings.weeklyGoal;
  const cap = Math.round((base * Math.max(0, data.settings.carryCapPct)) / 100);
  const weeks: HistoryWeek[] = [];
  const carries = new Map<DateKey, number>();
  let carry = 0;

  for (; cursor <= current; cursor = addDays(cursor, 7)) {
    const dates = weekDates(cursor);
    const model = buildModel(data, dates, today, carry);
    const { plan, macroPlan } = model;
    const complete = plan.days.every((d) => d.locked);

    const days: HistoryDay[] = plan.days.map((d) => {
      const dm = macroPlan[d.date];
      const row = { date: d.date, target: dm.target, eaten: dm.eaten };
      if (d.date < tracked) return { ...row, state: 'before', diff: ZERO };
      if (!d.locked) return { ...row, state: 'open', diff: ZERO };
      if (!d.logged) return { ...row, state: 'missed', diff: ZERO };
      return { ...row, state: 'logged', diff: subM(dm.eaten, dm.target) };
    });
    const logged = days.filter((d) => d.state === 'logged');
    const sum = (f: (d: HistoryDay) => Macros) => logged.reduce((s, d) => addM(s, f(d)), ZERO);

    const left = plan.goal - plan.accounted;
    const carryOut = complete ? clamp(left, cap) : null;
    weeks.push({
      start: cursor,
      label: weekRangeLabel(cursor),
      current: cursor === current,
      complete,
      baseGoal: base,
      carryIn: carry,
      goal: plan.goal,
      carryOut,
      forgiven: carryOut === null ? 0 : left - carryOut,
      days,
      target: sum((d) => d.target),
      eaten: sum((d) => d.eaten),
      diff: sum((d) => d.diff),
      loggedDays: logged.length,
      missedDays: days.filter((d) => d.state === 'missed').length,
    });
    carries.set(cursor, carry);
    carry = carryOut ?? 0;
  }

  return { weeks, carryInFor: (start) => carries.get(start) ?? 0 };
}
