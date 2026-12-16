import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SecretCipher, SecretDecryptionError } from './secret-cipher.js';

const CHAVE = randomBytes(32);
const cifra = new SecretCipher(CHAVE);
const SEGREDO = Buffer.from('JBSWY3DPEHPK3PXP');

describe('SecretCipher — AES-256-GCM com chave da plataforma', () => {
  it('decifra o que cifrou, no mesmo contexto', () => {
    const cifrado = cifra.encrypt(SEGREDO, 'user:1');

    expect(cifra.decrypt(cifrado, 'user:1')).toEqual(SEGREDO);
  });

  it('não guarda o segredo em claro e usa IV aleatório', () => {
    const a = cifra.encrypt(SEGREDO, 'user:1');
    const b = cifra.encrypt(SEGREDO, 'user:1');

    expect(a.includes(SEGREDO)).toBe(false);
    expect(a.equals(b)).toBe(false);
  });

  it('recusa decifrar em outro contexto (segredo copiado para outro usuário)', () => {
    const cifrado = cifra.encrypt(SEGREDO, 'user:1');

    expect(() => cifra.decrypt(cifrado, 'user:2')).toThrow(SecretDecryptionError);
  });

  it('recusa conteúdo adulterado', () => {
    const cifrado = cifra.encrypt(SEGREDO, 'user:1');
    const ultimo = cifrado.length - 1;
    cifrado.writeUInt8(cifrado.readUInt8(ultimo) ^ 0xff, ultimo);

    expect(() => cifra.decrypt(cifrado, 'user:1')).toThrow(SecretDecryptionError);
  });

  it('recusa decifrar com outra chave', () => {
    const cifrado = cifra.encrypt(SEGREDO, 'user:1');

    expect(() => new SecretCipher(randomBytes(32)).decrypt(cifrado, 'user:1')).toThrow(
      SecretDecryptionError,
    );
  });

  it.each([
    ['vazio', Buffer.alloc(0)],
    ['curto demais', Buffer.alloc(20)],
    ['versão desconhecida', Buffer.concat([Buffer.from([0x09]), Buffer.alloc(40)])],
  ])('recusa formato inválido (%s)', (_caso, cifrado) => {
    expect(() => cifra.decrypt(cifrado, 'user:1')).toThrow(SecretDecryptionError);
  });

  it('exige chave de 32 bytes', () => {
    expect(() => new SecretCipher(randomBytes(16))).toThrow(/32 bytes/);
  });
});
