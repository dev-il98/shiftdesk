import { createApp } from './app';
import { config } from './config';
import { db } from './db/knex';

const server = createApp().listen(config.port, () => {
  console.log(`ShiftDesk API listening on http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
  });
}
