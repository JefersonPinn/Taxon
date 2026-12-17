import { describe, expect, it } from 'vitest';
import { cnpjSchema } from './cnpj.js';

describe('cnpjSchema', () => {
  it.each([
    ['numérico com máscara', '11.222.333/0001-81', '11222333000181'],
    ['numérico sem máscara', '11222333000181', '11222333000181'],
    ['com dígito 0 por resto 1', '11222333001404', '11222333001404'],
    ['com dígito 0 por resto 0', '11222333000505', '11222333000505'],
    ['com dígito 9 por resto 2', '11222333000696', '11222333000696'],
    ['alfanumérico do exemplo da Receita', '12.ABC.345/01DE-35', '12ABC34501DE35'],
    ['alfanumérico em minúsculas', ' 12abc34501de35 ', '12ABC34501DE35'],
  ])('aceita CNPJ %s e guarda só os 14 caracteres', (_caso, entrada, guardado) => {
    expect(cnpjSchema.parse(entrada)).toBe(guardado);
  });

  it.each([
    ['primeiro dígito verificador errado', '11222333000191'],
    ['segundo dígito verificador errado', '11222333000182'],
    ['dígito verificador com letra', '12ABC34501DE3A'],
    ['curto demais', '1122233300018'],
    ['longo demais', '112223330001810'],
    ['caractere especial no meio', '11222333#00181'],
    ['todos os caracteres iguais', '00000000000000'],
    ['vazio', ''],
  ])('recusa %s', (_caso, entrada) => {
    expect(cnpjSchema.safeParse(entrada).success).toBe(false);
  });
});
