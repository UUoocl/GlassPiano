import { describe, it, expect } from 'vitest';
import fs from 'fs';

describe('Entry Point', () => {
  it('index.html should point to src/main.ts', () => {
    const content = fs.readFileSync('index.html', 'utf-8');
    expect(content).toContain('src/main.ts');
  });

  it('src/main.ts should mount src/App.svelte', () => {
    const content = fs.readFileSync('src/main.ts', 'utf-8');
    expect(content).toContain('import App from \'./App.svelte\'');
    expect(content).toContain('mount(App');
  });

  it('src/App.svelte should exist and have minimal content', () => {
    const content = fs.readFileSync('src/App.svelte', 'utf-8');
    expect(content).toContain('GlassPiano (Svelte)');
  });
});
