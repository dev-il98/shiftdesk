import { DateTime } from 'luxon';

export interface OvertimeRule {
  dailyThresholdMin: number;
  weeklyThresholdMin: number;
  multiplier: number;
}

export interface DayWork {
  /** Calendar date, YYYY-MM-DD */
  date: string;
  workedMin: number;
}

export interface DayResult extends DayWork {
  regularMin: number;
  overtimeMin: number;
}

/** Elapsed minutes between clock in/out minus the unpaid break; never negative. */
export function workedMinutes(clockIn: Date, clockOut: Date, breakMinutes = 0): number {
  const elapsed = Math.floor((clockOut.getTime() - clockIn.getTime()) / 60000);
  return Math.max(0, elapsed - breakMinutes);
}

function isoWeekKey(date: string): string {
  const d = DateTime.fromISO(date);
  return `${d.weekYear}-W${String(d.weekNumber).padStart(2, '0')}`;
}

/**
 * Daily overtime first, then weekly overtime on what's left.
 *
 *  1. Minutes beyond the daily threshold are overtime.
 *  2. The remaining "regular" minutes accumulate through the ISO week
 *     (Mon-Sun). Once they pass the weekly threshold, the excess is overtime.
 *
 * Weekly overtime only counts regular minutes, so a minute is never counted as
 * overtime twice. Multiple entries for the same date are merged first.
 */
export function calcOvertime(days: DayWork[], rule: OvertimeRule): DayResult[] {
  const merged = new Map<string, number>();
  for (const d of days) merged.set(d.date, (merged.get(d.date) ?? 0) + d.workedMin);

  let currentWeek = '';
  let weeklyRegular = 0;

  return [...merged.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, workedMin]) => {
      const week = isoWeekKey(date);
      if (week !== currentWeek) {
        currentWeek = week;
        weeklyRegular = 0;
      }
      const dailyOT = Math.max(0, workedMin - rule.dailyThresholdMin);
      const regular = workedMin - dailyOT;
      const weeklyOT = Math.max(0, Math.min(regular, weeklyRegular + regular - rule.weeklyThresholdMin));
      weeklyRegular += regular;
      return { date, workedMin, regularMin: regular - weeklyOT, overtimeMin: dailyOT + weeklyOT };
    });
}
