import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../lib/errors';

const PG_CONSTRAINT_MESSAGES: Record<string, { code: string; message: string }> = {
  no_overlapping_shifts: { code: 'SHIFT_OVERLAP', message: 'This shift overlaps another shift for the same employee' },
  attendance_no_overlap: {
    code: 'ATTENDANCE_OVERLAP',
    message: 'This attendance record overlaps another record (or the employee is already clocked in)',
  },
};

export function notFound(_req: Request, _res: Response, next: NextFunction) {
  next(new HttpError(404, 'NOT_FOUND', 'Route not found'));
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  const send = (status: number, code: string, message: string, details?: unknown) =>
    res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });

  if (err instanceof HttpError) return send(err.status, err.code, err.message, err.details);

  if (err instanceof ZodError) {
    return send(
      400,
      'VALIDATION_ERROR',
      'The request is invalid',
      err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }

  if (err?.type === 'entity.parse.failed') return send(400, 'INVALID_JSON', 'Request body is not valid JSON');

  // PostgreSQL errors
  switch (err?.code) {
    case '23P01': {
      const known = PG_CONSTRAINT_MESSAGES[err.constraint];
      return send(409, known?.code ?? 'CONFLICT', known?.message ?? 'The change conflicts with existing data');
    }
    case '23505':
      return send(409, 'ALREADY_EXISTS', 'A record with these values already exists');
    case '23503':
      return send(422, 'REFERENCE_NOT_FOUND', 'A referenced record does not exist');
    case '23514':
      return send(422, 'CONSTRAINT_VIOLATION', 'The values break a database rule', { constraint: err.constraint });
  }

  console.error(err);
  return send(500, 'INTERNAL_ERROR', 'Something went wrong');
}
