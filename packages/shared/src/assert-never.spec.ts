import { describe, expect, it } from 'vitest';
import { assertNever } from './assert-never.js';

describe('assertNever', () => {
  it('lança erro informando o valor inesperado quando um caso não é tratado', () => {
    const valorInesperado = 'NAO_MAPEADO' as never;

    expect(() => assertNever(valorInesperado)).toThrow('Caso não tratado: "NAO_MAPEADO"');
  });
});
