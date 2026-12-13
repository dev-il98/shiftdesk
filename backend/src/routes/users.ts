import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config';
import { db } from '../db/knex';
import * as out from '../lib/serialize';
import { requireRole } from '../middleware/auth';

export const usersRouter = Router();

const CreateUser = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'manager', 'employee']).default('employee'),
});

usersRouter.get('/', requireRole('admin', 'manager'), async (_req, res) => {
  const rows = await db('users').orderBy('name').select('id', 'name', 'email', 'role');
  res.json({ users: rows.map(out.user) });
});

usersRouter.post('/', requireRole('admin'), async (req, res) => {
  const body = CreateUser.parse(req.body);
  const [row] = await db('users')
    .insert({
      name: body.name,
      email: body.email,
      role: body.role,
      password_hash: await bcrypt.hash(body.password, config.bcryptRounds),
    })
    .returning(['id', 'name', 'email', 'role']);
  res.status(201).json({ user: out.user(row) });
});
