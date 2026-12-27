import js from '@eslint/js';
import globals from 'globals';

// The code passed to page.evaluate runs in the browser.
const everywhere = { ...globals.node, ...globals.browser };

export default [
  { ignores: ['dist/', 'evidence/', 'node_modules/'] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  { files: ['e2e/**/*.js', 'art/**/*.mjs'], languageOptions: { globals: everywhere } },
  {
    files: ['web/**/*.{js,jsx}'],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
  },
];
