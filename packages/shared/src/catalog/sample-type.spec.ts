import { describe, expect, it } from 'vitest';
import { createSampleTypeRequestSchema, updateSampleTypeRequestSchema } from './sample-type.js';

describe('createSampleTypeRequestSchema', () => {
  it('remove espaços das bordas dos textos', () => {
    expect(
      createSampleTypeRequestSchema.parse({
        name: ' Soro ',
        container: ' Tubo vermelho ',
        instructions: ' Centrifugar ',
      }),
    ).toEqual({ name: 'Soro', container: 'Tubo vermelho', instructions: 'Centrifugar' });
  });

  it('aceita tubo e instruções nulos', () => {
    expect(
      createSampleTypeRequestSchema.parse({ name: 'Soro', container: null, instructions: null }),
    ).toEqual({ name: 'Soro', container: null, instructions: null });
  });

  it.each([
    ['sem nome', {}],
    ['nome vazio', { name: '  ' }],
    ['nome longo demais', { name: 'x'.repeat(101) }],
    ['tubo vazio', { name: 'Soro', container: ' ' }],
    ['tubo longo demais', { name: 'Soro', container: 'x'.repeat(101) }],
    ['instruções vazias', { name: 'Soro', instructions: ' ' }],
    ['instruções longas demais', { name: 'Soro', instructions: 'x'.repeat(2001) }],
    ['campo desconhecido', { name: 'Soro', tenantId: 'x' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(createSampleTypeRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('updateSampleTypeRequestSchema', () => {
  it('aceita alteração parcial', () => {
    expect(updateSampleTypeRequestSchema.parse({ instructions: null })).toEqual({
      instructions: null,
    });
  });

  it.each([
    ['corpo vazio', {}],
    ['nome nulo', { name: null }],
    ['isActive não booleano', { isActive: 'false' }],
    ['campo desconhecido', { id: 'x' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateSampleTypeRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
