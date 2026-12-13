import { as, makeUser, useDb } from './helpers';

const shift = (userId: number, startsAt: string, endsAt: string) => ({ userId, startsAt, endsAt });

describe('shift rules and overlap checks', () => {
  useDb();

  it('rejects a shift that overlaps an existing one for the same employee', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const first = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T09:00:00+05:30', '2026-12-01T17:00:00+05:30'));
    expect(first.status).toBe(201);

    const clash = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T16:00:00+05:30', '2026-12-01T20:00:00+05:30'));
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('SHIFT_OVERLAP');
  });

  it('allows back-to-back shifts (one ends exactly when the next starts)', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T09:00:00+05:30', '2026-12-01T17:00:00+05:30'));
    const next = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T17:00:00+05:30', '2026-12-01T22:00:00+05:30'));
    expect(next.status).toBe(201);
  });

  it('allows the same hours for different employees', async () => {
    const mgr = await makeUser('manager');
    const a = await makeUser('employee');
    const b = await makeUser('employee');
    const body = (id: number) => shift(id, '2026-12-01T09:00:00+05:30', '2026-12-01T17:00:00+05:30');
    expect((await as(mgr.token).post('/shifts').send(body(a.id))).status).toBe(201);
    expect((await as(mgr.token).post('/shifts').send(body(b.id))).status).toBe(201);
  });

  it('builds an overnight shift from a template and checks it against the next morning', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const tpl = await as(mgr.token).post('/shift-templates').send({ name: 'Night', startTime: '22:00', endTime: '06:00', breakMinutes: 45 });
    expect(tpl.status).toBe(201);
    expect(tpl.body.template.crossesMidnight).toBe(true);

    const night = await as(mgr.token).post('/shifts').send({ userId: emp.id, templateId: tpl.body.template.id, date: '2026-12-01' });
    expect(night.status).toBe(201);
    expect(night.body.shift.startsAt).toBe('2026-12-01T16:30:00.000Z'); // 22:00 IST
    expect(night.body.shift.endsAt).toBe('2026-12-02T00:30:00.000Z'); // 06:00 IST next day
    expect(night.body.shift.breakMinutes).toBe(45);

    const morning = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-02T05:00:00+05:30', '2026-12-02T09:00:00+05:30'));
    expect(morning.status).toBe(409);
  });

  it('validates input', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const backwards = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T17:00:00+05:30', '2026-12-01T09:00:00+05:30'));
    expect(backwards.status).toBe(400);
    expect((await as(mgr.token).post('/shifts').send({ userId: emp.id, templateId: 1, date: '2026-02-31' })).status).toBe(400);
    expect((await as(mgr.token).post('/shifts').send(shift(emp.id, 'tomorrow', 'later'))).status).toBe(400);
    expect((await as(mgr.token).post('/shifts').send({ userId: emp.id, templateId: 999, date: '2026-12-01' })).status).toBe(422);
    expect((await as(mgr.token).post('/shifts').send(shift(99999, '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z'))).status).toBe(422);
    const tooLong = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T00:00:00Z', '2026-12-01T20:00:00Z'));
    expect(tooLong.status).toBe(422);
  });

  it('only lets managers and admins create shifts', async () => {
    const emp = await makeUser('employee');
    const res = await as(emp.token).post('/shifts').send(shift(emp.id, '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z'));
    expect(res.status).toBe(403);
  });

  it('shows employees only their own shifts, and managers everyone filtered by date', async () => {
    const mgr = await makeUser('manager');
    const a = await makeUser('employee');
    const b = await makeUser('employee');
    await as(mgr.token).post('/shifts').send(shift(a.id, '2026-12-01T09:00:00+05:30', '2026-12-01T17:00:00+05:30'));
    await as(mgr.token).post('/shifts').send(shift(b.id, '2026-12-01T09:00:00+05:30', '2026-12-01T17:00:00+05:30'));
    await as(mgr.token).post('/shifts').send(shift(a.id, '2026-12-09T09:00:00+05:30', '2026-12-09T17:00:00+05:30'));

    const mine = await as(a.token).get('/shifts');
    expect(mine.body.shifts).toHaveLength(2);
    expect(mine.body.shifts.every((s: any) => s.userId === a.id)).toBe(true);
    expect((await as(a.token).get(`/shifts?userId=${b.id}`)).status).toBe(403);

    const week = await as(mgr.token).get('/shifts?from=2026-12-01&to=2026-12-07');
    expect(week.body.shifts).toHaveLength(2);
    const onlyB = await as(mgr.token).get(`/shifts?userId=${b.id}`);
    expect(onlyB.body.shifts).toHaveLength(1);
  });

  it('deletes a shift', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const created = await as(mgr.token).post('/shifts').send(shift(emp.id, '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z'));
    expect((await as(mgr.token).del(`/shifts/${created.body.shift.id}`)).status).toBe(204);
    expect((await as(mgr.token).del(`/shifts/${created.body.shift.id}`)).status).toBe(404);
  });
});
