import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { db } from '../src/db/knex';
import { Role, signToken } from '../src/middleware/auth';

export const app = createApp();

// Registered once at file level (not per describe) so the pool closes after the last test.
afterAll(async () => {
  await db.destroy();
});

/** Call inside each describe block: gives every test a clean database. */
export function useDb() {
  beforeEach(async () => {
    await db.raw('TRUNCATE users, shift_templates RESTART IDENTITY CASCADE');
    // Some tests publish a new overtime rule; put the seeded default back.
    await db.raw('DELETE FROM overtime_rules WHERE id <> 1');
    await db.raw('UPDATE overtime_rules SET is_active = true WHERE id = 1');
  });
}

let counter = 0;
export async function makeUser(role: Role = 'employee', overrides: Partial<{ name: string; email: string; password: string }> = {}) {
  counter += 1;
  const [row] = await db('users')
    .insert({
      name: overrides.name ?? `${role} ${counter}`,
      email: overrides.email ?? `${role}${counter}@example.test`,
      role,
      password_hash: await bcrypt.hash(overrides.password ?? 'Passw0rd!', 4),
    })
    .returning(['id', 'name', 'email', 'role']);
  return { ...row, token: signToken(row) } as { id: number; name: string; email: string; role: Role; token: string };
}

export const as = (token: string) => ({
  get: (url: string) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url: string) => request(app).post(url).set('Authorization', `Bearer ${token}`),
  put: (url: string) => request(app).put(url).set('Authorization', `Bearer ${token}`),
  del: (url: string) => request(app).delete(url).set('Authorization', `Bearer ${token}`),
});

export { request };
