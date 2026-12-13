import { as, makeUser, useDb } from './helpers';

describe('shift templates', () => {
  useDb();

  it('supports create, list, update and delete for managers', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const body = { name: 'Morning', startTime: '09:00', endTime: '17:00', breakMinutes: 30 };

    const created = await as(mgr.token).post('/shift-templates').send(body);
    expect(created.status).toBe(201);
    expect(created.body.template).toMatchObject({ ...body, crossesMidnight: false });
    const id = created.body.template.id;

    expect((await as(emp.token).get('/shift-templates')).body.templates).toHaveLength(1); // anyone signed in can read
    expect((await as(emp.token).post('/shift-templates').send({ ...body, name: 'Other' })).status).toBe(403);

    const updated = await as(mgr.token).put(`/shift-templates/${id}`).send({ ...body, endTime: '18:00' });
    expect(updated.body.template.endTime).toBe('18:00');
    expect((await as(mgr.token).put('/shift-templates/999').send(body)).status).toBe(404);

    expect((await as(mgr.token).del(`/shift-templates/${id}`)).status).toBe(204);
    expect((await as(mgr.token).del(`/shift-templates/${id}`)).status).toBe(404);
  });

  it('rejects bad times, identical start/end and duplicate names', async () => {
    const mgr = await makeUser('manager');
    const ok = { name: 'Morning', startTime: '09:00', endTime: '17:00' };
    expect((await as(mgr.token).post('/shift-templates').send({ ...ok, startTime: '9am' })).status).toBe(400);
    expect((await as(mgr.token).post('/shift-templates').send({ ...ok, endTime: '09:00' })).status).toBe(400);
    expect((await as(mgr.token).post('/shift-templates').send(ok)).status).toBe(201);
    expect((await as(mgr.token).post('/shift-templates').send(ok)).status).toBe(409);
  });

  it('keeps existing shifts (and their break) when a template is deleted', async () => {
    const mgr = await makeUser('manager');
    const emp = await makeUser('employee');
    const tpl = await as(mgr.token).post('/shift-templates').send({ name: 'Evening', startTime: '14:00', endTime: '22:00', breakMinutes: 30 });
    const shift = await as(mgr.token).post('/shifts').send({ userId: emp.id, templateId: tpl.body.template.id, date: '2026-12-01' });
    await as(mgr.token).del(`/shift-templates/${tpl.body.template.id}`);
    const list = await as(mgr.token).get('/shifts');
    expect(list.body.shifts[0]).toMatchObject({ id: shift.body.shift.id, templateId: null, breakMinutes: 30 });
  });
});
