import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z
    .string()
    .refine((valor) => /^postgres(ql)?:\/\//.test(valor), 'deve ser uma URL postgres://'),
});

export interface AppConfig {
  readonly nodeEnv: z.infer<typeof envSchema>['NODE_ENV'];
  readonly port: number;
  readonly databaseUrl: string;
}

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
  const { NODE_ENV, PORT, DATABASE_URL } = resultado.data;
  return { nodeEnv: NODE_ENV, port: PORT, databaseUrl: DATABASE_URL };
}
