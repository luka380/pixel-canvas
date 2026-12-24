import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import vue from 'eslint-plugin-vue'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['**/dist/', 'test-results/', 'playwright-report/']),
  js.configs.recommended,
  tseslint.configs.strict,
  vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  { files: ['frontend/**'], languageOptions: { globals: globals.browser } },
  { files: ['*.js', 'backend/**', 'e2e/**'], languageOptions: { globals: globals.node } },
  {
    rules: {
      // Used where the code before it makes sure that there is a value, for example for indexes in range.
      '@typescript-eslint/no-non-null-assertion': 'off',
      // TypeORM describes its tables with classes, and the migrations follow the same pattern.
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
  prettier,
])
