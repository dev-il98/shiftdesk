import { app, as, makeUser, request, useDb } from './helpers';

describe('auth', () => {
  useDb();

  it('logs in with valid credentials and never returns the password hash', async () => {
    const u = await makeUser('employee', { email: 'Sam@Example.test', password: 'Passw0rd!' });
    const res = await request(app).post('/auth/login').send({ email: 'sam@example.test', password: 'Passw0rd!' });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({ id: u.id, name: u.name, email: u.email, role: 'employee' });
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('rejects a wrong password and an unknown email the same way', async () => {
    await makeUser('employee', { email: 'sam@example.test' });
    const wrong = await request(app).post('/auth/login').send({ email: 'sam@example.test', password: 'nope' });
    const unknown = await request(app).post('/auth/login').send({ email: 'who@example.test', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body).toEqual(wrong.body);
  });

  it('validates the login body', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('protects routes and returns the current user', async () => {
    expect((await request(app).get('/shifts')).status).toBe(401);
    expect((await request(app).get('/shifts').set('Authorization', 'Bearer garbage')).status).toBe(401);
    const u = await makeUser('manager');
    const me = await as(u.token).get('/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('manager');
  });

  it('only lets admins create users', async () => {
    const mgr = await makeUser('manager');
    const admin = await makeUser('admin');
    const body = { name: 'New Hire', email: 'new@example.test', password: 'longenough1', role: 'employee' };
    expect((await as(mgr.token).post('/users').send(body)).status).toBe(403);
    const ok = await as(admin.token).post('/users').send(body);
    expect(ok.status).toBe(201);
    expect(ok.body.user).toMatchObject({ email: 'new@example.test', role: 'employee' });
    expect((await as(admin.token).post('/users').send(body)).status).toBe(409);
    expect((await as(admin.token).post('/users').send({ ...body, email: 'x@y.test', password: 'short' })).status).toBe(400);
  });
});
