import type { TutorView } from '@taxon/shared';
import type { TenantKeyring } from '../../../core/crypto/personal-data-keys.js';
import type { StoredTutor } from '../domain/ports.js';

/** Campos pessoais do tutor gravados cifrados (PLANEJAMENTO §4.1). */
export const CAMPOS_PESSOAIS = ['phone', 'email'] as const;

/** Abre o tutor gravado com a chave dele; sem chave, não há campo pessoal gravado. */
export function revealTutor(keyring: TenantKeyring, t: StoredTutor): TutorView {
  const cifra = t.dekEnc === null ? null : keyring.openRecord(t.id, t.dekEnc);
  return {
    id: t.id,
    clinicId: t.clinicId,
    name: t.name,
    phone: cifra?.open('phone', t.phoneEnc) ?? null,
    email: cifra?.open('email', t.emailEnc) ?? null,
    notes: t.notes,
  };
}

/** Na auditoria, os campos pessoais entram só cifrados (RN-LGPD-02). */
export const cifradoNaAuditoria = (valor: Buffer | null): string | null =>
  valor === null ? null : valor.toString('base64');
