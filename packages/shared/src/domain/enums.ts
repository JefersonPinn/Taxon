/**
 * Enumerações do domínio (PLANEJAMENTO §7–§9). Valores em português, exatamente como
 * aparecem em laudo e auditoria. São a fonte única dos CHECKs do banco e dos schemas Zod.
 */

export const MEMBER_TYPES = ['LAB', 'CLINIC'] as const;
export type MemberType = (typeof MEMBER_TYPES)[number];

export const RECORD_STATUSES = ['ATIVO', 'INATIVO'] as const;
export type RecordStatus = (typeof RECORD_STATUSES)[number];

export const SCOPE_TYPES = ['TENANT', 'LAB_UNIT', 'CLINIC', 'CLINIC_BRANCH'] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export const CREDENTIAL_STATUSES = ['PENDENTE', 'VERIFICADA', 'SUSPENSA', 'EXPIRADA'] as const;
export type CredentialStatus = (typeof CREDENTIAL_STATUSES)[number];

export const BILLING_MODES = ['CONSOLIDATED', 'BY_BRANCH'] as const;
export type BillingMode = (typeof BILLING_MODES)[number];

export const HEADER_MODES = ['LAB_DEFAULT', 'CO_BRANDED', 'CLINIC_TOP'] as const;
export type HeaderMode = (typeof HEADER_MODES)[number];

export const PATIENT_SEXES = ['M', 'F', 'UNKNOWN'] as const;
export type PatientSex = (typeof PATIENT_SEXES)[number];

export const RANGE_SEXES = ['M', 'F', 'ANY'] as const;
export type RangeSex = (typeof RANGE_SEXES)[number];

export const RESULT_TYPES = ['NUMERIC', 'QUALITATIVE', 'TEXT', 'CALCULATED'] as const;
export type ResultType = (typeof RESULT_TYPES)[number];

export const RANGE_STATUSES = [
  'OK',
  'ABAIXO',
  'ACIMA',
  'CRITICO_BAIXO',
  'CRITICO_ALTO',
  'ALTERADO',
  'SEM_REFERENCIA',
  'NAO_APLICAVEL',
] as const;
export type RangeStatus = (typeof RANGE_STATUSES)[number];

export const ORDER_PRIORITIES = ['ROTINA', 'URGENTE'] as const;
export type OrderPriority = (typeof ORDER_PRIORITIES)[number];

export const ORDER_STATUSES = [
  'SOLICITADO',
  'AGUARDANDO_COLETA',
  'EM_ANALISE',
  'CONCLUIDO',
  'CANCELADO',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_ITEM_STATUSES = [
  'PENDENTE',
  'EM_ANALISE',
  'AGUARDANDO_RECOLETA',
  'AGUARDANDO_LIBERACAO',
  'LIBERADO',
  'CANCELADO',
] as const;
export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];

export const SAMPLE_STATUSES = [
  'RECEBIDA',
  'EM_TRANSITO',
  'EM_PROCESSAMENTO',
  'REJEITADA',
  'DESCARTADA',
] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

export const SAMPLE_REJECTION_REASONS = [
  'HEMOLISE',
  'LIPEMIA',
  'VOLUME_INSUFICIENTE',
  'TUBO_INADEQUADO',
  'IDENTIFICACAO_ILEGIVEL',
  'TEMPO_EXCEDIDO',
  'OUTRO',
] as const;
export type SampleRejectionReason = (typeof SAMPLE_REJECTION_REASONS)[number];

export const CUSTODY_EVENT_TYPES = [
  'RECEBIDA',
  'ENVIADA',
  'RECEBIDA_NA_UNIDADE',
  'ALIQUOTADA',
  'REJEITADA',
  'DESCARTADA',
] as const;
export type CustodyEventType = (typeof CUSTODY_EVENT_TYPES)[number];

export const SIGNATURE_METHODS = ['ADVANCED_PLATFORM', 'ICP_BRASIL_PADES'] as const;
export type SignatureMethod = (typeof SIGNATURE_METHODS)[number];

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL', 'WHATSAPP'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const BILLING_BATCH_STATUSES = ['DRAFT', 'CLOSED', 'VOID'] as const;
export type BillingBatchStatus = (typeof BILLING_BATCH_STATUSES)[number];

export const ACCESS_LOG_ACTIONS = ['VIEW', 'DOWNLOAD', 'VERIFY_PUBLIC'] as const;
export type AccessLogAction = (typeof ACCESS_LOG_ACTIONS)[number];

export const CONSENT_ACTIONS = ['GRANTED', 'REVOKED'] as const;
export type ConsentAction = (typeof CONSENT_ACTIONS)[number];
