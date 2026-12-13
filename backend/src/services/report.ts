import { db } from '../db/knex';
import { localDate, monthRange, weekStartOf } from '../lib/time';
import { calcOvertime, workedMinutes } from './overtime';
import { getActiveRule } from './rules';

export type DayStatus = 'present' | 'open' | 'absent' | 'scheduled';

export interface DayRow {
  date: string;
  status: DayStatus;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  firstClockIn: Date | null;
  lastClockOut: Date | null;
  lateMin: number;
  workedMin: number;
  regularMin: number;
  overtimeMin: number;
}

export interface EmployeeReport {
  userId: number;
  name: string;
  totals: {
    workedMin: number;
    regularMin: number;
    overtimeMin: number;
    daysPresent: number;
    daysAbsent: number;
    lateMin: number;
  };
  days: DayRow[];
}

/**
 * Month report per employee.
 *
 * Assumptions (also in the README):
 *  - A day belongs to the local date of the clock-in, so an overnight shift
 *    counts toward the day it started.
 *  - Weekly overtime needs the whole ISO week, so records are loaded from the
 *    Monday on or before the 1st; only days inside the month are reported.
 *  - Open records (still clocked in) are listed but add no worked time.
 *  - A day with a past shift and no attendance is "absent".
 */
export async function buildMonthlyReport(month: string, opts: { userId?: number; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const { start, end } = monthRange(month);
  const rule = await getActiveRule();

  const recordsQ = db('attendance_records as a')
    .join('users as u', 'u.id', 'a.user_id')
    .leftJoin('shifts as s', 's.id', 'a.shift_id')
    .where('a.clock_in', '>=', weekStartOf(start))
    .andWhere('a.clock_in', '<', end)
    .select('a.user_id', 'u.name', 'a.clock_in', 'a.clock_out', 's.break_minutes')
    .orderBy('a.clock_in');
  const shiftsQ = db('shifts as s')
    .join('users as u', 'u.id', 's.user_id')
    .where('s.starts_at', '>=', start)
    .andWhere('s.starts_at', '<', end)
    .select('s.user_id', 'u.name', 's.starts_at', 's.ends_at')
    .orderBy('s.starts_at');
  if (opts.userId) {
    recordsQ.where('a.user_id', opts.userId);
    shiftsQ.where('s.user_id', opts.userId);
  }
  const [records, shifts] = await Promise.all([recordsQ, shiftsQ]);

  const byUser = new Map<number, { name: string; records: any[]; shifts: any[] }>();
  const bucket = (id: number, name: string) => {
    if (!byUser.has(id)) byUser.set(id, { name, records: [], shifts: [] });
    return byUser.get(id)!;
  };
  records.forEach((r: any) => bucket(r.user_id, r.name).records.push(r));
  shifts.forEach((s: any) => bucket(s.user_id, s.name).shifts.push(s));

  const employees: EmployeeReport[] = [...byUser.entries()]
    .sort(([ai, a], [bi, b]) => a.name.localeCompare(b.name) || ai - bi)
    .map(([userId, u]) => {
      const workedByDate = new Map<string, number>();
      for (const r of u.records) {
        if (!r.clock_out) continue;
        const date = localDate(r.clock_in);
        const mins = workedMinutes(r.clock_in, r.clock_out, r.break_minutes ?? 0);
        workedByDate.set(date, (workedByDate.get(date) ?? 0) + mins);
      }
      const overtime = new Map(
        calcOvertime(
          [...workedByDate].map(([date, workedMin]) => ({ date, workedMin })),
          rule,
        ).map((d) => [d.date, d]),
      );

      const dates = new Set<string>();
      u.records.forEach((r) => dates.add(localDate(r.clock_in)));
      u.shifts.forEach((s) => dates.add(localDate(s.starts_at)));

      const days: DayRow[] = [...dates]
        .filter((d) => d.startsWith(month))
        .sort()
        .map((date) => {
          const recs = u.records.filter((r) => localDate(r.clock_in) === date);
          const shs = u.shifts.filter((s) => localDate(s.starts_at) === date);
          const ot = overtime.get(date);

          let status: DayStatus;
          if (recs.length) status = recs.some((r) => !r.clock_out) ? 'open' : 'present';
          else status = shs.some((s) => s.ends_at <= now) ? 'absent' : 'scheduled';

          const firstIn: Date | null = recs[0]?.clock_in ?? null;
          const closed = recs.filter((r) => r.clock_out);
          const lastOut: Date | null = closed.length ? closed[closed.length - 1].clock_out : null;
          const lateMin =
            firstIn && shs[0]
              ? Math.max(0, Math.floor((firstIn.getTime() - shs[0].starts_at.getTime()) / 60000))
              : 0;

          return {
            date,
            status,
            scheduledStart: shs[0]?.starts_at ?? null,
            scheduledEnd: shs[shs.length - 1]?.ends_at ?? null,
            firstClockIn: firstIn,
            lastClockOut: lastOut,
            lateMin,
            workedMin: ot?.workedMin ?? 0,
            regularMin: ot?.regularMin ?? 0,
            overtimeMin: ot?.overtimeMin ?? 0,
          };
        });

      const sum = (f: (d: DayRow) => number) => days.reduce((n, d) => n + f(d), 0);
      return {
        userId,
        name: u.name,
        totals: {
          workedMin: sum((d) => d.workedMin),
          regularMin: sum((d) => d.regularMin),
          overtimeMin: sum((d) => d.overtimeMin),
          daysPresent: days.filter((d) => d.status === 'present' || d.status === 'open').length,
          daysAbsent: days.filter((d) => d.status === 'absent').length,
          lateMin: sum((d) => d.lateMin),
        },
        days,
      };
    });

  return { month, rule, employees };
}
