/** The public demo's own API: the service in render.yaml. No other build talks to it. */
export const PUBLIC_DEMO_API = 'https://barangay-demo-api.onrender.com';

/**
 * Whether this is the public demo's web app: it talks to the demo's API, or it has the portfolio page
 * (the local demo, end-to-end tests). Only then the built-in copy of the demo's data
 * (src/showcase/demoCopy.ts) goes into the build, so a real LGU's app can never show made-up centers.
 */
export function isDemoBuild(env: Record<string, string | undefined>): boolean {
  const api = (env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
  return env.VITE_SHOWCASE === 'true' || api === PUBLIC_DEMO_API;
}
