import { describe, it, expect } from 'vitest';
import pkg from '../package.json';

describe('Replacement Dependencies', () => {
  it('should have lucide-svelte', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).toHaveProperty('lucide-svelte');
  });
});
