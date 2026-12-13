import { Router } from 'express';
import { z } from 'zod';
import { csvRow } from '../lib/csv';
import { HttpError } from '../lib/errors';
import { localIso, MONTH_RE } from '../lib/time';
import { isManager } from '../middleware/auth';
import { buildMonthlyReport } from '../services/report';

export const reportsRouter = Router();

const Query = z.object({
  month: z.string().regex(MONTH_RE, 'Use YYYY-MM'),
  userId: z.coerce.number().int().positive().optional(),
});

function scopedUserId(req: import('express').Request, requested?: number) {
  const me = req.user!;
  if (isManager(me)) return requested;
  if (requested && requested !== me.id) {
    throw new HttpError(403, 'FORBIDDEN', 'You can only view your own report');
  }
  return me.id;
}

reportsRouter.get('/overtime', async (req, res) => {
  const q = Query.parse(req.query);
  res.json(await buildMonthlyReport(q.month, { userId: scopedUserId(req, q.userId) }));
});

const CSV_HEADER = [
  'employee_id',
  'employee_name',
  'date',
  'status',
  'scheduled_start',
  'scheduled_end',
  'clock_in',
  'clock_out',
  'late_minutes',
  'worked_minutes',
  'regular_minutes',
  'overtime_minutes',
];

reportsRouter.get('/attendance.csv', async (req, res) => {
  const q = Query.parse(req.query);
  const report = await buildMonthlyReport(q.month, { userId: scopedUserId(req, q.userId) });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="attendance-${q.month}.csv"`);
  res.write(csvRow(CSV_HEADER));
  for (const emp of report.employees) {
    for (const d of emp.days) {
      res.write(
        csvRow([
          emp.userId,
          emp.name,
          d.date,
          d.status,
          localIso(d.scheduledStart),
          localIso(d.scheduledEnd),
          localIso(d.firstClockIn),
          localIso(d.lastClockOut),
          d.lateMin,
          d.workedMin,
          d.regularMin,
          d.overtimeMin,
        ]),
      );
    }
  }
  res.end();
});
