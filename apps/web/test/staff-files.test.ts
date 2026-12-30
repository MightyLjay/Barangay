import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { staffFiles, type BuiltFile } from '../staff-files';

// A responder's phone must open the request list without a signal. Those files are not saved with
// the rest of the app, so this says which they are and when a phone gets them.

const built = (...files: BuiltFile[]) => Object.fromEntries(files.map((f) => [f.fileName, f]));

describe('the files of the request screens', () => {
  it('are that download and what it asks for by itself, without what every phone has', () => {
    const bundle = built(
      {
        fileName: 'assets/staff-StaffApp-1.js',
        facadeModuleId: 'C:\\app\\src\\staff\\StaffApp.tsx',
        imports: ['assets/index-1.js', 'assets/staff-admin-1.js'],
        viteMetadata: { importedCss: new Set(['assets/staff-StaffApp-1.css']) },
      },
      { fileName: 'assets/staff-admin-1.js', imports: ['assets/staff-StaffApp-1.js'] },
      { fileName: 'assets/staff-StaffDashboard-1.js', imports: ['assets/staff-admin-1.js'] },
      { fileName: 'assets/index-1.js' },
    );
    expect(staffFiles(bundle)).toEqual([
      '/assets/staff-StaffApp-1.js',
      '/assets/staff-admin-1.js',
      '/assets/staff-StaffApp-1.css',
    ]);
  });

  it('a build without them stops instead of leaving responders without a list', () => {
    expect(() => staffFiles(built({ fileName: 'assets/index-1.js' }))).toThrow(/staff screens/);
  });
});

describe('the service worker (public/staff-sw.js)', () => {
  const code = readFileSync(resolve(import.meta.dirname, '../public/staff-sw.js'), 'utf8');
  type Handler = (event: { data?: unknown; waitUntil: (work: Promise<unknown>) => void }) => void;
  let kept: Set<string> | undefined;
  let download: (file: string) => Promise<void>;
  const on: Record<string, Handler> = {};

  beforeEach(() => {
    kept = undefined;
    download = vi.fn<typeof download>(async (file) => void kept!.add(file));
    const scope = {
      STAFF_FILES: ['/assets/staff-new.js'],
      addEventListener: (type: string, handler: Handler) => (on[type] = handler),
    };
    const caches = {
      has: async () => kept !== undefined,
      open: async () => {
        kept ??= new Set();
        return { match: async (file: string) => kept!.has(file) || undefined, add: download };
      },
    };
    new Function('self', 'caches', code)(scope, caches);
  });

  const send = async (type: string, data?: unknown) => {
    let work: Promise<unknown> | undefined;
    on[type]!({ data, waitUntil: (promise) => (work = promise) });
    await work;
  };

  it('keeps them when a signed-in responder’s screen asks, and downloads them once', async () => {
    await send('message', { type: 'SKIP_WAITING' });
    expect(kept).toBeUndefined();
    await send('message', { type: 'keep-staff-screens' });
    await send('message', { type: 'keep-staff-screens' });
    expect(kept).toEqual(new Set(['/assets/staff-new.js']));
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('a new release brings the new ones to a responder’s phone, not to a resident’s', async () => {
    await send('install');
    expect(download).not.toHaveBeenCalled();

    kept = new Set(['/assets/staff-old.js']);
    await send('install');
    expect(kept).toEqual(new Set(['/assets/staff-old.js', '/assets/staff-new.js']));
  });

  it('a release whose files can’t all be had doesn’t replace the one before', async () => {
    kept = new Set(['/assets/staff-old.js']);
    download = () => Promise.reject(new TypeError('Failed to fetch'));
    await expect(send('install')).rejects.toThrow('Failed to fetch');
  });
});
