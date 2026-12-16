import { describe, expect, it } from 'vitest';
import { PasswordHasher, deriveArgon2id } from './password-hasher.js';

/** Parâmetros baixos para os testes rodarem rápido; o padrão de produção é testado à parte. */
const RAPIDO = { memoryKiB: 64, passes: 1, parallelism: 1 };

describe('PasswordHasher — argon2id nativo em formato PHC (PLANEJAMENTO §5.2)', () => {
  it('deriva conforme o vetor de teste argon2id do RFC 9106 §5.3', async () => {
    const tag = await deriveArgon2id({
      password: Buffer.alloc(32, 0x01),
      salt: Buffer.alloc(16, 0x02),
      secret: Buffer.alloc(8, 0x03),
      associatedData: Buffer.alloc(12, 0x04),
      memoryKiB: 32,
      passes: 3,
      parallelism: 4,
      tagLength: 32,
    });

    expect(tag.toString('hex')).toBe(
      '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
    );
  });

  it('usa por padrão os parâmetros recomendados pela OWASP (19 MiB, t=2, p=1)', async () => {
    const hash = await new PasswordHasher().hash('correta cavalo bateria grampo');

    expect(hash).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
  });

  it('confere a senha correta', async () => {
    const hasher = new PasswordHasher(RAPIDO);

    const hash = await hasher.hash('s3nh@ forte');

    await expect(hasher.verify(hash, 's3nh@ forte')).resolves.toBe(true);
  });

  it('recusa senha errada', async () => {
    const hasher = new PasswordHasher(RAPIDO);

    const hash = await hasher.hash('s3nh@ forte');

    await expect(hasher.verify(hash, 's3nh@ fraca')).resolves.toBe(false);
  });

  it('gera sal aleatório: a mesma senha produz hashes diferentes', async () => {
    const hasher = new PasswordHasher(RAPIDO);

    expect(await hasher.hash('igual')).not.toBe(await hasher.hash('igual'));
  });

  it('confere usando os parâmetros gravados no hash, não os atuais', async () => {
    const antigo = await new PasswordHasher(RAPIDO).hash('senha');

    await expect(
      new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 1 }).verify(antigo, 'senha'),
    ).resolves.toBe(true);
  });

  it('recusa hash adulterado', async () => {
    const hasher = new PasswordHasher(RAPIDO);
    const hash = await hasher.hash('senha');
    const adulterado = hash.slice(0, -2) + (hash.endsWith('AA') ? 'BB' : 'AA');

    await expect(hasher.verify(adulterado, 'senha')).resolves.toBe(false);
  });

  it.each([
    ['vazio', ''],
    [
      'outro algoritmo',
      '$argon2i$v=19$m=64,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
    ],
    [
      'outra versão',
      '$argon2id$v=16$m=64,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
    ],
    [
      'parâmetros faltando',
      '$argon2id$v=19$m=64,t=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
    ],
    [
      'memória absurda',
      '$argon2id$v=19$m=99999999,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g',
    ],
    ['sal curto', '$argon2id$v=19$m=64,t=1,p=1$c2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g'],
    ['texto qualquer', 'nao-e-um-hash'],
  ])('trata hash malformado (%s) como senha incorreta', async (_caso, hash) => {
    await expect(new PasswordHasher(RAPIDO).verify(hash, 'senha')).resolves.toBe(false);
  });

  it('indica rehash quando o hash foi gerado com parâmetros diferentes dos atuais', async () => {
    const antigo = await new PasswordHasher(RAPIDO).hash('senha');
    const atual = new PasswordHasher({ ...RAPIDO, memoryKiB: 128 });

    expect(atual.needsRehash(antigo)).toBe(true);
    expect(atual.needsRehash(await atual.hash('senha'))).toBe(false);
  });
});
