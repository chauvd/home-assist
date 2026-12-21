const checkOnly = process.env.CI === 'true';
const format = checkOnly ? 'prettier --check' : 'prettier --write';

export default {
  '*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}': [
    checkOnly ? 'eslint' : 'eslint --fix',
    format,
  ],
  '*.{json,css,html,md,yaml,yml}': format,
};
