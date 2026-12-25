import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
export const serverRoot = path.resolve(here, '../..');

const nodeEnv = process.env.NODE_ENV || 'development';
dotenv.config({ path: path.join(serverRoot, `.env.${nodeEnv}`) });
dotenv.config({ path: path.join(serverRoot, '.env'), override: false });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_NAME: z.string().regex(/^[A-Za-z0-9_]+$/),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_ADMIN_USER: z.string().optional(),
  DB_ADMIN_PASSWORD: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  QR_SECRET: z.string().min(32, 'QR_SECRET must be at least 32 characters'),
  QR_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(30, 'QR_TOKEN_TTL_SECONDS must be at least 30 seconds')
    .max(86400, 'QR_TOKEN_TTL_SECONDS must not exceed 24 hours')
    .default(300),
  QR_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  QR_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  // Deprecated alias: prefer ACCESS_TOKEN_TTL. Kept so existing deployments do
  // not fail validation after upgrading.
  JWT_EXPIRES_IN: z.string().optional(),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),
  BUSINESS_TIMEZONE_OFFSET: z
    .string()
    .regex(/^[+-]\d{2}:\d{2}$/, 'BUSINESS_TIMEZONE_OFFSET must look like +05:30 or -04:00')
    .default('+05:30'),
}).superRefine((data, ctx) => {
  if (data.QR_SECRET === data.JWT_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['QR_SECRET'],
      message: 'QR_SECRET must be different from JWT_SECRET.',
    });
  }
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${details}`);
}

export const env = {
  ...parsed.data,
  isTest: parsed.data.NODE_ENV === 'test',
  isProduction: parsed.data.NODE_ENV === 'production',
  // Default to Secure cookies in production. COOKIE_SECURE=false allows a
  // local HTTP smoke test of a production build; never use it on a real host.
  cookieSecure: parsed.data.COOKIE_SECURE
    ? parsed.data.COOKIE_SECURE === 'true'
    : parsed.data.NODE_ENV === 'production',
};
