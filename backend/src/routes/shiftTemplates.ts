import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/knex';
import { HttpError } from '../lib/errors';
import * as out from '../lib/serialize';
import { requireRole } from '../middleware/auth';

export const templatesRouter = Router();

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');
const TemplateBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    startTime: Time,
    endTime: Time,
    breakMinutes: z.number().int().min(0).max(240).default(0),
  })
  .refine((t) => t.startTime !== t.endTime, { message: 'Start and end time must differ', path: ['endTime'] });

const Id = z.coerce.number().int().positive();
const toRow = (t: z.infer<typeof TemplateBody>) => ({
  name: t.name,
  start_time: t.startTime,
  end_time: t.endTime,
  break_minutes: t.breakMinutes,
});

templatesRouter.get('/', async (_req, res) => {
  const rows = await db('shift_templates').orderBy('start_time');
  res.json({ templates: rows.map(out.template) });
});

templatesRouter.post('/', requireRole('admin', 'manager'), async (req, res) => {
  const [row] = await db('shift_templates').insert(toRow(TemplateBody.parse(req.body))).returning('*');
  res.status(201).json({ template: out.template(row) });
});

templatesRouter.put('/:id', requireRole('admin', 'manager'), async (req, res) => {
  const id = Id.parse(req.params.id);
  const [row] = await db('shift_templates').where({ id }).update(toRow(TemplateBody.parse(req.body))).returning('*');
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Shift template not found');
  res.json({ template: out.template(row) });
});

// Existing shifts keep their own copy of the break, so deleting a template is safe.
templatesRouter.delete('/:id', requireRole('admin', 'manager'), async (req, res) => {
  const deleted = await db('shift_templates').where({ id: Id.parse(req.params.id) }).del();
  if (!deleted) throw new HttpError(404, 'NOT_FOUND', 'Shift template not found');
  res.status(204).end();
});
