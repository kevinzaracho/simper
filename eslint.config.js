import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.turbo/**',
      'tools/screenshots/out/**',
      '**/playwright-report/**',
      '**/test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        URL: 'readonly',
        // A screenshot script is half Node and half browser: everything inside
        // a `page.evaluate()` callback runs in the page, so these are as real
        // there as `process` is outside it. `window` was already here for that
        // reason; `hud.mjs` and `night.mjs` reach for four more and were
        // failing lint on the branch for it.
        window: 'readonly',
        document: 'readonly',
        getComputedStyle: 'readonly',
        performance: 'readonly',
        requestAnimationFrame: 'readonly',
        // `diff.mjs` decodes two PNGs in a page, because Node has no image
        // decoder and this repo has no image dependency to add one
        Image: 'readonly',
      },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Dependency direction: headless packages never import UI/rendering tech.
    // If this rule fires, move the code — do not silence the rule.
    files: [
      'packages/core/**/*.ts',
      'packages/content/**/*.ts',
      'packages/nav/**/*.ts',
      'packages/save/**/*.ts',
      'packages/procgen/**/*.ts',
      'packages/testkit/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'headless packages must stay React-free' },
            { name: 'react-dom', message: 'headless packages must stay React-free' },
            { name: 'three', message: 'headless packages must stay three-free' },
            { name: 'zustand', message: 'the store bridge lives in apps/game only' },
            { name: '@simper/renderer', message: 'dependency direction violation' },
            { name: '@simper/ui', message: 'dependency direction violation' },
          ],
          patterns: [
            { group: ['@react-three/*'], message: 'headless packages must stay R3F-free' },
          ],
        },
      ],
    },
  },
  {
    // The UI package is presentational: no store, no sim, no three.
    files: ['packages/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'zustand', message: 'UI takes props/callbacks, never the store' },
            { name: 'three', message: 'UI is DOM-only' },
            { name: '@simper/core', message: 'UI must not depend on the simulation' },
          ],
        },
      ],
    },
  },
  prettier,
)
