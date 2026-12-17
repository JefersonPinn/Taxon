import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

function ehChaveEd25519(pem: string): boolean {
  try {
    return createPrivateKey(pem).asymmetricKeyType === 'ed25519';
  } catch {
    return false;
  }
}

const CHAVE_AES_INVALIDA = 'deve ter 32 bytes em base64';

const chaveAes = () =>
  z
    .string({ error: CHAVE_AES_INVALIDA })
    .regex(/^[A-Za-z0-9+/]{43}=$/, CHAVE_AES_INVALIDA)
    .transform((valor) => Buffer.from(valor, 'base64'));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z
    .string()
    .refine((valor) => /^postgres(ql)?:\/\//.test(valor), 'deve ser uma URL postgres://'),
  AUTH_JWT_PRIVATE_KEY: z
    .string({ error: 'obrigatória' })
    .transform((valor) => valor.replaceAll('\\n', '\n'))
    .refine(ehChaveEd25519, 'deve ser uma chave privada Ed25519 em PEM'),
  AUTH_MFA_ENCRYPTION_KEY: chaveAes(),
  KMS_LOCAL_MASTER_KEY: chaveAes(),
});

export interface AppConfig {
  readonly nodeEnv: z.infer<typeof envSchema>['NODE_ENV'];
  readonly port: number;
  readonly databaseUrl: string;
  /** PEM PKCS#8 Ed25519 que assina o access JWT (PLANEJAMENTO §5.2). */
  readonly jwtPrivateKey: string;
  /** Chave AES-256 da plataforma que cifra o segredo TOTP dos usuários. */
  readonly mfaEncryptionKey: Buffer;
  /**
   * Chave mestra do KMS local (dev e teste), que embrulha a chave de dados de cada
   * laboratório. Em produção, o KMS real substitui a porta (Fase 8).
   */
  readonly kmsLocalMasterKey: Buffer;
}

export const APP_CONFIG = Symbol('AppConfig');

/**
 * Valida as variáveis de ambiente na inicialização. Falha cedo, citando apenas
 * o nome da variável inválida — nunca o valor (pode conter credenciais).
 */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const resultado = envSchema.safeParse(env);
  if (!resultado.success) {
    const problemas = resultado.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuração inválida — ${problemas}`);
  }
  const d = resultado.data;
  return {
    nodeEnv: d.NODE_ENV,
    port: d.PORT,
    databaseUrl: d.DATABASE_URL,
    jwtPrivateKey: d.AUTH_JWT_PRIVATE_KEY,
    mfaEncryptionKey: d.AUTH_MFA_ENCRYPTION_KEY,
    kmsLocalMasterKey: d.KMS_LOCAL_MASTER_KEY,
  };
}
