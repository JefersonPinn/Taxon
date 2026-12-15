import { relative } from 'node:path';

// Pacotes com configuração própria de ESLint; o eslint roda de dentro de cada um.
const PACOTES_COM_ESLINT = ['apps/api', 'apps/web', 'packages/shared', 'packages/eslint-config'];

function eslintPorPacote(arquivos) {
  return PACOTES_COM_ESLINT.flatMap((pacote) => {
    const doPacote = arquivos
      .map((f) => relative(process.cwd(), f))
      .filter((f) => f.startsWith(`${pacote}/`))
      .map((f) => relative(pacote, f));
    return doPacote.length === 0
      ? []
      : [
          `pnpm --dir ${pacote} exec eslint --fix --max-warnings=0 --no-warn-ignored ${doPacote.join(' ')}`,
        ];
  });
}

export default {
  '*.{ts,tsx,js,cjs,mjs}': (arquivos) => [
    ...eslintPorPacote(arquivos),
    `prettier --write ${arquivos.join(' ')}`,
  ],
  '*.{json,css,yml,yaml}': 'prettier --write',
};
