import { describe, expect, it } from 'vitest';
import { parseResultValue } from './parse-result-value.js';

describe('[RN-RANGE-09] normalização do valor digitado', () => {
  it('normaliza vírgula decimal e preserva o texto original em valueRaw', () => {
    expect(parseResultValue('5,0')).toEqual({ value: '5', valueRaw: '5,0' });
  });

  it('aceita ponto decimal', () => {
    expect(parseResultValue('12.75')).toEqual({ value: '12.75', valueRaw: '12.75' });
  });

  it('aceita valor negativo', () => {
    expect(parseResultValue('-2,5')).toEqual({ value: '-2.5', valueRaw: '-2,5' });
  });

  it('ignora espaços nas bordas, mas preserva o original', () => {
    expect(parseResultValue(' 7,1 ')).toEqual({ value: '7.1', valueRaw: ' 7,1 ' });
  });

  it('preserva dígitos além da precisão do float', () => {
    expect(parseResultValue('0,30000000000000001')).toEqual({
      value: '0.30000000000000001',
      valueRaw: '0,30000000000000001',
    });
  });

  it('nunca usa notação exponencial', () => {
    expect(parseResultValue('0,0000001')?.value).toBe('0.0000001');
  });

  it.each(['', 'abc', '1.234,5', '1e5', ',5', '5,', '5,0,0', 'Infinity', 'NaN'])(
    'rejeita %j',
    (entrada) => {
      expect(parseResultValue(entrada)).toBeNull();
    },
  );
});
