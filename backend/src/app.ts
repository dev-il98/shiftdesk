import express from 'express';
import helmet from 'helmet';
import { authenticate } from './middleware/auth';
import { errorHandler, notFound } from './middleware/errors';
import { attendanceRouter } from './routes/attendance';
import { authRouter } from './routes/auth';
import { rulesRouter } from './routes/overtimeRules';
import { reportsRouter } from './routes/reports';
import { templatesRouter } from './routes/shiftTemplates';
import { shiftsRouter } from './routes/shifts';
import { usersRouter } from './routes/users';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/auth', authRouter);

  // Everything below needs a valid token.
  app.use(authenticate);
  app.use('/users', usersRouter);
  app.use('/shift-templates', templatesRouter);
  app.use('/shifts', shiftsRouter);
  app.use('/attendance', attendanceRouter);
  app.use('/overtime-rules', rulesRouter);
  app.use('/reports', reportsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
