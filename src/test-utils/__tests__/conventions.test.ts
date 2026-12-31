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

const findLineOffenders = (files: string[], pattern: RegExp): string[] =>
  files.flatMap((file) => {
    const lines = readFileSync(file, 'utf8').split('\n');
    return lines
      .map((line, index) => (pattern.test(line) ? `${toPosix(file)}:${index + 1}` : null))
      .filter((entry): entry is string => entry !== null);
  });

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
    const offenders = findLineOffenders(testFiles, /vi\.mocked\(\s*(?:global\.)?chrome\b/);
    expect(offenders, 'Use asMock(chrome.x) for Chrome API mocks. See AGENTS.md.').toEqual([]);
  });

  it('uses asMock() instead of casting Chrome APIs', () => {
    const offenders = findLineOffenders(
      testFiles,
      /chrome\.[A-Za-z][\w.]*\s+as (?:unknown as MockFn|ReturnType<typeof vi\.fn>)/
    );
    expect(offenders, 'Use asMock(chrome.x) for Chrome API mocks. See AGENTS.md.').toEqual([]);
  });

  it('imports asMock from the shared helper instead of defining a local copy', () => {
    const offenders = [
      ...findLineOffenders(testFiles, /^\s*(?:const|function)\s+asMock\b/),
      ...findLineOffenders(testFiles, /^\s*type\s+MockFn\b/),
    ];
    expect(offenders, "Import { asMock } from 'src/test-utils/asMock'. See AGENTS.md.").toEqual([]);
  });

  it('does not call chrome.* directly outside services and entry points', () => {
    const chromeCall = /\bchrome\.[A-Za-z][\w.]*\s*(?:\?\.)?\s*\(/;
    const offenders = sourceFiles
      .filter((file) => !isChromeAllowed(toPosix(file)))
      .flatMap((file) => {
        const lines = readFileSync(file, 'utf8').split('\n');
        return lines
          .map((line, index) => (chromeCall.test(line) ? `${toPosix(file)}:${index + 1}` : null))
          .filter((entry): entry is string => entry !== null);
      });
    expect(offenders, 'Use a service from src/services/. See AGENTS.md.').toEqual([]);
  });

  it('uses the logger utility instead of raw console calls', () => {
    const rawConsole = /\bconsole\.(?:log|info|warn|error|debug)\(/;
    const offenders = sourceFiles
      .filter((file) => toPosix(file) !== 'utils/logger.ts')
      .flatMap((file) => {
        const lines = readFileSync(file, 'utf8').split('\n');
        return lines
          .map((line, index) => (rawConsole.test(line) ? `${toPosix(file)}:${index + 1}` : null))
          .filter((entry): entry is string => entry !== null);
      });
    expect(offenders, 'Use logger from src/utils/logger.ts. See AGENTS.md.').toEqual([]);
  });
});
