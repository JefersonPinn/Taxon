import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LocalKms, RecordCipher } from './envelope.js';
import { SecretDecryptionError } from './secret-cipher.js';

describe('LocalKms', () => {
  it('embrulha e desembrulha uma chave no mesmo contexto', async () => {
    const kms = new LocalKms(randomBytes(32));
    const chave = randomBytes(32);

    const embrulhada = await kms.wrap(chave, 'tenant:a');

    expect(embrulhada.equals(chave)).toBe(false);
    expect((await kms.unwrap(embrulhada, 'tenant:a')).equals(chave)).toBe(true);
  });

  it('não desembrulha em outro contexto nem com outra chave mestra', async () => {
    const kms = new LocalKms(randomBytes(32));
    const embrulhada = await kms.wrap(randomBytes(32), 'tenant:a');

    await expect(kms.unwrap(embrulhada, 'tenant:b')).rejects.toThrow(SecretDecryptionError);
    await expect(new LocalKms(randomBytes(32)).unwrap(embrulhada, 'tenant:a')).rejects.toThrow(
      SecretDecryptionError,
    );
  });
});

describe('RecordCipher', () => {
  const registro = 'tutor-1';

  it('cifra e decifra cada campo do registro; nulo continua nulo', () => {
    const cifra = new RecordCipher(randomBytes(32), registro);

    const telefone = cifra.seal('phone', '11987654321');

    expect(telefone?.toString('utf8')).not.toContain('987654321');
    expect(cifra.open('phone', telefone ?? null)).toBe('11987654321');
    expect(cifra.seal('email', null)).toBeNull();
    expect(cifra.open('email', null)).toBeNull();
  });

  it('o cifrado de um campo não abre como outro campo nem em outro registro', () => {
    const chave = randomBytes(32);
    const telefone = new RecordCipher(chave, registro).seal('phone', '11987654321') ?? null;

    expect(() => new RecordCipher(chave, registro).open('email', telefone)).toThrow(
      SecretDecryptionError,
    );
    expect(() => new RecordCipher(chave, 'tutor-2').open('phone', telefone)).toThrow(
      SecretDecryptionError,
    );
  });

  it('sem a chave do registro (destruída), o campo fica ilegível', () => {
    const telefone = new RecordCipher(randomBytes(32), registro).seal('phone', '11987654321');

    expect(() =>
      new RecordCipher(randomBytes(32), registro).open('phone', telefone ?? null),
    ).toThrow(SecretDecryptionError);
  });
});
