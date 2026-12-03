import js from '@eslint/js';
import babelParser from '@babel/eslint-parser';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const tsxParserOptions = {
  requireConfigFile: false,
  babelOptions: {
    babelrc: false,
    configFile: false,
    parserOpts: {
      plugins: ['typescript', 'jsx'],
    },
  },
};

const tsParserOptions = {
  requireConfigFile: false,
  babelOptions: {
    babelrc: false,
    configFile: false,
    parserOpts: {
      plugins: ['typescript'],
    },
  },
};

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'server.js', 'public/**', 'android/**', 'ios/**'],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    languageOptions: {
      parser: babelParser,
      parserOptions: tsxParserOptions,
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      // TypeScript (`tsc --noEmit`) checks undefined identifiers and type/JSX usage;
      // core JS `no-unused-vars` does not track TypeScript type references or JSX tags.
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-debugger': 'error',
      'eqeqeq': ['error', 'smart'],
      'prefer-const': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['server.ts', 'server/**/*.ts', 'api/**/*.ts', 'scripts/**/*.{ts,mts}', 'tests/**/*.ts'],
    languageOptions: {
      parser: babelParser,
      parserOptions: tsParserOptions,
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-debugger': 'error',
      'eqeqeq': ['error', 'smart'],
      'prefer-const': 'error',
    },
  },
  {
    files: ['supabase/tests/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-debugger': 'error',
      'eqeqeq': ['error', 'smart'],
      'prefer-const': 'error',
    },
  },
];
