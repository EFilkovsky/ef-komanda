// Flat config (ESLint 9+). Four of these rules exist because they would have caught real bugs
// in this codebase: see the code review for C2, H1, T1, M2 and the dead-code list.
'use strict';
module.exports = [
  {
    files: ['main.js', 'preload.js', 'src/**/*.js', 'test/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'writable',
        exports: 'writable',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        URLSearchParams: 'readonly',
        AbortSignal: 'readonly',
        URL: 'readonly',
        TextDecoder: 'readonly',
        Response: 'readonly',
      },
    },
    rules: {
      'require-atomic-updates': 'error', // the lost-update race in runNow (T1)
      'consistent-return': 'error', // registerTask returning an object on one path, a Promise on the other (H1)
      'no-prototype-builtins': 'error', // api[name] reaching Object.prototype (M2)
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-undef': 'error',
      'no-fallthrough': 'error',
      'no-self-assign': 'error',
      eqeqeq: ['warn', 'smart'],
    },
  },
  {
    // These tests hold code that runs inside the page (the callbacks handed to page.evaluate),
    // where the browser's names and the app's own exist. no-undef cannot tell the two sides apart.
    files: ['test/ui/**/*.js', 'test/app/**/*.js'],
    rules: { 'no-undef': 'off' },
  },
  {
    files: ['renderer/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        window: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        navigator: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        requestAnimationFrame: 'readonly',
        getSelection: 'readonly',
        innerWidth: 'readonly',
        innerHeight: 'readonly',
        Image: 'readonly',
        FileReader: 'readonly',
        MutationObserver: 'readonly',
        ResizeObserver: 'readonly',
        Event: 'readonly',
        fetch: 'readonly',
      },
    },
    rules: { 'no-undef': 'off', 'no-unused-vars': 'off' }, // the renderer shares globals across files
  },
];
