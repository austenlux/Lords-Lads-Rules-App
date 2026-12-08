module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    // Formatting/style is not enforced repo-wide; lint is for correctness.
    'prettier/prettier': 'off',
    'react-native/no-inline-styles': 'off',
    curly: 'off',
    'dot-notation': 'off',
    // New JSX transform: React import not required.
    'react/react-in-jsx-scope': 'off',
    // TODO: fix remaining hook dependency warnings and restore to 'error'.
    'react-hooks/exhaustive-deps': 'warn',
  },
};
