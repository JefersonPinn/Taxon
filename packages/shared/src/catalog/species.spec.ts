import { describe, expect, it } from 'vitest';
import { createSpeciesRequestSchema, updateSpeciesRequestSchema } from './species.js';

describe('createSpeciesRequestSchema', () => {
  it('remove espaços das bordas do nome', () => {
    expect(createSpeciesRequestSchema.parse({ commonName: '  Cão ' })).toEqual({
      commonName: 'Cão',
    });
  });

  it('aceita nome científico opcional ou nulo', () => {
    expect(
      createSpeciesRequestSchema.parse({ commonName: 'Cão', scientificName: ' Canis lupus ' }),
    ).toEqual({ commonName: 'Cão', scientificName: 'Canis lupus' });
    expect(createSpeciesRequestSchema.parse({ commonName: 'Cão', scientificName: null })).toEqual({
      commonName: 'Cão',
      scientificName: null,
    });
  });

  it.each([
    ['sem nome', {}],
    ['nome vazio', { commonName: '  ' }],
    ['nome longo demais', { commonName: 'x'.repeat(101) }],
    ['nome científico vazio', { commonName: 'Cão', scientificName: ' ' }],
    ['campo desconhecido', { commonName: 'Cão', tenantId: 'x' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(createSpeciesRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('updateSpeciesRequestSchema', () => {
  it('aceita alteração parcial', () => {
    expect(updateSpeciesRequestSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it.each([
    ['corpo vazio', {}],
    ['nome vazio', { commonName: '' }],
    ['isActive não booleano', { isActive: 'false' }],
    ['campo desconhecido', { id: 'x' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateSpeciesRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
