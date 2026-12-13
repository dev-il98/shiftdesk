import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/knex';
import { HttpError } from '../lib/errors';
import * as out from '../lib/serialize';
import { buildShiftTimes, DATE_RE, isValidDate, parseBoundary } from '../lib/time';
import { isManager, requireRole } from '../middleware/auth';

export const shiftsRouter = Router();

const Id = z.coerce.number().int().positive();
const DateStr = z.string().regex(DATE_RE, 'Use YYYY-MM-DD').refine(isValidDate, 'Not a real calendar date');
const Instant = z.string().datetime({ offset: true });

const FromTemplate = z.object({
  userId: z.number().int().positive(),
  templateId: z.number().int().positive(),
  date: DateStr,
  breakMinutes: z.number().int().min(0).optional(),
});

const Explicit = z
  .object({
    userId: z.number().int().positive(),
    templateId: z.number().int().positive().optional(),
    startsAt: Instant,
    endsAt: Instant,
    breakMinutes: z.number().int().min(0).default(0),
  })
  .refine((s) => new Date(s.endsAt) > new Date(s.startsAt), { message: 'endsAt must be after startsAt', path: ['endsAt'] });

const ListQuery = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  userId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).default(0),
});

// Create either from a template + date, or from explicit start/end instants.
shiftsRouter.post('/', requireRole('admin', 'manager'), async (req, res) => {
  const raw = req.body ?? {};
  let values: { user_id: number; template_id: number | null; starts_at: Date; ends_at: Date; break_minutes: number };

  if ('date' in raw) {
    const body = FromTemplate.parse(raw);
    const tpl = await db('shift_templates').where({ id: body.templateId }).first();
    if (!tpl) throw new HttpError(422, 'REFERENCE_NOT_FOUND', 'Shift template not found');
    const { startsAt, endsAt } = buildShiftTimes(body.date, tpl.start_time, tpl.end_time);
    values = {
      user_id: body.userId,
      template_id: tpl.id,
      starts_at: startsAt,
      ends_at: endsAt,
      break_minutes: body.breakMinutes ?? tpl.break_minutes,
    };
  } else {
    const body = Explicit.parse(raw);
    values = {
      user_id: body.userId,
      template_id: body.templateId ?? null,
      starts_at: new Date(body.startsAt),
      ends_at: new Date(body.endsAt),
      break_minutes: body.breakMinutes,
    };
  }

  // The no_overlapping_shifts exclusion constraint is the real guard: it is
  // race-free, unlike a "SELECT then INSERT" check. The error handler maps it to 409.
  const [row] = await db('shifts').insert(values).returning('*');
  res.status(201).json({ shift: out.shift(row) });
});

// Shifts that intersect [from, to). Employees only ever see their own.
shiftsRouter.get('/', async (req, res) => {
  const q = ListQuery.parse(req.query);
  const me = req.user!;
  const userId = isManager(me) ? q.userId : me.id;
  if (!isManager(me) && q.userId && q.userId !== me.id) {
    throw new HttpError(403, 'FORBIDDEN', 'You can only view your own shifts');
  }

  const query = db('shifts').orderBy('starts_at').limit(q.limit).offset(q.offset);
  if (userId) query.where({ user_id: userId });
  if (q.from) query.where('ends_at', '>', parseBoundary(q.from, 'from'));
  if (q.to) query.where('starts_at', '<', parseBoundary(q.to, 'to'));
  const rows = await query;
  res.json({ shifts: rows.map(out.shift) });
});

shiftsRouter.delete('/:id', requireRole('admin', 'manager'), async (req, res) => {
  const deleted = await db('shifts').where({ id: Id.parse(req.params.id) }).del();
  if (!deleted) throw new HttpError(404, 'NOT_FOUND', 'Shift not found');
  res.status(204).end();
});
