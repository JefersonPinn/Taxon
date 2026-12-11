import { taxon } from './index.js';

export default [
  { ignores: ['test/fixtures/**'] },
  ...taxon({ tsconfigRootDir: import.meta.dirname }),
];
