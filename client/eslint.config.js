import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // Vendor scripts are copied unchanged from the purchased Orvexa template.
  // They are not React application source and must not be linted as ESM.
  // The pagination audit harness is a dev-only print test page (no export, so
  // it cannot satisfy the react-refresh rule); it is not application source.
  globalIgnores(['dist', 'scripts/vendor/**', 'src/features/hr/pagination-audit/**']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
      },
    },
  },
])
