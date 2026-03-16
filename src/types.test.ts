import { describe, it, expect } from 'vitest';
import fs from 'fs';

describe('Types', () => {
  it('src/types.ts should be framework-agnostic', () => {
    const content = fs.readFileSync('src/types.ts', 'utf-8');
    expect(content).not.toContain('react');
    expect(content).not.toContain('svelte');
  });
});
