import { describe, expect, it } from 'vitest';
import {
  loginRequestSchema,
  mfaVerifyRequestSchema,
  stepUpRequestSchema,
  switchTenantRequestSchema,
} from './schemas.js';

describe('schemas de entrada do login', () => {
  it('login exige e-mail válido e senha não vazia', () => {
    expect(loginRequestSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
    expect(loginRequestSchema.safeParse({ email: 'a@', password: 'x' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });

  it('login limita o tamanho da senha (evita hash de entradas enormes)', () => {
    expect(
      loginRequestSchema.safeParse({ email: 'a@b.com', password: 'x'.repeat(1025) }).success,
    ).toBe(false);
  });

  it('verificação de MFA exige token e código de 6 dígitos', () => {
    expect(mfaVerifyRequestSchema.safeParse({ token: 't', code: '123456' }).success).toBe(true);
    expect(mfaVerifyRequestSchema.safeParse({ token: 't', code: '12345' }).success).toBe(false);
    expect(mfaVerifyRequestSchema.safeParse({ token: '', code: '123456' }).success).toBe(false);
  });

  it.each(['1234567', 'a123456', '123456a'])('recusa código de MFA %s', (code) => {
    expect(mfaVerifyRequestSchema.safeParse({ token: 't', code }).success).toBe(false);
  });

  it.each([
    ['123456', true],
    ['12345', false],
    ['1234567', false],
    ['a12345', false],
  ] as const)('step-up com código %s é %s', (code, valido) => {
    expect(stepUpRequestSchema.safeParse({ code }).success).toBe(valido);
  });

  it('troca de tenant exige tenantId uuid; token de seleção é opcional', () => {
    const tenantId = '0190a000-0000-7000-8000-000000000002';

    expect(switchTenantRequestSchema.safeParse({ tenantId }).success).toBe(true);
    expect(
      switchTenantRequestSchema.safeParse({ tenantId, selectionToken: 'eyJ.abc.def' }).success,
    ).toBe(true);
    expect(switchTenantRequestSchema.safeParse({ tenantId, selectionToken: '' }).success).toBe(
      false,
    );
    expect(switchTenantRequestSchema.safeParse({ tenantId: 'x' }).success).toBe(false);
  });
});
