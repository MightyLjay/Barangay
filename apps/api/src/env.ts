import { z } from 'zod';

/** Empty strings in .env files mean "not set" (parseEnv drops blank values before parsing). */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

export const SMS_PROVIDERS = ['console', 'android-gateway', 'semaphore'] as const;

/** The fictional organization of development, tests and the public demo. */
export const DEMO_ORG_SLUG = 'demo';

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /**
   * Comma-separated web origins allowed to call the API from a browser. A browser's Origin never
   * ends in "/", so a pasted "https://example.pages.dev/" is trimmed instead of silently failing.
   */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://localhost:4173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
  /**
   * How many proxies sit in front of the API (each adds itself to X-Forwarded-For). Rate limits
   * key on the address that many hops back; too low and every phone shares the proxy's limit.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  /**
   * Phones the server has never seen share a limit per address (sync/limits.ts). Off only for the
   * load test, where one computer plays thousands of them.
   */
  LIMIT_PER_ADDRESS: z.stringbool().default(true),

  // ── Database ──
  /** Real PostgreSQL. When unset (development only) a local PGlite database is used instead. */
  DATABASE_URL: optional,
  PGLITE_DIR: z.string().default('.data/pglite'),
  /** The organization residents see in Phase 1 (single tenant). */
  DEFAULT_ORG_SLUG: z.string().default(DEMO_ORG_SLUG),

  // ── Staff sessions ──
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(14),

  // ── Public demo (DESIGN §10) ──
  /**
   * Fictional data, one-click staff sign-in, texts never leave the server, and everything is
   * wiped and rebuilt every day. Never on a real organization's database.
   */
  DEMO_MODE: z.stringbool().default(false),
  /**
   * Off by default. On, the demo visits its own address in the daytime so a free host doesn't put
   * it to sleep (demo/keep-awake.ts). Read the host's rules for free services before using it.
   */
  DEMO_KEEP_AWAKE: z.stringbool().default(false),
  /** This API's own public address. Render sets it on every service by itself. */
  RENDER_EXTERNAL_URL: optional,

  // ── Demo data (development only) ──
  SEED_ADMIN_EMAIL: optional,
  SEED_ADMIN_PASSWORD: optional,
  SEED_RESPONDER_EMAIL: optional,
  SEED_RESPONDER_PASSWORD: optional,

  // ── SMS ──
  /** Sends replies to residents' texts. `console` only prints them (development). */
  SMS_PROVIDER: z.enum(SMS_PROVIDERS).default('console'),
  /** Sends broadcasts (bulk). Often Semaphore while replies go through the gateway phone. */
  SMS_BULK_PROVIDER: z.enum(SMS_PROVIDERS).default('console'),
  /** Secret the inbound webhook URL must carry: /api/v1/webhooks/sms/inbound?token=… */
  SMS_WEBHOOK_TOKEN: optional,
  /** Or: the gateway app's webhook signing key (Settings → Webhooks), checked on every call. */
  SMS_WEBHOOK_SIGNING_KEY: optional,
  /** Most replies one number gets per hour, so a stuck phone or a prankster can't drain credits. */
  SMS_REPLY_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(10),
  SMS_GATEWAY_URL: z.string().default('https://api.sms-gate.app/3rdparty/v1'),
  SMS_GATEWAY_LOGIN: optional,
  SMS_GATEWAY_PASSWORD: optional,
  SEMAPHORE_API_KEY: optional,
  SEMAPHORE_SENDER_NAME: optional,
  /** Your negotiated price per SMS segment, used only for the broadcast cost estimate. */
  SMS_COST_PER_SEGMENT: z.coerce.number().nonnegative().default(0),
});

export type Env = z.infer<typeof EnvSchema>;

/** Validates settings; throws a readable error listing every problem. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // A blank value (`DEMO_MODE=` in a .env file) means "not set", so the default applies.
  const given = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ''),
  );
  const parsed = EnvSchema.safeParse(given);
  if (!parsed.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(parsed.error)}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production (PGlite is for development only).');
  }
  if (env.DEMO_MODE) {
    if (env.SMS_PROVIDER !== 'console' || env.SMS_BULK_PROVIDER !== 'console') {
      throw new Error(
        'DEMO_MODE sends no real texts: set SMS_PROVIDER and SMS_BULK_PROVIDER to console.',
      );
    }
    if (env.DEFAULT_ORG_SLUG !== DEMO_ORG_SLUG) {
      throw new Error(`DEMO_MODE needs DEFAULT_ORG_SLUG=${DEMO_ORG_SLUG}.`);
    }
  }
  // Whatever NODE_ENV says: without a secret anyone could post texts "from" any number.
  if (env.SMS_PROVIDER !== 'console' && !env.SMS_WEBHOOK_TOKEN && !env.SMS_WEBHOOK_SIGNING_KEY) {
    throw new Error(
      'SMS_WEBHOOK_TOKEN or SMS_WEBHOOK_SIGNING_KEY is required when a real SMS provider is configured.',
    );
  }
  for (const [name, provider] of [
    ['SMS_PROVIDER', env.SMS_PROVIDER],
    ['SMS_BULK_PROVIDER', env.SMS_BULK_PROVIDER],
  ] as const) {
    if (provider === 'android-gateway' && (!env.SMS_GATEWAY_LOGIN || !env.SMS_GATEWAY_PASSWORD)) {
      throw new Error(`${name}=android-gateway needs SMS_GATEWAY_LOGIN and SMS_GATEWAY_PASSWORD.`);
    }
    if (provider === 'semaphore' && !env.SEMAPHORE_API_KEY) {
      throw new Error(`${name}=semaphore needs SEMAPHORE_API_KEY.`);
    }
  }
  return env;
}

/** Loads apps/api/.env if present (built into Node — no dotenv needed), then validates. */
export function loadEnv(): Env {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return parseEnv(process.env);
}
