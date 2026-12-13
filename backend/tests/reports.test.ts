import { as, makeUser, useDb } from './helpers';

const ist = (date: string, time: string) => `${date}T${time}:00+05:30`;

/** Mon 30 Nov - Fri 4 Dec at 9h each (09:00-18:00, no break) plus Sat 5 Dec 4h. */
async function seedWeek(mgrToken: string, userId: number) {
  const days: [string, string, string][] = [
    ['2026-11-30', '09:00', '18:00'],
    ['2026-12-01', '09:00', '18:00'],
    ['2026-12-02', '09:00', '18:00'],
    ['2026-12-03', '09:00', '18:00'],
    ['2026-12-04', '09:00', '18:00'],
    ['2026-12-05', '09:00', '13:00'],
  ];
  for (const [date, from, to] of days) {
    const res = await as(mgrToken).post('/attendance/manual').send({ userId, clockIn: ist(date, from), clockOut: ist(date, to) });
    expect(res.status).toBe(201);
  }
}

describe('overtime report', () => {
  useDb();

  it('applies daily then weekly overtime, including a week that spans two months', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee', { name: 'Test Employee' });
    await seedWeek(mgr.token, emp.id);

    // December: Tue-Fri have 60 min daily OT each. Saturday is entirely weekly OT because
    // Mon(30 Nov)-Fri already add up to 40h regular - which only works if November's Monday counts.
    const dec = await as(mgr.token).get('/reports/overtime?month=2026-12');
    expect(dec.status).toBe(200);
    const [e] = dec.body.employees;
    expect(e.name).toBe('Test Employee');
    expect(e.totals).toMatchObject({ workedMin: 4 * 540 + 240, regularMin: 4 * 480, overtimeMin: 4 * 60 + 240, daysPresent: 5 });
    const sat = e.days.find((d: any) => d.date === '2026-12-05');
    expect(sat).toMatchObject({ regularMin: 0, overtimeMin: 240 });

    const nov = await as(mgr.token).get('/reports/overtime?month=2026-11');
    expect(nov.body.employees[0].totals).toMatchObject({ workedMin: 540, regularMin: 480, overtimeMin: 60 });
    expect(dec.body.rule).toMatchObject({ dailyThresholdMin: 480, weeklyThresholdMin: 2400, multiplier: 1.5 });
  });

  it('deducts the shift break from worked time', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const shift = await as(mgr.token).post('/shifts').send({ userId: emp.id, startsAt: ist('2026-12-01', '09:00'), endsAt: ist('2026-12-01', '17:00'), breakMinutes: 30 });
    await as(mgr.token).post('/attendance/manual').send({ userId: emp.id, shiftId: shift.body.shift.id, clockIn: ist('2026-12-01', '09:00'), clockOut: ist('2026-12-01', '17:30') });
    const rep = await as(mgr.token).get('/reports/overtime?month=2026-12');
    expect(rep.body.employees[0].days[0]).toMatchObject({ workedMin: 480, overtimeMin: 0, status: 'present' });
  });

  it('attributes an overnight shift to the day it started', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    await as(mgr.token).post('/attendance/manual').send({ userId: emp.id, clockIn: ist('2026-12-01', '22:00'), clockOut: ist('2026-12-02', '06:00') });
    const rep = await as(mgr.token).get('/reports/overtime?month=2026-12');
    const { days } = rep.body.employees[0];
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ date: '2026-12-01', workedMin: 480, overtimeMin: 0 });
  });

  it('marks a past shift with no attendance as absent and reports lateness', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    await as(mgr.token).post('/shifts').send({ userId: emp.id, startsAt: ist('2020-03-02', '09:00'), endsAt: ist('2020-03-02', '17:00') });
    const lateShift = await as(mgr.token).post('/shifts').send({ userId: emp.id, startsAt: ist('2020-03-03', '09:00'), endsAt: ist('2020-03-03', '17:00') });
    await as(mgr.token).post('/attendance/manual').send({ userId: emp.id, shiftId: lateShift.body.shift.id, clockIn: ist('2020-03-03', '09:20'), clockOut: ist('2020-03-03', '17:00') });

    const rep = await as(mgr.token).get('/reports/overtime?month=2020-03');
    const [absent, late] = rep.body.employees[0].days;
    expect(absent).toMatchObject({ date: '2020-03-02', status: 'absent', workedMin: 0 });
    expect(late).toMatchObject({ date: '2020-03-03', status: 'present', lateMin: 20 });
    expect(rep.body.employees[0].totals).toMatchObject({ daysAbsent: 1, daysPresent: 1, lateMin: 20 });
  });

  it('validates the month and scopes employees to their own data', async () => {
    const mgr = await makeUser('manager');
    const a = await makeUser('employee', { name: 'Alice' });
    const b = await makeUser('employee', { name: 'Bob' });
    await as(mgr.token).post('/attendance/manual').send({ userId: a.id, clockIn: ist('2026-12-01', '09:00'), clockOut: ist('2026-12-01', '17:00') });
    await as(mgr.token).post('/attendance/manual').send({ userId: b.id, clockIn: ist('2026-12-01', '09:00'), clockOut: ist('2026-12-01', '17:00') });

    expect((await as(mgr.token).get('/reports/overtime?month=2026-13')).status).toBe(400);
    expect((await as(mgr.token).get('/reports/overtime')).status).toBe(400);

    const mine = await as(a.token).get('/reports/overtime?month=2026-12');
    expect(mine.body.employees.map((e: any) => e.name)).toEqual(['Alice']);
    expect((await as(a.token).get(`/reports/overtime?month=2026-12&userId=${b.id}`)).status).toBe(403);
    expect((await as(mgr.token).get('/reports/overtime?month=2026-12')).body.employees).toHaveLength(2);
  });
});

describe('monthly attendance CSV export', () => {
  useDb();

  it('returns a CSV with the expected header and one row per employee-day', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee', { name: 'Test Employee' });
    await seedWeek(mgr.token, emp.id);

    const res = await as(mgr.token).get('/reports/attendance.csv?month=2026-12');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toContain('attendance-2026-12.csv');

    const lines = res.text.trim().split('\r\n');
    expect(lines[0]).toBe(
      'employee_id,employee_name,date,status,scheduled_start,scheduled_end,clock_in,clock_out,late_minutes,worked_minutes,regular_minutes,overtime_minutes',
    );
    expect(lines).toHaveLength(1 + 5); // 1-5 December; 30 Nov belongs to the November export
    expect(lines[5]).toBe(
      `${emp.id},Test Employee,2026-12-05,present,,,2026-12-05T09:00:00+05:30,2026-12-05T13:00:00+05:30,0,240,0,240`,
    );
  });

  it('escapes formula-like names and commas', async () => {
    const mgr = await makeUser('manager');
    const evil = await makeUser('employee', { name: '=HYPERLINK("http://evil.test")' });
    const comma = await makeUser('employee', { name: 'Doe, Jane' });
    for (const u of [evil, comma]) {
      await as(mgr.token).post('/attendance/manual').send({ userId: u.id, clockIn: ist('2026-12-01', '09:00'), clockOut: ist('2026-12-01', '17:00') });
    }
    const res = await as(mgr.token).get('/reports/attendance.csv?month=2026-12');
    expect(res.text).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
    expect(res.text).toContain('"Doe, Jane"');
  });

  it('requires a valid month and only exports an employee\'s own rows', async () => {
    const mgr = await makeUser('manager');
    const a = await makeUser('employee', { name: 'Alice' });
    const b = await makeUser('employee', { name: 'Bob' });
    for (const u of [a, b]) {
      await as(mgr.token).post('/attendance/manual').send({ userId: u.id, clockIn: ist('2026-12-01', '09:00'), clockOut: ist('2026-12-01', '17:00') });
    }
    expect((await as(a.token).get('/reports/attendance.csv?month=bad')).status).toBe(400);
    const mine = await as(a.token).get('/reports/attendance.csv?month=2026-12');
    expect(mine.text).toContain('Alice');
    expect(mine.text).not.toContain('Bob');
  });
});

describe('overtime rule configuration', () => {
  useDb();

  it('lets an admin publish a new rule that changes the calculation', async () => {
    const admin = await makeUser('admin');
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    await as(mgr.token).post('/attendance/manual').send({ userId: emp.id, clockIn: ist('2026-12-01', '09:00'), clockOut: ist('2026-12-01', '17:00') });

    expect((await as(mgr.token).put('/overtime-rules/active').send({ name: 'x', dailyThresholdMin: 360, weeklyThresholdMin: 2400 })).status).toBe(403);
    const put = await as(admin.token).put('/overtime-rules/active').send({ name: '6h day', dailyThresholdMin: 360, weeklyThresholdMin: 2400, multiplier: 2 });
    expect(put.status).toBe(200);
    expect((await as(mgr.token).get('/overtime-rules/active')).body.rule).toMatchObject({ dailyThresholdMin: 360, multiplier: 2 });

    const rep = await as(mgr.token).get('/reports/overtime?month=2026-12');
    expect(rep.body.employees[0].totals).toMatchObject({ workedMin: 480, regularMin: 360, overtimeMin: 120 });
  });
});
