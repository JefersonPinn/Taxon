import { describe, expect, it } from 'vitest';
import { Totp } from './totp.js';

/** Segredo do RFC 6238 (Apêndice B): "12345678901234567890" em base32. */
const SEGREDO_RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const em = (segundos: number) => new Date(segundos * 1000);
const totp = new Totp();

describe('Totp — códigos de 6 dígitos, passo de 30 s (RFC 6238)', () => {
  it('aceita o código do vetor de teste do RFC 6238 em T = 59 s', () => {
    expect(totp.verify(SEGREDO_RFC, '287082', em(59))).toBe(true);
  });

  it('aceita o código do passo anterior (tolerância de relógio de 1 passo)', () => {
    expect(totp.verify(SEGREDO_RFC, '287082', em(59 + 30))).toBe(true);
  });

  it('recusa código de dois passos atrás', () => {
    expect(totp.verify(SEGREDO_RFC, '287082', em(59 + 60))).toBe(false);
  });

  it('aceita o vetor de T = 1111111109 s', () => {
    expect(totp.verify(SEGREDO_RFC, '081804', em(1111111109))).toBe(true);
  });

  it.each([
    ['errado', '000000'],
    ['curto', '28708'],
    ['não numérico', '28708a'],
    ['vazio', ''],
  ])('recusa código %s', (_caso, codigo) => {
    expect(totp.verify(SEGREDO_RFC, codigo, em(59))).toBe(false);
  });

  it('gera segredo novo de 160 bits e a URI otpauth:// para o app autenticador', () => {
    const a = totp.generate('vet@clinica.com.br');
    const b = totp.generate('vet@clinica.com.br');

    expect(a.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(a.secret).not.toBe(b.secret);
    expect(a.uri).toBe(
      `otpauth://totp/Taxon:vet%40clinica.com.br?issuer=Taxon&secret=${a.secret}&algorithm=SHA1&digits=6&period=30`,
    );
  });

  it('o segredo gerado confere com o código gerado a partir dele', () => {
    const { secret } = totp.generate('x@y.com');
    const agora = em(1_800_000_000);

    expect(totp.verify(secret, totp.codeAt(secret, agora), agora)).toBe(true);
  });
});
