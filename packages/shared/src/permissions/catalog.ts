/**
 * Catálogo global de permissões (PLANEJAMENTO §6.3).
 * Fonte única: sincronizado na tabela `permissions` pelo seed e usado pelo front (`can()`).
 */

export const PERMISSION_AUDIENCES = ['LAB', 'CLINIC'] as const;
export type PermissionAudience = (typeof PERMISSION_AUDIENCES)[number];

interface PermissionDefinition {
  readonly code: string;
  readonly audience: PermissionAudience;
  readonly description: string;
  readonly requiresMfa: boolean;
  readonly requiresCredential: boolean;
  /** Reautenticação no ato (step-up de 5 min), além do MFA (PLANEJAMENTO §6.2). */
  readonly requiresStepUp: boolean;
}

const lab = <C extends string>(
  code: C,
  description: string,
  extra: Partial<
    Pick<PermissionDefinition, 'requiresMfa' | 'requiresCredential' | 'requiresStepUp'>
  > = {},
) =>
  ({
    code,
    audience: 'LAB',
    description,
    requiresMfa: false,
    requiresCredential: false,
    requiresStepUp: false,
    ...extra,
  }) as const satisfies PermissionDefinition;

const clinic = <C extends string>(code: C, description: string) =>
  ({
    code,
    audience: 'CLINIC',
    description,
    requiresMfa: false,
    requiresCredential: false,
    requiresStepUp: false,
  }) as const satisfies PermissionDefinition;

export const PERMISSIONS = [
  lab('tenant.settings.manage', 'Configurações do laboratório, cabeçalho padrão e políticas'),
  lab('lab_unit.manage', 'Gerenciar unidades do laboratório'),
  lab('user.manage', 'Convidar, desativar e atribuir perfis a usuários'),
  lab('profile.manage', 'Criar e editar perfis de acesso'),
  lab('credential.verify', 'Verificar credencial profissional (CRMV)'),
  lab('clinic.manage', 'Gerenciar clínicas, filiais e usuários de clínica'),
  lab('catalog.manage', 'Gerenciar espécies, tipos de amostra, analitos e exames'),
  lab('reference_range.manage', 'Gerenciar faixas de referência'),
  lab('price_table.manage', 'Gerenciar tabelas de preço'),
  lab('patient.read', 'Consultar tutores e pacientes'),
  lab('patient.write', 'Cadastrar e editar tutores e pacientes'),
  lab('order.read', 'Consultar pedidos'),
  lab('order.create', 'Abrir pedidos'),
  lab('order.validate', 'Validar pedido (SOLICITADO → AGUARDANDO_COLETA)'),
  lab('order.cancel', 'Cancelar pedido ou item'),
  lab('sample.receive', 'Receber amostra e imprimir etiqueta'),
  lab('sample.transfer', 'Enviar e receber amostras entre unidades'),
  lab('sample.reject', 'Rejeitar amostra'),
  lab('result.enter', 'Digitar e corrigir resultados antes da liberação'),
  lab('result.submit', 'Enviar item para liberação'),
  lab('result.review', 'Conferência independente de resultados'),
  lab('report.sign', 'Assinar e liberar laudo', {
    requiresMfa: true,
    requiresCredential: true,
    requiresStepUp: true,
  }),
  lab('report.amend', 'Retificar laudo', {
    requiresMfa: true,
    requiresCredential: true,
    requiresStepUp: true,
  }),
  lab('report.read', 'Ver laudos'),
  lab('critical.acknowledge', 'Registrar comunicação de valor crítico'),
  lab('billing.read', 'Consultar faturamento'),
  lab('billing.manage', 'Gerar e fechar lotes de faturamento', { requiresMfa: true }),
  lab('audit.read', 'Consultar a trilha de auditoria'),
  lab('support.grant', 'Conceder acesso temporário ao suporte da plataforma'),
  clinic('clinic.patient.read', 'Consultar pacientes da própria clínica'),
  clinic('clinic.patient.write', 'Cadastrar e editar pacientes da própria clínica'),
  clinic('clinic.order.create', 'Abrir pedido'),
  clinic('clinic.order.read', 'Acompanhar pedidos'),
  clinic('clinic.order.cancel', 'Cancelar pedido antes do recebimento da amostra'),
  clinic('clinic.report.read', 'Ver e baixar laudos'),
  clinic('clinic.billing.read', 'Ver demonstrativos de faturamento'),
] as const satisfies readonly PermissionDefinition[];

export type Permission = (typeof PERMISSIONS)[number];
export type PermissionCode = Permission['code'];

export const PERMISSION_CODES: readonly PermissionCode[] = PERMISSIONS.map((p) => p.code);

/** O que o suporte da plataforma pode fazer com uma concessão válida (PLANEJAMENTO §6.2). */
export const SUPPORT_PERMISSIONS: readonly PermissionCode[] = PERMISSIONS.filter(
  (p) => p.audience === 'LAB' && p.code.endsWith('.read'),
).map((p) => p.code);

export function findPermission(code: PermissionCode): Permission {
  const permission = PERMISSIONS.find((p) => p.code === code);
  if (!permission) {
    throw new Error(`Permissão desconhecida: ${code}`);
  }
  return permission;
}
