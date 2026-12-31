import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC_ROOT = join(process.cwd(), 'src');

const walk = (dir: string): string[] => {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full));
    } else if (/\.(?:ts|tsx)$/.test(entry) && !entry.endsWith('.d.ts')) {
      files.push(full);
    }
  }
  return files;
};

const toPosix = (file: string): string => relative(SRC_ROOT, file).split(sep).join('/');
const read = (file: string): string => readFileSync(file, 'utf8');

const allFiles = walk(SRC_ROOT);
const testFiles = allFiles.filter((file) => /\.test\.(?:ts|tsx)$/.test(file));
const sourceFiles = allFiles.filter(
  (file) => !/\.test\.(?:ts|tsx)$/.test(file) && !toPosix(file).includes('__tests__')
);

const CHROME_ALLOWED_FILES = new Set(['background.ts', 'contentScript.ts', 'utils/browser.ts']);
const CHROME_ALLOWED_PREFIXES = ['services/', 'test-utils/'];
const isChromeAllowed = (rel: string): boolean =>
  CHROME_ALLOWED_FILES.has(rel) || CHROME_ALLOWED_PREFIXES.some((prefix) => rel.startsWith(prefix));

describe('Test and source conventions', () => {
  it('uses asMock() instead of vi.mocked() for Chrome API mocks', () => {
    const offenders = testFiles
      .filter((file) => /vi\.mocked\(\s*(?:global\.)?chrome\b/.test(read(file)))
      .map(toPosix);
    expect(offenders).toEqual([]);
  });

  it('imports asMock from the shared helper instead of defining a local copy', () => {
    const offenders = testFiles
      .filter((file) => {
        const content = read(file);
        return /^\s*(?:const|function)\s+asMock\b/m.test(content) || /^\s*type\s+MockFn\b/m.test(content);
      })
      .map(toPosix);
    expect(offenders).toEqual([]);
  });

  it('uses asMock() instead of casting Chrome APIs to MockFn', () => {
    const offenders = testFiles
      .filter((file) =>
        /chrome\.[A-Za-z][\w.]*\s+as unknown as (?:MockFn|ReturnType<typeof vi\.fn>)/.test(read(file))
      )
      .map(toPosix);
    expect(offenders).toEqual([]);
  });

  it('does not call chrome.* directly outside services and entry points', () => {
    const chromeCall = /\bchrome\.[A-Za-z][\w.]*\s*(?:\?\.)?\s*\(/;
    const offenders = sourceFiles
      .filter((file) => !isChromeAllowed(toPosix(file)))
      .filter((file) => chromeCall.test(read(file)))
      .map(toPosix);
    expect(offenders).toEqual([]);
  });

  it('uses the logger utility instead of raw console calls', () => {
    const rawConsole = /\bconsole\.(?:log|info|warn|error|debug)\(/;
    const offenders = sourceFiles
      .filter((file) => toPosix(file) !== 'utils/logger.ts')
      .filter((file) => rawConsole.test(read(file)))
      .map(toPosix);
    expect(offenders).toEqual([]);
  });
});
