/* WP9: إعداد ESLint (flat config) بلا تبعيات تشغيل — قواعد صحة فقط، والميزانية في .lint-budget.json.
   التشغيل: node scripts/lint.mjs (يستعمل eslint المثبّت أو npx في CI). */
export default [
  { ignores: ['node_modules/**', 'js/vendor/**', 'sw.js', 'supabase/functions/capture/**', '**/*.ts'] },
  {
    files: ['js/**/*.js', 'config.js', 'scripts/**/*.mjs', 'supabase/functions/_shared/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-dupe-keys': 'error', 'no-dupe-class-members': 'error', 'no-dupe-else-if': 'error',
      'no-duplicate-case': 'error', 'no-redeclare': 'error', 'no-const-assign': 'error',
      'no-func-assign': 'error', 'no-import-assign': 'error', 'no-self-assign': 'error',
      'no-unreachable': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-negation': 'error',
      'use-isnan': 'error', 'valid-typeof': 'error', 'no-compare-neg-zero': 'error',
      'no-cond-assign': ['error', 'except-parens'], 'no-debugger': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }], 'no-useless-escape': 'error',
    },
  },
];
