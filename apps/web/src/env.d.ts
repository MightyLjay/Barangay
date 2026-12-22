// Types for the VITE_* variables we read from import.meta.env.
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** "true" only in the public demo's build: "/" shows the portfolio page (lib/showcase.ts). */
  readonly VITE_SHOWCASE?: string;
  /** "true" in every build of the public demo; worked out in vite.config.ts, not set by hand. */
  readonly VITE_DEMO_BUILD?: string;
}
