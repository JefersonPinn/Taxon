import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { mensagemPtBr } from './zod-pt-br';

const mensagem = (schema: z.ZodType, valor: unknown) =>
  schema.safeParse(valor, { error: mensagemPtBr }).error?.issues[0]?.message;

describe('mensagens de validação em pt-BR', () => {
  it.each([
    ['texto vazio', z.string().min(1), '', 'Campo obrigatório.'],
    ['texto curto', z.string().min(15), 'abc', 'Use pelo menos 15 caracteres.'],
    ['texto longo', z.string().max(3), 'abcd', 'Use no máximo 3 caracteres.'],
    ['ausente', z.string(), undefined, 'Campo obrigatório.'],
    ['e-mail', z.email(), 'x', 'E-mail inválido.'],
    ['formato', z.string().regex(/^\d{6}$/), 'x', 'Formato inválido.'],
    ['número pequeno', z.number().min(1), 0, 'Informe um valor a partir de 1.'],
    ['número grande', z.number().max(24), 25, 'Informe um valor até 24.'],
    ['opção', z.enum(['A']), 'B', 'Escolha uma opção válida.'],
  ])('%s', (_caso, schema, valor, esperado) => {
    expect(mensagem(schema, valor)).toBe(esperado);
  });

  it('outros casos caem numa mensagem genérica', () => {
    expect(mensagem(z.strictObject({}), { a: 1 })).toBe('Valor inválido.');
  });
});
