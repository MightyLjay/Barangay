import { describe, expect, it } from 'vitest';
import { headersText, hostFiles } from '../hosting';

/** What the build writes for the host. */
function written() {
  const files = new Map<string, string>();
  const { generateBundle } = hostFiles({ 'X-Frame-Options': 'DENY' });
  (generateBundle as unknown as (this: unknown) => void).call({
    emitFile: (file: { fileName: string; source: string }) => files.set(file.fileName, file.source),
  });
  return files;
}

// In the seconds after a release a page can ask for a file that is not on the host yet. A phone that
// keeps the wrong answer stays broken after the file is there (hosting.ts).
describe('a file that is not on the host yet', () => {
  it('is answered with "not found", never with the app’s own page', () => {
    // Pages looks for the closest 404.html; one at the top would also catch /centers and /help.
    expect([...written().keys()]).toEqual(['_headers', 'assets/404.html']);
    expect(written().get('assets/404.html')).not.toContain('<script');
  });

  it('is not remembered: no rule asks browsers to keep an answer without checking', () => {
    const rules = headersText({ 'X-Frame-Options': 'DENY' });
    expect(rules).toContain('/*\n  X-Frame-Options: DENY');
    expect(rules.match(/Cache-Control: .*/g)).toEqual([
      'Cache-Control: no-cache',
      'Cache-Control: no-cache',
    ]);
  });
});
