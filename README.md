# ShiftDesk

Shift scheduling, attendance and overtime. A TypeScript/Express API on PostgreSQL, plus a small React UI with a design-token based light/dark theme.

| Brief item | Where |
|---|---|
| Relational schema + migrations | `backend/migrations/20261201000001_init.ts`, diagram in `docs/er-diagram.png` |
| Authenticated REST API with validation | `backend/src/routes/*` (JWT, role checks, Zod) |
| Shift rules and overlap checks | `shift_templates`, `shifts`, and the `no_overlapping_shifts` exclusion constraint |
| Overtime calculation | `backend/src/services/overtime.ts` (pure, unit-tested) |
| Monthly attendance export | `GET /reports/attendance.csv?month=YYYY-MM` |
| Tests + seed data | `backend/tests/*`, `backend/src/db/seed.ts`, output in `docs/test-run.txt` |
| Dark mode + design tokens | `frontend/tokens.json` -> generated `tokens.css`, `ThemeToggle.tsx` |

## Run it

You need Node 20+ and PostgreSQL 14+ (Docker is the quickest way).

```bash
docker compose up -d            # Postgres with the shiftdesk and shiftdesk_test databases

cd backend
cp .env.example .env
npm install
npm run migrate                 # create the schema
npm run seed                    # demo data (November 2026)
npm test                        # 47 tests; rebuilds the test database from migrations
npm run dev                     # API on http://localhost:3000

cd ../frontend                  # in a second terminal
npm install
npm run dev                     # UI on http://localhost:5173 (proxies /api to the API)
```

Demo logins (password `Passw0rd!`): `manager@shiftdesk.test`, `admin@shiftdesk.test`, `aarav@shiftdesk.test`, `isha@shiftdesk.test`, `rohan@shiftdesk.test`, `meera@shiftdesk.test`, `kabir@shiftdesk.test`.

The seed covers: an overtime-by-day case (Aarav), weekly overtime from Saturday shifts (Isha), overnight shifts (Rohan), one absence and one late arrival (Meera), exactly-at-threshold days (Kabir), and a deliberately overlapping shift that is rejected by the database.

## Design decisions

**The database enforces the rules.** Overlaps are caught by PostgreSQL exclusion constraints (`btree_gist` + `tstzrange`), not by a "select, then insert" check, so two simultaneous requests can't both win. The API translates the violation (`23P01`) into `409 SHIFT_OVERLAP`. Ranges are half-open, so a shift ending at 17:00 and another starting at 17:00 are allowed. The same technique stops overlapping attendance records and double clock-ins.

**Overnight shifts** store full timestamps. A template whose end time is earlier than its start (22:00-06:00) rolls into the next day when a shift is created from it. Luxon adds calendar days, so this holds across DST changes.

**Breaks** are copied from the template onto each shift, so editing or deleting a template never rewrites history.

**Timestamps** for clock-in/out come from the database clock, not the client.

### Overtime rule

Defaults: overtime after 8 h/day and after 40 h/week, paid at ×1.5 (editable by admins at `PUT /overtime-rules/active`; rules are versioned, one active at a time).

1. Worked minutes = clock-out - clock-in - the linked shift's break (never below 0). Open records add nothing until clocked out.
2. Minutes over the daily threshold are overtime.
3. The remaining "regular" minutes accumulate through the ISO week (Mon-Sun). Anything beyond the weekly threshold is overtime too.

Weekly overtime only counts regular minutes, so no minute is ever counted twice. A week that spans two months is calculated whole, and each month's report shows only its own days.

### Assumptions

- A day belongs to the **local date of the clock-in** in `COMPANY_TZ` (default `Asia/Kolkata`), so an overnight shift counts toward the day it started.
- A scheduled day with no attendance and a shift that has already ended is reported as `absent`.
- Lateness is first clock-in minus the first scheduled start. There is no grace period.
- Clock-in links to the nearest shift that is running or starts within the next hour.

## API summary

All routes except `/health` and `POST /auth/login` need `Authorization: Bearer <token>`. Errors share one shape: `{ "error": { "code", "message", "details?" } }`.

| Route | Who | Notes |
|---|---|---|
| `POST /auth/login`, `GET /auth/me` | anyone / signed in | returns token, user and company timezone |
| `GET /users`, `POST /users` | manager+ / admin | |
| `GET /shift-templates` | signed in | |
| `POST/PUT/DELETE /shift-templates` | manager+ | `startTime`, `endTime` as `HH:MM`, `breakMinutes` |
| `POST /shifts` | manager+ | `{userId, templateId, date}` or `{userId, startsAt, endsAt, breakMinutes?}`; 409 on overlap |
| `GET /shifts?from&to&userId` | signed in | employees only see their own; dates are company-timezone days |
| `DELETE /shifts/:id` | manager+ | |
| `POST /attendance/clock-in`, `/clock-out` | signed in | for yourself |
| `POST /attendance/manual` | manager+ | corrections / back-fill |
| `GET /attendance?from&to&userId` | signed in | employees only see their own |
| `GET/PUT /overtime-rules/active` | signed in / admin | |
| `GET /reports/overtime?month=YYYY-MM[&userId]` | signed in | employees only see themselves |
| `GET /reports/attendance.csv?month=YYYY-MM[&userId]` | signed in | one row per employee per day; formula-like cells are neutralised |

## Theme

`frontend/tokens.json` is the single source of truth: **primitives** (raw colours) and **semantic tokens** (`--color-surface`, `--color-text`, `--color-overtime`, ...) with a value for light and for dark. `npm run tokens` (run automatically before `dev` and `build`) generates `src/styles/tokens.css` and checks 14 foreground/background pairs for WCAG AA (4.5:1) in both themes; the build fails if one drops below. Components only use semantic tokens. The toggle offers Auto / Light / Dark: Auto follows the OS, and the choice persists in `localStorage`. A tiny inline script in `index.html` applies it before first paint.

## Before production

- Set a strong `JWT_SECRET` (the API refuses to start in production without one) and serve over HTTPS.
- Add login rate limiting; the token is kept in `sessionStorage`, so keep the UI free of XSS.
- Don't run the seed against real data. It truncates tables and uses a shared demo password.
