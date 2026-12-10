import js from '@eslint/js';

export default [
  { ignores: ['themes/', 'node_modules/', '*.vsix'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { console: 'readonly', process: 'readonly' },
    },
  },
];
