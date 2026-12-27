import { describe, it, expect } from 'vitest';
import pkg from '../tsconfig.json';

describe('TSConfig Configuration', () => {
  it('should not use React JSX', () => {
    expect((pkg.compilerOptions as Record<string, unknown>).jsx).not.toBe('react-jsx');
  });

  it('should be configured for Svelte', () => {
    // Svelte usually doesn't need a specific jsx setting, but it should not have react one.
    // We can also check for other svelte-specific settings if we add them.
    expect(pkg.compilerOptions.types).toContain('svelte');
  });
});
