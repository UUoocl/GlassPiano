import { describe, it, expect } from 'vitest';
import fs from 'fs';

describe('Vite Configuration', () => {
  it('should use Svelte plugin and not React plugin', () => {
    const content = fs.readFileSync('vite.config.ts', 'utf-8');
    expect(content).toContain('@sveltejs/vite-plugin-svelte');
    expect(content).toContain('svelte()');
    expect(content).not.toContain('@vitejs/plugin-react');
    expect(content).not.toContain('react()');
  });

  it('should set outDir to ../GlassPiano_gh-pages', () => {
    const content = fs.readFileSync('vite.config.ts', 'utf-8');
    expect(content).toContain('outDir: \'../GlassPiano_gh-pages\'');
  });
});
