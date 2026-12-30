import type { Plugin } from 'vite';

/**
 * Files for the host (Cloudflare Pages), written next to the built app.
 *
 * An address that is no file gets the app itself, so /centers or /help open. For a script that would
 * be wrong: in the seconds after a release the page can arrive before the files it asks for, and a
 * phone that is told "here is your script" and handed a web page keeps that, and stays broken after
 * the files are there. Two rules prevent it:
 *
 * - `assets/404.html`: Pages answers "not found" (404) for a missing file in the folder that has one,
 *   and the service worker never keeps such an answer.
 * - No long `Cache-Control` for /assets. The host adds a rule to every answer, also to "not found",
 *   and a browser would then remember for a year that the file is not there. Without one it asks each
 *   time whether its copy is still good, and only on a first visit: after that the service worker
 *   answers.
 *
 * The page itself asks for a missing file again (`public/first-files.js`).
 */
export function headersText(headers: Record<string, string>): string {
  const lines = (entries: Record<string, string>) =>
    Object.entries(entries).map(([name, value]) => `  ${name}: ${value}`);
  return [
    '/*',
    ...lines({ ...headers, 'Strict-Transport-Security': 'max-age=31536000' }),
    ...WORKER_FILES.flatMap((file) => [file, ...lines({ 'Cache-Control': 'no-cache' })]),
    '',
  ].join('\n');
}

/** The service worker and what it loads: an old copy would keep an old version of the app alive. */
const WORKER_FILES = ['/sw.js', '/push-sw.js', '/staff-files.js', '/staff-sw.js'];

export const MISSING_FILE = 'assets/404.html';

const MISSING_FILE_PAGE = `<!doctype html>
<html lang="en">
  <meta charset="UTF-8" />
  <title>Not found · Project Barangay</title>
  <p>This file is not here. <a href="/">Open the app</a></p>
  <p lang="tl">Wala rito ang file na ito. <a href="/">Buksan ang app</a></p>
</html>
`;

export function hostFiles(headers: Record<string, string>): Plugin {
  return {
    name: 'barangay-host-files',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersText(headers) });
      this.emitFile({ type: 'asset', fileName: MISSING_FILE, source: MISSING_FILE_PAGE });
    },
  };
}
