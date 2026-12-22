'use strict';
/**
 * eslint.config.js — flat config (ESLint 9).
 *
 * Two runtime worlds in this repo, linted with different rules:
 *   - src/**   — Vite/React renderer bundle. ESM + JSX, browser globals,
 *                react-hooks rules (the whole point of introducing lint —
 *                catches conditional-hook / stale-dependency bugs that
 *                otherwise only surface at runtime).
 *   - electron/**, utils/** — Electron main process. CommonJS, Node globals.
 *
 * Root-level tool configs (vite.config.js, postcss.config.js,
 * tailwind.config.js) are linted with whichever module system they actually
 * use — do NOT assume CommonJS just because package.json has no "type"
 * field; postcss.config.js and vite.config.js are ESM (`export default`).
 */

const js           = require('@eslint/js');
const globals      = require('globals');
const reactHooks   = require('eslint-plugin-react-hooks');
const reactRefresh = require('eslint-plugin-react-refresh');

// Core `no-unused-vars` does not understand JSX: `<TabLayout />` does not
// count as a use, so every imported component is reported as dead. That turns
// the warning list into a trap during cleanup — it invites deleting imports
// that are load-bearing. This rule marks JSX-referenced bindings as used, as
// eslint-plugin-react's jsx-uses-vars does; that one rule was the only reason
// that plugin and its few dozen polyfill packages were installed.
const jsxUsesVars = {
  meta: { type: 'problem', schema: [], docs: { description: 'JSX element names count as uses' } },
  create(context) {
    return {
      JSXOpeningElement(node) {
        let name = node.name;
        if (name.type === 'JSXNamespacedName') return;
        if (name.type === 'JSXIdentifier') {
          if (/^[a-z]/.test(name.name)) return;   // <div>: a tag, not a binding
        } else {
          while (name.type === 'JSXMemberExpression') name = name.object;   // <motion.div>, <Ctx.Provider>
        }
        context.sourceCode.markVariableAsUsed(name.name, node);
      },
    };
  },
};

module.exports = [
  {
    // _backup/** holds inert reference copies of code removed from src/ (see
    // _backup/README.md). Nothing imports it and no config block below claims
    // it, so linting it would only produce parse errors on unclaimed JSX.
    ignores: ['dist/**', 'build/**', 'data/**', 'public/**', 'node_modules/**', '_backup/**'],
  },

  js.configs.recommended,

  // ── Renderer — src/** (ESM, JSX, browser) ─────────────────────────────────
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      // `process` is not injected into the context-isolated renderer, but a
      // few files (Settings.jsx) defensively feature-test it with
      // `typeof process !== 'undefined'` before touching it — declare it so
      // that guard doesn't read as a no-undef error.
      globals: { ...globals.browser, process: 'readonly' },
    },
    plugins: {
      local: { rules: { 'jsx-uses-vars': jsxUsesVars } },
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'local/jsx-uses-vars': 'error',
      // Nothing marks `React` itself as used: the build uses the automatic JSX
      // runtime (@vitejs/plugin-react default), so a bare
      // `import React from 'react'` genuinely is dead and should be reported.
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },

  // ── Electron main process + Node-side utils (CommonJS, require()d) ───────
  {
    files: [
      'electron/**/*.js',
      'scripts/**/*.cjs',
      'eslint.config.js',
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },

  // ── Build/analysis scripts — Node ESM ─────────────────────────────────────
  // scripts/*.mjs run under plain node with `import`, outside both the renderer
  // bundle and the Electron main process. Without their own block they fall
  // through to js.configs.recommended with no globals declared, which reports
  // `console` and `process` as undefined.
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },

  // ── Root-level tool configs — ESM ─────────────────────────────────────────
  {
    files: ['vite.config.js', 'postcss.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },

  // ── Root-level tool configs — CommonJS ────────────────────────────────────
  {
    files: ['tailwind.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
  },
];
