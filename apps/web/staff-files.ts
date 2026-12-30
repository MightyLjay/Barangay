import type { Plugin } from 'vite';

/** What this needs to know of a built file. */
export type BuiltFile = {
  fileName: string;
  facadeModuleId?: string | null;
  imports?: string[];
  viteMetadata?: { importedCss: Set<string> };
};

/**
 * The files a responder's phone needs to open the request screens: that download and what it asks
 * for by itself. The screens that only work online (dashboard, centers, management) are left out,
 * and so is what every phone has already.
 */
export function staffFiles(bundle: Record<string, BuiltFile>): string[] {
  const entry = Object.values(bundle).find((file) =>
    file.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/staff/StaffApp.tsx'),
  );
  if (!entry) throw new Error('No staff screens in this build: is src/staff/StaffApp.tsx gone?');
  const found = new Set<string>();
  const add = (fileName: string) => {
    if (found.has(fileName) || !fileName.startsWith('assets/staff-')) return;
    found.add(fileName);
    const { imports = [], viteMetadata } = bundle[fileName] ?? {};
    for (const next of [...imports, ...(viteMetadata?.importedCss ?? [])]) add(next);
  };
  add(entry.fileName);
  return [...found].map((fileName) => `/${fileName}`);
}

/** Writes their names for the service worker (public/staff-sw.js). */
export function staffFilesList(): Plugin {
  return {
    name: 'barangay-staff-files',
    apply: 'build',
    generateBundle(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: 'staff-files.js',
        source: `self.STAFF_FILES = ${JSON.stringify(staffFiles(bundle as Record<string, BuiltFile>))};\n`,
      });
    },
  };
}
