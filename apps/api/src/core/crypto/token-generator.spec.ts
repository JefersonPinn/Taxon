import { describe, expect, it } from 'vitest';
import { base32, RandomTokenGenerator } from './token-generator.js';

describe('tokens opacos', () => {
  it('base32 segue a RFC 4648, sem preenchimento', () => {
    expect(base32(Buffer.from(''))).toBe('');
    expect(base32(Buffer.from('f'))).toBe('MY');
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32(Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff]))).toBe('77777777');
  });

  it('o token curto tem 128 bits em base32 (26 caracteres) e não se repete', () => {
    const gerador = new RandomTokenGenerator();

    const a = gerador.opaqueBase32();
    const b = gerador.opaqueBase32();

    expect(a).toMatch(/^[A-Z2-7]{26}$/);
    expect(a).not.toBe(b);
  });

  it('o token padrão tem 256 bits em base64url', () => {
    expect(new RandomTokenGenerator().opaque()).toMatch(/^[\w-]{43}$/);
  });
});
