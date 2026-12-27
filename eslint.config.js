import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'evidence/', 'node_modules/'] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    files: ['web/**/*.{js,jsx}'],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
  },
];
