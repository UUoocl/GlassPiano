import { describe, it, expect } from 'vitest';
import pkg from '../package.json';

describe('Svelte Installation', () => {
  it('should have Svelte dependencies', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).toHaveProperty('svelte');
    expect(deps).toHaveProperty('@sveltejs/vite-plugin-svelte');
    expect(deps).toHaveProperty('svelte-check');
  });
});
