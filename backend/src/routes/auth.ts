import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config';
import { db } from '../db/knex';
import { HttpError } from '../lib/errors';
import * as out from '../lib/serialize';
import { authenticate, signToken } from '../middleware/auth';

export const authRouter = Router();

const LoginBody = z.object({ email: z.string().email(), password: z.string().min(1) });

// Compared against when the email is unknown, so timing doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);

authRouter.post('/login', async (req, res) => {
  const { email, password } = LoginBody.parse(req.body);
  const row = await db('users').whereRaw('lower(email) = lower(?)', [email]).first();
  const ok = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  res.json({ token: signToken(row), user: out.user(row), timezone: config.timezone });
});

authRouter.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user, timezone: config.timezone });
});
