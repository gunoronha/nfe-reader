import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The library must run in the browser: only the tests may touch Node.js built-ins.
const sourceFiles = readdirSync(new URL('.', import.meta.url))
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));

describe('library source', () => {
  it.each(sourceFiles)('%s does not import Node.js built-ins or use Node globals', (name) => {
    const source = readFileSync(new URL(name, import.meta.url), 'utf8');

    expect(source).not.toMatch(/from\s+['"](node:|fs|path|buffer|stream|os|crypto)['"/]/);
    expect(source).not.toMatch(/\b(require|process|Buffer|__dirname)\b/);
  });
});
