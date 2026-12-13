import 'dotenv/config';

const env = process.env.NODE_ENV ?? 'development';

if (env === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

export const config = {
  env,
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    env === 'test'
      ? process.env.TEST_DATABASE_URL ?? 'postgres://shiftdesk:shiftdesk@localhost:5432/shiftdesk_test'
      : process.env.DATABASE_URL ?? 'postgres://shiftdesk:shiftdesk@localhost:5432/shiftdesk',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-secret-do-not-use-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  timezone: process.env.COMPANY_TZ ?? 'Asia/Kolkata',
  bcryptRounds: env === 'test' ? 4 : 10,
};
