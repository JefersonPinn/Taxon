import { z } from 'zod';

/** Entradas das rotas de login (PLANEJAMENTO §6.1), compartilhadas com o front. */

export const loginRequestSchema = z.object({
  email: z.email(),
  /** Limite superior evita gastar argon2 com entradas enormes. */
  password: z.string().min(1).max(1024),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const mfaVerifyRequestSchema = z.object({
  token: z.string().min(1),
  code: z.string().regex(/^\d{6}$/),
});
export type MfaVerifyRequest = z.infer<typeof mfaVerifyRequestSchema>;

/** Reautenticação no ato com o código do autenticador (PLANEJAMENTO §6.2). */
export const stepUpRequestSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export type StepUpRequest = z.infer<typeof stepUpRequestSchema>;

/** Concessão temporária ao suporte da plataforma (PLANEJAMENTO §6.2). */
export const supportGrantRequestSchema = z.object({
  platformAdminUserId: z.uuid(),
  reason: z.string().trim().min(15).max(1000),
  /** Validade máxima de 24 h; a concessão não é revogável antes (tabela append-only). */
  hours: z.number().int().min(1).max(24),
});
export type SupportGrantRequest = z.infer<typeof supportGrantRequestSchema>;

/** Entrada do suporte num laboratório: senha + TOTP a cada entrada, sem sessão longa. */
export const supportEnterRequestSchema = loginRequestSchema.extend({
  code: z.string().regex(/^\d{6}$/),
  tenantId: z.uuid(),
});
export type SupportEnterRequest = z.infer<typeof supportEnterRequestSchema>;

export const switchTenantRequestSchema = z.object({
  tenantId: z.uuid(),
  /** Presente logo após o login com vários vínculos; ausente na troca com access token. */
  selectionToken: z.string().min(1).optional(),
});
export type SwitchTenantRequest = z.infer<typeof switchTenantRequestSchema>;
