import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { MUTATION_METADATA, type MutationSpec } from '../../src/core/audit/mutation.decorator.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { StepUpTokenService } from '../../src/core/auth/step-up-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { SecretCipher } from '../../src/core/crypto/secret-cipher.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { MutationFixtureModule } from '../fixtures/mutations/mutation-fixture.module.js';
import { TEST_MFA_ENCRYPTION_KEY, testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Mutacao {
  readonly nome: string;
  readonly spec: MutationSpec;
}

/** Executa a mutação uma vez, pela rota real, e devolve o request id da resposta. */
type Cenario = () => Promise<{ tenant: string; requestId: string }>;

describe('[RN-AUD-02] todo caso de uso @Mutation grava exatamente uma linha de auditoria', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let mutacoes: Mutacao[];

  /** Vínculo LAB com perfil TENANT contendo as permissões dadas. */
  async function tokenCom(tenant: string, permissoes: readonly string[]): Promise<string> {
    const membershipId = await f.membership(tenant);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    return await app
      .get(AccessTokenService)
      .issue({ userId: rows[0]?.user_id ?? '', tenantId: tenant, membershipId });
  }

  /** Como `tokenCom`, com credencial verificada, MFA e step-up (requisitos de `report.sign`). */
  async function assinanteCom(
    tenant: string,
    permissoes: readonly string[],
  ): Promise<{ token: string; stepUp: string }> {
    const membershipId = await f.membership(tenant);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const userId = rows[0]?.user_id ?? '';
    const perfil = await f.accessProfile(tenant, 'LAB');
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    await f.assignProfile(tenant, membershipId, perfil, { scope_type: 'TENANT' });
    await f.credential(tenant, userId);
    await db.owner.query('UPDATE users SET mfa_enabled = true, mfa_secret_enc = $2 WHERE id = $1', [
      userId,
      new SecretCipher(TEST_MFA_ENCRYPTION_KEY).encrypt(
        Buffer.from('segredo', 'utf8'),
        `user:${userId}`,
      ),
    ]);
    return {
      token: await app.get(AccessTokenService).issue({ userId, tenantId: tenant, membershipId }),
      stepUp: await app.get(StepUpTokenService).issue({ userId, membershipId }),
    };
  }

  /** Usuário com vínculo no tenant (credenciais só aparecem para membros). */
  async function membro(tenant: string): Promise<string> {
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [await f.membership(tenant)],
    );
    return rows[0]?.user_id ?? '';
  }

  /** Caso de uso @Mutation novo sem cenário aqui reprova o primeiro teste. */
  const CENARIOS: Record<string, Cenario> = {
    RenomearUnidadeUseCase: async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const resposta = await request(app.getHttpServer())
        .post(`/fx-mutacao/unidades/${unidade}/nome`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['lab_unit.manage'])}`)
        .send({ name: 'Renomeada' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateSupportGrantUseCase: async () => {
      const tenant = await f.tenant();
      const admin = await f.user();
      await db.owner.query("INSERT INTO platform_admins (user_id, level) VALUES ($1, 'SUPPORT')", [
        admin,
      ]);
      const resposta = await request(app.getHttpServer())
        .post('/support-grants')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['support.grant'])}`)
        .send({
          platformAdminUserId: admin,
          reason: 'Investigar divergência no faturamento',
          hours: 2,
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateLabUnitUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/lab-units')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['lab_unit.manage'])}`)
        .send({ code: 'CEN', name: 'Central' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateLabUnitUseCase: async () => {
      const tenant = await f.tenant();
      const unidade = await f.labUnit(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/lab-units/${unidade}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['lab_unit.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateClinicUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/clinics')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['clinic.manage'])}`)
        .send({ legalName: 'Clínica Vet Ltda', tradeName: 'Vet Center' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateClinicUseCase: async () => {
      const tenant = await f.tenant();
      const clinica = await f.clinic(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/clinics/${clinica}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['clinic.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateClinicBranchUseCase: async () => {
      const tenant = await f.tenant();
      const clinica = await f.clinic(tenant);
      const resposta = await request(app.getHttpServer())
        .post(`/clinics/${clinica}/branches`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['clinic.manage'])}`)
        .send({ name: 'Matriz' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateClinicBranchUseCase: async () => {
      const tenant = await f.tenant();
      const clinica = await f.clinic(tenant);
      const filial = await f.branch(tenant, clinica);
      const resposta = await request(app.getHttpServer())
        .patch(`/clinics/${clinica}/branches/${filial}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['clinic.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateProfileUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/profiles')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['profile.manage', 'order.read'])}`)
        .send({ name: 'Recepção', audience: 'LAB', permissions: ['order.read'] });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateProfileUseCase: async () => {
      const tenant = await f.tenant();
      const perfil = await f.accessProfile(tenant, 'LAB');
      const resposta = await request(app.getHttpServer())
        .patch(`/profiles/${perfil}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['profile.manage'])}`)
        .send({ name: 'Renomeado' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ReplaceProfilePermissionsUseCase: async () => {
      const tenant = await f.tenant();
      const perfil = await f.accessProfile(tenant, 'LAB');
      const resposta = await request(app.getHttpServer())
        .put(`/profiles/${perfil}/permissions`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['profile.manage', 'order.read'])}`)
        .send({ permissions: ['order.read'] });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    AssignProfileUseCase: async () => {
      const tenant = await f.tenant();
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant);
      const resposta = await request(app.getHttpServer())
        .post(`/memberships/${vinculo}/profiles`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['user.manage'])}`)
        .send({ profileId: perfil, scopeType: 'TENANT' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    RemoveProfileAssignmentUseCase: async () => {
      const tenant = await f.tenant();
      const perfil = await f.accessProfile(tenant, 'LAB');
      const vinculo = await f.membership(tenant);
      const atribuicao = await f.assignProfile(tenant, vinculo, perfil, { scope_type: 'TENANT' });
      const resposta = await request(app.getHttpServer())
        .delete(`/memberships/${vinculo}/profiles/${atribuicao}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['user.manage'])}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateInvitationUseCase: async () => {
      const tenant = await f.tenant();
      const perfil = await f.accessProfile(tenant, 'LAB');
      const resposta = await request(app.getHttpServer())
        .post('/invitations')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['user.manage'])}`)
        .send({
          email: 'convidada@lab.com',
          memberType: 'LAB',
          profiles: [{ profileId: perfil, scopeType: 'TENANT' }],
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    RevokeInvitationUseCase: async () => {
      const tenant = await f.tenant();
      const token = await tokenCom(tenant, ['user.manage']);
      const perfil = await f.accessProfile(tenant, 'LAB');
      const criado = await request(app.getHttpServer())
        .post('/invitations')
        .set('Authorization', `Bearer ${token}`)
        .send({
          email: 'revogada@lab.com',
          memberType: 'LAB',
          profiles: [{ profileId: perfil, scopeType: 'TENANT' }],
        });
      const { id } = criado.body as { id: string };
      const resposta = await request(app.getHttpServer())
        .post(`/invitations/${id}/revoke`)
        .set('Authorization', `Bearer ${token}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateMembershipStatusUseCase: async () => {
      const tenant = await f.tenant();
      const vinculo = await f.membership(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/users/${vinculo}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['user.manage'])}`)
        .send({ status: 'INATIVO' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateCredentialUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/credentials')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['user.manage'])}`)
        .send({ membershipId: await f.membership(tenant), uf: 'SP', number: '12345' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    VerifyCredentialUseCase: async () => {
      const tenant = await f.tenant();
      const credencial = await f.credential(tenant, await membro(tenant), { status: 'PENDENTE' });
      const resposta = await request(app.getHttpServer())
        .post(`/credentials/${credencial}/verify`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['credential.verify'])}`)
        .send({});
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    SuspendCredentialUseCase: async () => {
      const tenant = await f.tenant();
      const credencial = await f.credential(tenant, await membro(tenant));
      const resposta = await request(app.getHttpServer())
        .post(`/credentials/${credencial}/suspend`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['credential.verify'])}`)
        .send({ reason: 'Registro cancelado no conselho regional' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreatePriceTableUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/price-tables')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['price_table.manage'])}`)
        .send({ name: 'Balcão', isDefault: true });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdatePriceTableUseCase: async () => {
      const tenant = await f.tenant();
      const tabela = await f.priceTable(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/price-tables/${tabela}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['price_table.manage'])}`)
        .send({ isDefault: true });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    SetPriceUseCase: async () => {
      const tenant = await f.tenant();
      const tabela = await f.priceTable(tenant);
      const resposta = await request(app.getHttpServer())
        .post(`/price-tables/${tabela}/items`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['price_table.manage'])}`)
        .send({ examId: await f.exam(tenant), price: '25' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ClosePriceUseCase: async () => {
      const tenant = await f.tenant();
      const token = await tokenCom(tenant, ['price_table.manage']);
      const tabela = await f.priceTable(tenant);
      const criado = await request(app.getHttpServer())
        .post(`/price-tables/${tabela}/items`)
        .set('Authorization', `Bearer ${token}`)
        .send({ examId: await f.exam(tenant), price: '25' });
      const { id } = criado.body as { id: string };
      const resposta = await request(app.getHttpServer())
        .post(`/price-tables/${tabela}/items/${id}/close`)
        .set('Authorization', `Bearer ${token}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateTutorUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/tutors')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['patient.write'])}`)
        .send({ clinicId: await f.clinic(tenant), name: 'Ana', phone: '11987654321' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateTutorUseCase: async () => {
      const tenant = await f.tenant();
      const tutor = await f.tutor(tenant, await f.clinic(tenant));
      const resposta = await request(app.getHttpServer())
        .patch(`/tutors/${tutor}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['patient.write'])}`)
        .send({ email: 'ana@exemplo.com' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreatePatientUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/patients')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['patient.write'])}`)
        .send({
          clinicId: await f.clinic(tenant),
          name: 'Rex',
          speciesId: await f.species(tenant),
          sex: 'M',
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdatePatientUseCase: async () => {
      const tenant = await f.tenant();
      const paciente = await f.patient(tenant, await f.clinic(tenant), await f.species(tenant));
      const resposta = await request(app.getHttpServer())
        .patch(`/patients/${paciente}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['patient.write'])}`)
        .send({ name: 'Rex' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateOrderUseCase: async () => {
      const tenant = await f.tenant();
      const clinica = await f.clinic(tenant);
      const filial = await f.branch(tenant, clinica);
      const vinculoVet = await f.membership(tenant, 'CLINIC');
      const perfilVet = await f.accessProfile(tenant, 'CLINIC');
      await f.assignProfile(tenant, vinculoVet, perfilVet, {
        scope_type: 'CLINIC',
        clinic_id: clinica,
      });
      const { rows } = await db.owner.query<{ user_id: string }>(
        'SELECT user_id FROM memberships WHERE id = $1',
        [vinculoVet],
      );
      const vet = rows[0]?.user_id ?? '';
      await f.credential(tenant, vet, { status: 'PENDENTE' });
      const exame = await f.exam(tenant);
      await f.priceTableItem(tenant, await f.priceTable(tenant, { is_default: true }), exame);
      const resposta = await request(app.getHttpServer())
        .post('/orders')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['order.create'])}`)
        .send({
          clinicId: clinica,
          clinicBranchId: filial,
          patientId: await f.patient(tenant, clinica, await f.species(tenant)),
          requestingVetUserId: vet,
          processingLabUnitId: await f.labUnit(tenant),
          examIds: [exame],
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ValidateOrderUseCase: async () => {
      const { tenant, order } = await f.orderScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/orders/${order}/validate`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['order.validate'])}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CancelOrderUseCase: async () => {
      const { tenant, order } = await f.orderScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/orders/${order}/cancel`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['order.cancel'])}`)
        .send({ reason: 'Clínica desistiu' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ReceiveSamplesUseCase: async () => {
      const { tenant, order, item, unit, exam } = await f.orderScenario();
      const { rows } = await db.owner.query<{ sample_type_id: string }>(
        'SELECT sample_type_id FROM exams WHERE id = $1',
        [exam],
      );
      const resposta = await request(app.getHttpServer())
        .post(`/orders/${order}/samples`)
        .set(
          'Authorization',
          `Bearer ${await tokenCom(tenant, ['sample.receive', 'order.validate'])}`,
        )
        .send({
          labUnitId: unit,
          samples: [
            {
              sampleTypeId: rows[0]?.sample_type_id,
              orderItemIds: [item],
              collectedAt: '2026-01-01T08:00:00Z',
            },
          ],
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    TransferSampleUseCase: async () => {
      const { tenant, sample } = await f.sampleScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/samples/${sample}/transfer`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['sample.transfer'])}`)
        .send({ toLabUnitId: await f.labUnit(tenant) });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ReceiveSampleAtUnitUseCase: async () => {
      const { tenant, sample } = await f.sampleScenario();
      const token = await tokenCom(tenant, ['sample.transfer']);
      await request(app.getHttpServer())
        .post(`/samples/${sample}/transfer`)
        .set('Authorization', `Bearer ${token}`)
        .send({ toLabUnitId: await f.labUnit(tenant) });
      const resposta = await request(app.getHttpServer())
        .post(`/samples/${sample}/receive-at-unit`)
        .set('Authorization', `Bearer ${token}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    RejectSampleUseCase: async () => {
      const { tenant, sample } = await f.sampleScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/samples/${sample}/reject`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['sample.reject'])}`)
        .send({ reasonCode: 'HEMOLISE' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    DiscardSampleUseCase: async () => {
      const { tenant, sample } = await f.sampleScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/samples/${sample}/discard`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['sample.transfer'])}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    EnterResultsUseCase: async () => {
      const { tenant, item, exam, analyte } = await f.sampleScenario();
      await db.owner.query(
        'INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order) VALUES ($1, $2, $3, 1)',
        [tenant, exam, analyte],
      );
      const resposta = await request(app.getHttpServer())
        .put(`/order-items/${item}/results`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['result.enter'])}`)
        .send({ results: [{ analyteId: analyte, value: '7' }] });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ReviewResultsUseCase: async () => {
      const { tenant, item } = await f.sampleScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/order-items/${item}/review`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['result.review'])}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    SubmitResultsUseCase: async () => {
      const { tenant, item } = await f.sampleScenario();
      const resposta = await request(app.getHttpServer())
        .post(`/order-items/${item}/submit`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['result.submit'])}`);
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    ReturnItemUseCase: async () => {
      const { tenant, item } = await f.sampleScenario();
      await db.owner.query(
        `UPDATE exam_order_items SET status = 'AGUARDANDO_LIBERACAO' WHERE id = $1`,
        [item],
      );
      const { token, stepUp } = await assinanteCom(tenant, ['report.sign']);
      const resposta = await request(app.getHttpServer())
        .post(`/order-items/${item}/return`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-Step-Up-Token', stepUp)
        .send({ reason: 'Rever valores' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateSpeciesUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/species')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ commonName: 'Grilo' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateSpeciesUseCase: async () => {
      const tenant = await f.tenant();
      const especie = await f.species(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/species/${especie}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateAnalyteUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/analytes')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ code: 'HB', name: 'Hemoglobina', resultType: 'NUMERIC' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateAnalyteUseCase: async () => {
      const tenant = await f.tenant();
      const analito = await f.analyte(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/analytes/${analito}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateExamUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/exams')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({
          code: 'HEMO',
          name: 'Hemograma',
          sampleTypeId: await f.sampleType(tenant),
          turnaroundHours: 24,
          analytes: [{ analyteId: await f.analyte(tenant) }],
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateExamUseCase: async () => {
      const tenant = await f.tenant();
      const exame = await f.exam(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/exams/${exame}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateReferenceRangeUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/reference-ranges')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['reference_range.manage'])}`)
        .send({
          analyteId: await f.analyte(tenant),
          speciesId: await f.species(tenant),
          sex: 'ANY',
          optimalMin: '5.5',
          optimalMax: '8.5',
        });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    CreateSampleTypeUseCase: async () => {
      const tenant = await f.tenant();
      const resposta = await request(app.getHttpServer())
        .post('/sample-types')
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ name: 'Soro' });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
    UpdateSampleTypeUseCase: async () => {
      const tenant = await f.tenant();
      const tipo = await f.sampleType(tenant);
      const resposta = await request(app.getHttpServer())
        .patch(`/sample-types/${tipo}`)
        .set('Authorization', `Bearer ${await tokenCom(tenant, ['catalog.manage'])}`)
        .send({ isActive: false });
      return { tenant, requestId: String(resposta.headers['x-request-id']) };
    },
  };

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    const ref = await Test.createTestingModule({
      imports: [AppModule, MutationFixtureModule, DiscoveryModule],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(testAppConfig(db.name))
      .compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    await app.init();

    const reflector = app.get(Reflector);
    mutacoes = app
      .get(DiscoveryService)
      .getProviders()
      .flatMap((w) => {
        const tipo = w.metatype;
        if (typeof tipo !== 'function') {
          return [];
        }
        const spec = reflector.get<MutationSpec | undefined>(MUTATION_METADATA, tipo);
        return spec === undefined ? [] : [{ nome: tipo.name, spec }];
      });
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('todo caso de uso @Mutation tem cenário de execução neste teste', () => {
    const semCenario = mutacoes.map((m) => m.nome).filter((nome) => !(nome in CENARIOS));

    expect(mutacoes.length).toBeGreaterThan(0);
    expect(semCenario).toEqual([]);
  });

  it('cada execução grava uma linha com entidade, ação e atribuição preenchidas', async () => {
    const resultados = await Promise.all(
      mutacoes.map(async (m) => {
        const cenario = CENARIOS[m.nome];
        if (cenario === undefined) {
          return { mutacao: m.nome, problema: 'sem cenário' };
        }
        const { tenant, requestId } = await cenario();
        const { rows } = await db.owner.query<Record<string, unknown>>(
          'SELECT * FROM audit_logs WHERE tenant_id = $1 AND request_id = $2',
          [tenant, requestId],
        );
        const linha = rows[0];
        const faltando = [
          'entity_id',
          'actor_user_id',
          'actor_membership_id',
          'permission_used',
          'scope_used',
          'request_id',
          'ip',
        ].filter((c) => linha?.[c] === null || linha?.[c] === undefined);
        const problemas = [
          rows.length === 1 ? null : `${String(rows.length)} linhas`,
          linha?.entity_name === m.spec.entity ? null : 'entidade',
          linha?.action === m.spec.action ? null : 'ação',
          (linha?.granting_profiles as unknown[] | undefined)?.length ? null : 'perfis',
          faltando.length === 0 ? null : `sem ${faltando.join(', ')}`,
        ].filter((p) => p !== null);
        return { mutacao: m.nome, problema: problemas.join('; ') };
      }),
    );

    expect(resultados.filter((r) => r.problema !== '')).toEqual([]);
  });
});
