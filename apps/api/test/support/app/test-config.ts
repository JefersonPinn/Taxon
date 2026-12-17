import { generateKeyPairSync, randomBytes } from 'node:crypto';
import type { AppConfig } from '../../../src/core/config/config.js';
import { testServerUrl, urlForDatabase } from '../db/urls.js';

/** Chaves efêmeras do processo de teste — nunca as do .env. */
export const TEST_JWT_PRIVATE_KEY = generateKeyPairSync('ed25519').privateKey.export({
  type: 'pkcs8',
  format: 'pem',
});
export const TEST_MFA_ENCRYPTION_KEY = randomBytes(32);
export const TEST_KMS_MASTER_KEY = randomBytes(32);

/** Config da API para testes, apontando para o banco do arquivo de teste. */
export function testAppConfig(database = 'postgres'): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    databaseUrl: urlForDatabase(testServerUrl(), database),
    jwtPrivateKey: TEST_JWT_PRIVATE_KEY,
    mfaEncryptionKey: TEST_MFA_ENCRYPTION_KEY,
    kmsLocalMasterKey: TEST_KMS_MASTER_KEY,
  };
}
