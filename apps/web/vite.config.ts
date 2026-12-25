import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { isDemoBuild } from './demo-build';

// In development the web app calls /api on its own origin and Vite forwards it to the API.
// That avoids CORS during development and mirrors how a reverse proxy would work.
const proxy = { '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000' };

const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** "https://{s}.tile.example.org/{z}/…" → "https://*.tile.example.org" (a CSP host source). */
function hostSource(url: string | undefined): string | null {
  const match = url ? /^(https?:\/\/[^/]+)/.exec(url.trim()) : null;
  return match ? match[1]!.replace(/\{s\}/g, '*') : null;
}

/**
 * Security headers for the built site. A strict Content-Security-Policy: only our own scripts and
 * styles run, so an injected script can't read the staff session kept in IndexedDB. The API and
 * map-tile hosts come from the same VITE_ variables the app uses, so the policy always matches.
 */
function securityHeaders(env: Record<string, string>): Record<string, string> {
  const api = hostSource(env.VITE_API_URL);
  const tiles = hostSource(env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL);
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' data: blob:${tiles ? ` ${tiles}` : ''}`,
    "font-src 'self'",
    `connect-src 'self'${api ? ` ${api}` : ''}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Request Help may ask for the location; nothing else is ever needed.
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()',
    'X-Frame-Options': 'DENY',
  };
}

/**
 * Writes `dist/_headers` (Cloudflare Pages and Netlify read it). Hashed files under /assets never
 * change, so browsers may keep them for a year; everything else is revalidated.
 */
function headersFile(headers: Record<string, string>): Plugin {
  const lines = (entries: Record<string, string>) =>
    Object.entries(entries).map(([name, value]) => `  ${name}: ${value}`);
  return {
    name: 'barangay-headers-file',
    apply: 'build',
    generateBundle() {
      const source = [
        '/*',
        ...lines({ ...headers, 'Strict-Transport-Security': 'max-age=31536000' }),
        '/assets/*',
        ...lines({ 'Cache-Control': 'public, max-age=31536000, immutable' }),
        '/sw.js',
        ...lines({ 'Cache-Control': 'no-cache' }),
        '/push-sw.js',
        ...lines({ 'Cache-Control': 'no-cache' }),
        '',
      ].join('\n');
      this.emitFile({ type: 'asset', fileName: '_headers', source });
    },
  };
}

// Staff screens, their API client and the map library get a "staff-" file name, so the service
// worker can leave them out of the precache: residents on 2G never download them.
const STAFF_MODULE =
  /[\\/]src[\\/](staff[\\/]|lib[\\/]admin\.ts)|[\\/]node_modules[\\/]leaflet[\\/]/;
// The public demo's portfolio page (src/showcase) gets a "showcase-" name for the same reason.
const SHOWCASE_FILE = /(^|[\\/])src[\\/]showcase[\\/]/;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const headers = securityHeaders(env);
  // In the public demo "/" is the portfolio page and residents' Home is "/home" (lib/showcase.ts).
  const home = env.VITE_SHOWCASE === 'true' ? '/home' : '/';
  return {
    define: { 'import.meta.env.VITE_DEMO_BUILD': JSON.stringify(String(isDemoBuild(env))) },
    plugins: [
      headersFile(headers),
      react(),
      tailwindcss(),
      VitePWA({
        // 'prompt' instead of 'autoUpdate': an automatic reload could wipe a half-typed
        // help request. The user decides when to update (see components/PwaStatus.tsx).
        registerType: 'prompt',
        includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg'],
        manifest: {
          name: 'Project Barangay',
          short_name: 'Barangay',
          description:
            'Mark yourself safe, request help, and find evacuation centers — even offline.',
          lang: 'en',
          start_url: home,
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#ffffff',
          theme_color: '#0f2747',
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Precache the whole app shell so it opens with zero signal (with the one heading font,
          // src/fonts, ~15 KB)...
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
          // ...except the responder screens: residents on 2G shouldn't download them. A responder
          // gets them cached the first time they open /staff (runtime cache below). The demo's
          // portfolio page is not part of the app at all.
          globIgnores: ['**/staff-*', '**/showcase-*', 'push-sw.js'],
          // Notifications for responders. The browser keeps this file with the service worker.
          importScripts: ['/push-sw.js'],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/staff-[\w.-]+\.(js|css)$/,
              handler: 'CacheFirst',
              options: { cacheName: 'staff-screens', expiration: { maxEntries: 40 } },
            },
          ],
          // Any page URL opened offline falls back to the cached app shell...
          navigateFallback: '/index.html',
          // ...except API calls, which must never be answered from the shell.
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          // Stylesheets of staff screens (the map's) too: same prefix, same exclusion. Likewise the
          // portfolio page's stylesheet and fonts.
          assetFileNames: (asset) =>
            asset.originalFileNames.some((file) => /(^|[\\/])src[\\/]staff[\\/]/.test(file))
              ? 'assets/staff-[name]-[hash][extname]'
              : asset.originalFileNames.some((file) => SHOWCASE_FILE.test(file))
                ? 'assets/showcase-[name]-[hash][extname]'
                : 'assets/[name]-[hash][extname]',
          chunkFileNames: (chunk) =>
            chunk.moduleIds.some((id) => STAFF_MODULE.test(id))
              ? 'assets/staff-[name]-[hash].js'
              : chunk.moduleIds.some((id) => SHOWCASE_FILE.test(id))
                ? 'assets/showcase-[name]-[hash].js'
                : 'assets/[name]-[hash].js',
        },
      },
    },
    server: { port: 5173, proxy },
    // `npm run preview` sends the same headers, so the CSP can be tested before deploying.
    preview: { port: 4173, proxy, headers },
  };
});
