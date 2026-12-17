import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const pem = (tipo: 'ed25519' | 'x25519') =>
  generateKeyPairSync(tipo as 'ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });

const CHAVE = pem('ed25519');
const CHAVE_MFA = randomBytes(32);
const CHAVE_KMS = randomBytes(32);

const ENV_VALIDO = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://taxon:senha@localhost:5432/taxon',
  AUTH_JWT_PRIVATE_KEY: CHAVE,
  AUTH_MFA_ENCRYPTION_KEY: CHAVE_MFA.toString('base64'),
  KMS_LOCAL_MASTER_KEY: CHAVE_KMS.toString('base64'),
};

describe('loadConfig', () => {
  it('carrega a configuração tipada a partir de um env válido, aplicando padrões', () => {
    const config = loadConfig(ENV_VALIDO);

    expect(config).toEqual({
      nodeEnv: 'development',
      port: 3000,
      databaseUrl: 'postgres://taxon:senha@localhost:5432/taxon',
      jwtPrivateKey: CHAVE,
      mfaEncryptionKey: CHAVE_MFA,
      kmsLocalMasterKey: CHAVE_KMS,
    });
  });

  it.each([
    ['ausente', undefined],
    ['com tamanho errado', randomBytes(16).toString('base64')],
    ['fora de base64', '!'.repeat(44)],
  ])('recusa chave de cifra do MFA %s, sem expor o valor', (_caso, valor) => {
    expect(() => loadConfig({ ...ENV_VALIDO, AUTH_MFA_ENCRYPTION_KEY: valor })).toThrow(
      /^Configuração inválida — AUTH_MFA_ENCRYPTION_KEY: deve ter 32 bytes em base64$/,
    );
  });

  it.each([
    ['ausente', undefined],
    ['com tamanho errado', randomBytes(16).toString('base64')],
  ])('recusa chave mestra do KMS local %s, sem expor o valor', (_caso, valor) => {
    expect(() => loadConfig({ ...ENV_VALIDO, KMS_LOCAL_MASTER_KEY: valor })).toThrow(
      /^Configuração inválida — KMS_LOCAL_MASTER_KEY: deve ter 32 bytes em base64$/,
    );
  });

  it('aceita a chave do JWT com quebras de linha escapadas (\\n), como vem de um .env', () => {
    const escapada = CHAVE.replaceAll('\n', '\\n');

    expect(loadConfig({ ...ENV_VALIDO, AUTH_JWT_PRIVATE_KEY: escapada }).jwtPrivateKey).toBe(CHAVE);
  });

  it('recusa iniciar sem a chave do JWT', () => {
    expect(() => loadConfig({ ...ENV_VALIDO, AUTH_JWT_PRIVATE_KEY: undefined })).toThrow(
      /AUTH_JWT_PRIVATE_KEY/,
    );
  });

  it('recusa chave do JWT que não seja Ed25519, sem expor o valor', () => {
    const outra = pem('x25519');

    expect(() => loadConfig({ ...ENV_VALIDO, AUTH_JWT_PRIVATE_KEY: outra })).toThrow(
      /^Configuração inválida — AUTH_JWT_PRIVATE_KEY: deve ser uma chave privada Ed25519 em PEM$/,
    );
  });

  it('recusa chave do JWT que não seja PEM', () => {
    expect(() => loadConfig({ ...ENV_VALIDO, AUTH_JWT_PRIVATE_KEY: 'segredo' })).toThrow(
      /^Configuração inválida — AUTH_JWT_PRIVATE_KEY: deve ser uma chave privada Ed25519 em PEM$/,
    );
  });

  it('converte PORT para número', () => {
    expect(loadConfig({ ...ENV_VALIDO, PORT: '8080' }).port).toBe(8080);
  });

  it('recusa iniciar sem DATABASE_URL, informando a variável ausente', () => {
    expect(() => loadConfig({ NODE_ENV: 'development' })).toThrow(/DATABASE_URL/);
  });

  it('recusa DATABASE_URL que não seja postgres', () => {
    expect(() => loadConfig({ ...ENV_VALIDO, DATABASE_URL: 'mysql://x@y/z' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('recusa NODE_ENV desconhecido', () => {
    expect(() => loadConfig({ ...ENV_VALIDO, NODE_ENV: 'qa' })).toThrow(/NODE_ENV/);
  });

  it('não expõe o valor de DATABASE_URL na mensagem de erro', () => {
    let mensagem = '';
    try {
      loadConfig({ ...ENV_VALIDO, DATABASE_URL: 'mysql://usuario:segredo@y/z' });
    } catch (erro) {
      mensagem = erro instanceof Error ? erro.message : String(erro);
    }

    expect(mensagem).toMatch(/DATABASE_URL/);
    expect(mensagem).not.toContain('segredo');
  });
});
