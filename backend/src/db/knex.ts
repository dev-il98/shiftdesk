import path from 'node:path';
import knex, { Knex } from 'knex';
import { config } from '../config';

export const knexConfig: Knex.Config = {
  client: 'pg',
  connection: config.databaseUrl,
  pool: { min: 0, max: 10 },
  migrations: {
    directory: path.join(__dirname, '../../migrations'),
    extension: 'ts',
    loadExtensions: ['.ts'],
  },
};

export const db = knex(knexConfig);
