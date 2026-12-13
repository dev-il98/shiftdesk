import { as, makeUser, useDb } from './helpers';

describe('attendance', () => {
  useDb();

  it('clocks in and out, and refuses duplicates', async () => {
    const emp = await makeUser('employee');
    const inRes = await as(emp.token).post('/attendance/clock-in');
    expect(inRes.status).toBe(201);
    expect(inRes.body.record.clockOut).toBeNull();

    const again = await as(emp.token).post('/attendance/clock-in');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_CLOCKED_IN');

    const outRes = await as(emp.token).post('/attendance/clock-out');
    expect(outRes.status).toBe(200);
    expect(new Date(outRes.body.record.clockOut).getTime()).toBeGreaterThan(new Date(outRes.body.record.clockIn).getTime());

    const twice = await as(emp.token).post('/attendance/clock-out');
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('NOT_CLOCKED_IN');
  });

  it('links a clock-in to the shift that is running now', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const now = Date.now();
    const created = await as(mgr.token)
      .post('/shifts')
      .send({
        userId: emp.id,
        startsAt: new Date(now - 10 * 60000).toISOString(),
        endsAt: new Date(now + 8 * 3600000).toISOString(),
      });
    const rec = await as(emp.token).post('/attendance/clock-in');
    expect(rec.body.record.shiftId).toBe(created.body.shift.id);
  });

  it('leaves shiftId empty when no shift is near', async () => {
    const emp = await makeUser('employee');
    const rec = await as(emp.token).post('/attendance/clock-in');
    expect(rec.body.record.shiftId).toBeNull();
  });

  it("does not let an employee read someone else's attendance", async () => {
    const mgr = await makeUser('manager');
    const a = await makeUser('employee');
    const b = await makeUser('employee');
    await as(a.token).post('/attendance/clock-in');
    await as(b.token).post('/attendance/clock-in');

    expect((await as(b.token).get(`/attendance?userId=${a.id}`)).status).toBe(403);
    const mine = await as(b.token).get('/attendance');
    expect(mine.body.records).toHaveLength(1);
    expect(mine.body.records[0].userId).toBe(b.id);
    const all = await as(mgr.token).get('/attendance');
    expect(all.body.records).toHaveLength(2);
  });

  it('lets managers add manual records but rejects overlapping ones', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const rec = (clockIn: string, clockOut: string) => ({ userId: emp.id, clockIn, clockOut });

    const ok = await as(mgr.token).post('/attendance/manual').send(rec('2026-12-01T09:00:00+05:30', '2026-12-01T17:00:00+05:30'));
    expect(ok.status).toBe(201);
    const clash = await as(mgr.token).post('/attendance/manual').send(rec('2026-12-01T16:00:00+05:30', '2026-12-01T18:00:00+05:30'));
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('ATTENDANCE_OVERLAP');
    const backwards = await as(mgr.token).post('/attendance/manual').send(rec('2026-12-02T17:00:00+05:30', '2026-12-02T09:00:00+05:30'));
    expect(backwards.status).toBe(400);
    expect((await as(emp.token).post('/attendance/manual').send(rec('2026-12-03T09:00:00Z', '2026-12-03T10:00:00Z'))).status).toBe(403);
  });
});
