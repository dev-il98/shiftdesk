import { db } from './knex';

async function main() {
  const cmd = process.argv[2] ?? 'latest';
  if (cmd === 'latest') {
    const [batch, files] = await db.migrate.latest();
    console.log(files.length ? `Batch ${batch}: ran ${files.join(', ')}` : 'Already up to date');
  } else if (cmd === 'rollback') {
    const [batch, files] = await db.migrate.rollback();
    console.log(`Rolled back batch ${batch}: ${files.join(', ') || 'nothing'}`);
  } else if (cmd === 'reset') {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    console.log('Database reset and migrated');
  } else {
    throw new Error(`Unknown command "${cmd}". Use latest | rollback | reset`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
