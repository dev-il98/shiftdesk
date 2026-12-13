import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // Needed so an exclusion constraint can combine "user_id =" with a range "&&".
  await knex.raw('CREATE EXTENSION IF NOT EXISTS btree_gist');
  await knex.raw(`CREATE TYPE user_role AS ENUM ('admin', 'manager', 'employee')`);

  await knex.raw(`
    CREATE TABLE users (
      id            SERIAL PRIMARY KEY,
      name          TEXT        NOT NULL CHECK (length(trim(name)) > 0),
      email         TEXT        NOT NULL,
      password_hash TEXT        NOT NULL,
      role          user_role   NOT NULL DEFAULT 'employee',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await knex.raw('CREATE UNIQUE INDEX users_email_key ON users (lower(email))');

  // A template is a reusable shift rule: start, end and unpaid break.
  // end_time < start_time means the shift crosses midnight (e.g. 22:00-06:00).
  await knex.raw(`
    CREATE TABLE shift_templates (
      id            SERIAL PRIMARY KEY,
      name          TEXT        NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
      start_time    TIME        NOT NULL,
      end_time      TIME        NOT NULL,
      break_minutes INT         NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT template_times_differ CHECK (start_time <> end_time)
    )`);

  // A concrete assignment. Full timestamps (not just times) make overnight
  // shifts and overlap checks straightforward. break_minutes is copied from the
  // template so later template edits never rewrite history.
  await knex.raw(`
    CREATE TABLE shifts (
      id            SERIAL PRIMARY KEY,
      user_id       INT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      template_id   INT         REFERENCES shift_templates(id) ON DELETE SET NULL,
      starts_at     TIMESTAMPTZ NOT NULL,
      ends_at       TIMESTAMPTZ NOT NULL,
      break_minutes INT         NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT shifts_end_after_start CHECK (ends_at > starts_at),
      CONSTRAINT shifts_max_length CHECK (ends_at - starts_at <= interval '16 hours'),
      CONSTRAINT shifts_break_shorter_than_shift
        CHECK (break_minutes < extract(epoch FROM (ends_at - starts_at)) / 60),
      CONSTRAINT no_overlapping_shifts
        EXCLUDE USING gist (user_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
    )`);
  await knex.raw('CREATE INDEX shifts_user_starts_idx ON shifts (user_id, starts_at)');
  await knex.raw('CREATE INDEX shifts_starts_idx ON shifts (starts_at)');

  // clock_out NULL = still clocked in. The exclusion constraint treats an open
  // record as running to infinity, so a person can't be clocked in twice.
  await knex.raw(`
    CREATE TABLE attendance_records (
      id         SERIAL PRIMARY KEY,
      user_id    INT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shift_id   INT         REFERENCES shifts(id) ON DELETE SET NULL,
      clock_in   TIMESTAMPTZ NOT NULL,
      clock_out  TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT attendance_out_after_in CHECK (clock_out IS NULL OR clock_out > clock_in),
      CONSTRAINT attendance_no_overlap
        EXCLUDE USING gist (user_id WITH =, tstzrange(clock_in, clock_out) WITH &&)
    )`);
  await knex.raw('CREATE INDEX attendance_user_in_idx ON attendance_records (user_id, clock_in)');

  await knex.raw(`
    CREATE TABLE overtime_rules (
      id                  SERIAL PRIMARY KEY,
      name                TEXT          NOT NULL,
      daily_threshold_min INT           NOT NULL CHECK (daily_threshold_min > 0),
      weekly_threshold_min INT          NOT NULL CHECK (weekly_threshold_min > 0),
      multiplier          NUMERIC(4,2)  NOT NULL DEFAULT 1.50 CHECK (multiplier >= 1),
      is_active           BOOLEAN       NOT NULL DEFAULT false,
      created_at          TIMESTAMPTZ   NOT NULL DEFAULT now()
    )`);
  // At most one active rule at any time.
  await knex.raw('CREATE UNIQUE INDEX overtime_rules_one_active ON overtime_rules (is_active) WHERE is_active');

  await knex.raw(`
    INSERT INTO overtime_rules (name, daily_threshold_min, weekly_threshold_min, multiplier, is_active)
    VALUES ('Standard: 8h/day, 40h/week', 480, 2400, 1.50, true)`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP TABLE IF EXISTS overtime_rules');
  await knex.raw('DROP TABLE IF EXISTS attendance_records');
  await knex.raw('DROP TABLE IF EXISTS shifts');
  await knex.raw('DROP TABLE IF EXISTS shift_templates');
  await knex.raw('DROP TABLE IF EXISTS users');
  await knex.raw('DROP TYPE IF EXISTS user_role');
}
