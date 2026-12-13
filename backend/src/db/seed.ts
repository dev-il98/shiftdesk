/**
 * Demo data: 1 admin, 1 manager, 5 employees, 3 shift templates and all of
 * November 2026 for the employees, including overtime, a late day, an absence,
 * overnight shifts and one deliberately rejected overlap.
 *
 * Every demo account's password is "Passw0rd!". Never run this in production.
 */
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import { config } from '../config';
import { db } from './knex';
import { buildShiftTimes } from '../lib/time';

const PASSWORD = 'Passw0rd!';
const MONTH_START = '2026-11-01';

const at = (date: string, hhmm: string) =>
  DateTime.fromISO(`${date}T${hhmm}`, { zone: config.timezone }).toJSDate();

type Day = { date: string; dow: number }; // dow: 1 = Monday ... 7 = Sunday

function daysOfMonth(): Day[] {
  const start = DateTime.fromISO(MONTH_START, { zone: config.timezone });
  const days: Day[] = [];
  for (let d = start; d.month === start.month; d = d.plus({ days: 1 })) {
    days.push({ date: d.toISODate()!, dow: d.weekday });
  }
  return days;
}
const nextDay = (date: string) => DateTime.fromISO(date, { zone: config.timezone }).plus({ days: 1 }).toISODate()!;

async function main() {
  if (config.env === 'production') throw new Error('Refusing to seed demo data in production');

  await db.raw('TRUNCATE users, shift_templates RESTART IDENTITY CASCADE');
  const hash = await bcrypt.hash(PASSWORD, config.bcryptRounds);

  const people = [
    { name: 'Asha Admin', email: 'admin@shiftdesk.test', role: 'admin' },
    { name: 'Priya Manager', email: 'manager@shiftdesk.test', role: 'manager' },
    { name: 'Aarav Mehta', email: 'aarav@shiftdesk.test', role: 'employee' },
    { name: 'Isha Patel', email: 'isha@shiftdesk.test', role: 'employee' },
    { name: 'Rohan Desai', email: 'rohan@shiftdesk.test', role: 'employee' },
    { name: 'Meera Shah', email: 'meera@shiftdesk.test', role: 'employee' },
    { name: 'Kabir Joshi', email: 'kabir@shiftdesk.test', role: 'employee' },
  ];
  const users = await db('users')
    .insert(people.map((p) => ({ ...p, password_hash: hash })))
    .returning(['id', 'email']);
  const id = (email: string) => users.find((u: any) => u.email === email)!.id as number;

  const tpl = await db('shift_templates')
    .insert([
      { name: 'Morning', start_time: '09:00', end_time: '17:00', break_minutes: 30 },
      { name: 'Evening', start_time: '14:00', end_time: '22:00', break_minutes: 30 },
      { name: 'Night', start_time: '22:00', end_time: '06:00', break_minutes: 45 },
    ])
    .returning('*');
  const t = (name: string) => tpl.find((x: any) => x.name === name)!;

  const days = daysOfMonth();
  const weekdays = days.filter((d) => d.dow <= 5);

  /** Insert a shift (from a template) and the matching attendance record. */
  async function work(
    userId: number,
    template: any,
    date: string,
    clockIn: Date | null,
    clockOut: Date | null,
  ) {
    const { startsAt, endsAt } = buildShiftTimes(date, template.start_time, template.end_time);
    const [shift] = await db('shifts')
      .insert({
        user_id: userId,
        template_id: template.id,
        starts_at: startsAt,
        ends_at: endsAt,
        break_minutes: template.break_minutes,
      })
      .returning('id');
    if (clockIn && clockOut) {
      await db('attendance_records').insert({ user_id: userId, shift_id: shift.id, clock_in: clockIn, clock_out: clockOut });
    }
  }

  // Aarav: Morning. Stays late (09:00-18:30) on Tuesdays and Thursdays -> 60 min daily overtime.
  for (const d of weekdays) {
    const late = d.dow === 2 || d.dow === 4;
    await work(id('aarav@shiftdesk.test'), t('Morning'), d.date, at(d.date, '09:00'), at(d.date, late ? '18:30' : '17:30'));
  }

  // Isha: Morning, exactly 8h worked Mon-Fri, plus two Saturday shifts -> weekly overtime.
  for (const d of weekdays) {
    await work(id('isha@shiftdesk.test'), t('Morning'), d.date, at(d.date, '09:00'), at(d.date, '17:30'));
  }
  for (const date of ['2026-11-07', '2026-11-21']) {
    const [shift] = await db('shifts')
      .insert({
        user_id: id('isha@shiftdesk.test'),
        starts_at: at(date, '10:00'),
        ends_at: at(date, '14:30'),
        break_minutes: 30,
      })
      .returning('id');
    await db('attendance_records').insert({
      user_id: id('isha@shiftdesk.test'),
      shift_id: shift.id,
      clock_in: at(date, '10:00'),
      clock_out: at(date, '14:30'),
    });
  }

  // Rohan: Night shifts Mon-Thu that cross midnight. One runs an hour over.
  for (const d of weekdays.filter((x) => x.dow <= 4)) {
    const over = d.date === '2026-11-18';
    await work(
      id('rohan@shiftdesk.test'),
      t('Night'),
      d.date,
      at(d.date, '21:55'),
      at(nextDay(d.date), over ? '07:00' : '06:05'),
    );
  }

  // Meera: Evening. Absent on the 11th, 25 minutes late on the 18th.
  for (const d of weekdays) {
    if (d.date === '2026-11-11') {
      await work(id('meera@shiftdesk.test'), t('Evening'), d.date, null, null);
      continue;
    }
    const lateIn = d.date === '2026-11-18' ? '14:25' : '14:00';
    await work(id('meera@shiftdesk.test'), t('Evening'), d.date, at(d.date, lateIn), at(d.date, '22:30'));
  }

  // Kabir: Morning, 8h worked on the dot every day (right at the threshold -> no overtime).
  for (const d of weekdays) {
    await work(id('kabir@shiftdesk.test'), t('Morning'), d.date, at(d.date, '09:00'), at(d.date, '17:30'));
  }

  // The deliberate overlap: Aarav already works 09:00-17:00 on 3 Nov, so this must be refused.
  try {
    await db('shifts').insert({
      user_id: id('aarav@shiftdesk.test'),
      starts_at: at('2026-11-03', '16:00'),
      ends_at: at('2026-11-03', '20:00'),
      break_minutes: 0,
    });
    throw new Error('Expected the overlapping shift to be rejected, but it was inserted');
  } catch (err: any) {
    if (err.code !== '23P01') throw err;
    console.log(`Overlap attempt rejected by the database (${err.constraint}) - as intended.`);
  }

  const counts = await Promise.all(
    ['users', 'shift_templates', 'shifts', 'attendance_records'].map(async (tbl) => {
      const [{ count }] = await db(tbl).count();
      return `${tbl}: ${count}`;
    }),
  );
  console.log(`Seeded ${counts.join(', ')}`);
  console.log(`Log in as manager@shiftdesk.test or aarav@shiftdesk.test with password "${PASSWORD}".`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
