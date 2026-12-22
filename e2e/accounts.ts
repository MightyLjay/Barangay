/**
 * Staff accounts the end-to-end API creates on start (its database lives in memory and is gone
 * when the run ends). Test-only values: never reuse them anywhere real.
 */
export const ADMIN = { email: 'admin@e2e.test', password: 'e2e-admin-password-not-real' };
export const RESPONDER = {
  email: 'responder@e2e.test',
  password: 'e2e-responder-password-not-real',
};

export const API_PORT = 3100;
export const WEB_PORT = 4300;
/** The public demo, as it is online: its own API and its own build. */
export const DEMO_API_PORT = 3110;
export const DEMO_WEB_PORT = 4310;
