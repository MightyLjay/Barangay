import { describe, expect, it } from 'vitest';
import renderBlueprint from '../../../render.yaml?raw';
import { isDemoBuild, PUBLIC_DEMO_API } from '../demo-build';

describe('which builds carry the demo’s built-in data', () => {
  it('the public demo, by the API it talks to', () => {
    expect(isDemoBuild({ VITE_API_URL: PUBLIC_DEMO_API })).toBe(true);
    expect(isDemoBuild({ VITE_API_URL: ` ${PUBLIC_DEMO_API}/ ` })).toBe(true);
    const service = /^\s+name: (\S+)$/m.exec(renderBlueprint)?.[1];
    expect(PUBLIC_DEMO_API).toBe(`https://${service}.onrender.com`);
  });

  it('a build with the portfolio page', () => {
    expect(isDemoBuild({ VITE_API_URL: '', VITE_SHOWCASE: 'true' })).toBe(true);
  });

  it('never a real municipality’s app', () => {
    expect(isDemoBuild({})).toBe(false);
    expect(isDemoBuild({ VITE_API_URL: 'https://api.barangay.example.ph' })).toBe(false);
    expect(isDemoBuild({ VITE_API_URL: `${PUBLIC_DEMO_API}.example.ph` })).toBe(false);
  });
});
