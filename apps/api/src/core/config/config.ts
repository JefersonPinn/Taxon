import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

function ehChaveEd25519(pem: string): boolean {
  try {
    return createPrivateKey(pem).asymmetricKeyType === 'ed25519';
  } catch {
    return false;
  }
}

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
});

export interface AppConfig {
  readonly nodeEnv: z.infer<typeof envSchema>['NODE_ENV'];
  readonly port: number;
  readonly databaseUrl: string;
  /** PEM PKCS#8 Ed25519 que assina o access JWT (PLANEJAMENTO §5.2). */
  readonly jwtPrivateKey: string;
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
  const { NODE_ENV, PORT, DATABASE_URL, AUTH_JWT_PRIVATE_KEY } = resultado.data;
  return {
    nodeEnv: NODE_ENV,
    port: PORT,
    databaseUrl: DATABASE_URL,
    jwtPrivateKey: AUTH_JWT_PRIVATE_KEY,
  };
}
