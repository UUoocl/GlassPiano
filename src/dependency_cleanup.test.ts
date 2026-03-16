import { describe, it, expect } from 'vitest';
import pkg from '../package.json';

describe('Dependency Cleanup', () => {
  it('should not have React-related dependencies', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).not.toHaveProperty('react');
    expect(deps).not.toHaveProperty('react-dom');
    expect(deps).not.toHaveProperty('@vitejs/plugin-react');
    expect(deps).not.toHaveProperty('@types/react');
    expect(deps).not.toHaveProperty('@types/react-dom');
  });

  it('should not have Express dependencies', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).not.toHaveProperty('express');
    expect(deps).not.toHaveProperty('@types/express');
  });

  it('should not have GenAI dependencies', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).not.toHaveProperty('@google/genai');
  });

  it('should not have other removed dependencies', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).not.toHaveProperty('lucide-react');
    expect(deps).not.toHaveProperty('motion'); // replaced with svelte native
    expect(deps).not.toHaveProperty('@use-gesture/react');
    expect(deps).not.toHaveProperty('react-use-gesture');
  });
});
