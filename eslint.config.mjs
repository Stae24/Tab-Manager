import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

// Project rules mirror the matching sections of AGENTS.md.

const NO_AS_ANY = {
  selector: "TSAsExpression[typeAnnotation.type='TSAnyKeyword']",
  message: 'Do not use `as any`. Use a proper type (see AGENTS.md).',
};

const NO_CHROME_DIRECT = [
  {
    selector: "MemberExpression[object.name='chrome']",
    message: 'Do not call chrome.* directly. Use a service in src/services/ (see AGENTS.md).',
  },
  {
    selector: "MemberExpression[object.name='global'][property.name='chrome']",
    message: 'Do not call chrome.* directly. Use a service in src/services/ (see AGENTS.md).',
  },
  {
    selector: "MemberExpression[object.name='globalThis'][property.name='chrome']",
    message: 'Do not call chrome.* directly. Use a service in src/services/ (see AGENTS.md).',
  },
  {
    selector: "TSAsExpression[expression.name='chrome']",
    message: 'Do not call chrome.* directly. Use a service in src/services/ (see AGENTS.md).',
  },
];

const TEST_ASMOCK_RULES = [
  {
    selector:
      "CallExpression[callee.object.name='vi'][callee.property.name='mocked'] Identifier[name='chrome']",
    message:
      'Use asMock(chrome...) for Chrome API mocks instead of vi.mocked(chrome...) (see AGENTS.md).',
  },
  {
    selector: "TSAsExpression[typeAnnotation.typeName.name='MockFn']",
    message: 'Use asMock(chrome...) instead of casting to MockFn (see AGENTS.md).',
  },
  {
    selector: "TSAsExpression[typeAnnotation.typeName.name='ReturnType'] Identifier[name='chrome']",
    message: 'Use asMock(chrome...) instead of casting Chrome APIs (see AGENTS.md).',
  },
  {
    selector: "VariableDeclarator[id.name='asMock']",
    message:
      "Import { asMock } from 'src/test-utils/asMock' instead of defining a local copy (see AGENTS.md).",
  },
  {
    selector: "FunctionDeclaration[id.name='asMock']",
    message:
      "Import { asMock } from 'src/test-utils/asMock' instead of defining a local copy (see AGENTS.md).",
  },
  {
    selector: "TSTypeAliasDeclaration[id.name='MockFn']",
    message:
      "Import { MockFn } from 'src/test-utils/asMock' instead of defining a local copy (see AGENTS.md).",
  },
];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-firefox/**',
      'node_modules/**',
      'coverage/**',
      'e2e/test-results/**',
      'e2e/playwright-report/**',
      'TidyTabGroups/**',
    ],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts', 'e2e/**/*.ts'],
    extends: [tseslint.configs.base],
    plugins: { '@typescript-eslint': tseslint.plugin, 'react-hooks': reactHooks },
    rules: {
      // AGENTS.md "TypeScript": no @ts-ignore, @ts-expect-error needs a reason.
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-expect-error': 'allow-with-description',
          minimumDescriptionLength: 3,
        },
      ],
      'no-restricted-syntax': ['error', NO_AS_ANY],
    },
  },
  {
    // AGENTS.md "TypeScript": flag unused variables in app code.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    // Type-aware checks on app code (tests keep legacy patterns for now).
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // AGENTS.md "TypeScript": no `any` in app code.
      '@typescript-eslint/no-explicit-any': 'error',
      // AGENTS.md "TypeScript": do not drop promise results.
      '@typescript-eslint/no-floating-promises': 'error',
      // React event props often accept async handlers; ignore those.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    // Test, benchmark, and E2E code keeps legacy patterns for now.
    files: ['src/**/__tests__/**', 'src/**/*.test.{ts,tsx}', 'tests/**/*.ts', 'e2e/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
    },
  },
  {
    // AGENTS.md "Logging": use logger instead of raw console calls.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-console': 'error',
    },
  },
  {
    // logger.ts implements the logger; tests spy on console on purpose.
    files: ['src/utils/logger.ts', 'src/**/__tests__/**', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-console': 'off',
    },
  },
  {
    // AGENTS.md "Chrome API": only services and entry points may access chrome directly.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', NO_AS_ANY, ...NO_CHROME_DIRECT],
    },
  },
  {
    // Allowed chrome.* users: services, entry points, browser detection, and test helpers.
    files: [
      'src/services/**',
      'src/background.ts',
      'src/contentScript.ts',
      'src/utils/browser.ts',
      'src/test-utils/**',
      'src/**/__tests__/**',
      'src/**/*.test.{ts,tsx}',
    ],
    rules: {
      'no-restricted-syntax': ['error', NO_AS_ANY],
    },
  },
  {
    // AGENTS.md "TypeScript": use asMock() for Chrome API mocks in tests.
    files: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    rules: {
      'no-restricted-syntax': ['error', NO_AS_ANY, ...TEST_ASMOCK_RULES],
    },
  },
  {
    // React hooks are checked on React source only; E2E fixtures have a Playwright `use` helper.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  }
);
