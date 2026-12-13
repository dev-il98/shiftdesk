import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/knex';
import { HttpError } from '../lib/errors';
import * as out from '../lib/serialize';
import { parseBoundary } from '../lib/time';
import { isManager, requireRole } from '../middleware/auth';

export const attendanceRouter = Router();

const Instant = z.string().datetime({ offset: true });
const ManualBody = z
  .object({
    userId: z.number().int().positive(),
    shiftId: z.number().int().positive().optional(),
    clockIn: Instant,
    clockOut: Instant.optional(),
  })
  .refine((b) => !b.clockOut || new Date(b.clockOut) > new Date(b.clockIn), {
    message: 'clockOut must be after clockIn',
    path: ['clockOut'],
  });
const ListQuery = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  userId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).default(0),
});

// Timestamps come from the database clock so client clocks can't be spoofed
// and clock-in/out can't land in the same instant.
attendanceRouter.post('/clock-in', async (req, res) => {
  const me = req.user!;
  const open = await db('attendance_records').where({ user_id: me.id }).whereNull('clock_out').first();
  if (open) throw new HttpError(409, 'ALREADY_CLOCKED_IN', 'You are already clocked in');

  // Link to the nearest shift that is running now, or starts within the next hour.
  const { rows } = await db.raw(
    `INSERT INTO attendance_records (user_id, shift_id, clock_in)
     VALUES (
       ?,
       (SELECT id FROM shifts
         WHERE user_id = ?
           AND starts_at - interval '60 minutes' <= now()
           AND ends_at > now()
         ORDER BY abs(extract(epoch FROM (starts_at - now())))
         LIMIT 1),
       now())
     RETURNING *`,
    [me.id, me.id],
  );
  res.status(201).json({ record: out.attendance(rows[0]) });
});

attendanceRouter.post('/clock-out', async (req, res) => {
  const { rows } = await db.raw(
    `UPDATE attendance_records SET clock_out = now()
      WHERE user_id = ? AND clock_out IS NULL
      RETURNING *`,
    [req.user!.id],
  );
  if (!rows.length) throw new HttpError(409, 'NOT_CLOCKED_IN', 'You are not clocked in');
  res.json({ record: out.attendance(rows[0]) });
});

// Corrections and back-filled records by a manager.
attendanceRouter.post('/manual', requireRole('admin', 'manager'), async (req, res) => {
  const b = ManualBody.parse(req.body);
  const [row] = await db('attendance_records')
    .insert({
      user_id: b.userId,
      shift_id: b.shiftId ?? null,
      clock_in: new Date(b.clockIn),
      clock_out: b.clockOut ? new Date(b.clockOut) : null,
    })
    .returning('*');
  res.status(201).json({ record: out.attendance(row) });
});

attendanceRouter.get('/', async (req, res) => {
  const q = ListQuery.parse(req.query);
  const me = req.user!;
  if (!isManager(me) && q.userId && q.userId !== me.id) {
    throw new HttpError(403, 'FORBIDDEN', 'You can only view your own attendance');
  }
  const userId = isManager(me) ? q.userId : me.id;

  const query = db('attendance_records').orderBy('clock_in', 'desc').limit(q.limit).offset(q.offset);
  if (userId) query.where({ user_id: userId });
  if (q.from) query.where('clock_in', '>=', parseBoundary(q.from, 'from'));
  if (q.to) query.where('clock_in', '<', parseBoundary(q.to, 'to'));
  res.json({ records: (await query).map(out.attendance) });
});
