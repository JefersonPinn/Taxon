import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  PermissionCode,
  SubmitResultsResponse,
  WorksheetAnalyteView,
  WorksheetView,
} from '@taxon/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { StepUpTokenService } from '../../src/core/auth/step-up-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { SecretCipher } from '../../src/core/crypto/secret-cipher.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { TEST_MFA_ENCRYPTION_KEY, testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

type Escopo = { scope_type: 'TENANT' } | { scope_type: 'LAB_UNIT'; lab_unit_id: string };

interface Bancada {
  readonly tenant: string;
  readonly unit: string;
  readonly item: string;
  readonly sample: string;
  readonly patient: string;
  readonly species: string;
  readonly ht: string;
  readonly hem: string;
  readonly vcm: string;
  readonly obs: string;
  readonly faixaHt: string;
}

describe('bancada de resultados (PLANEJAMENTO §8.1 e §9)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  async function sessao(
    tenant: string,
    permissoes: readonly PermissionCode[],
    escopo: Escopo = { scope_type: 'TENANT' },
  ): Promise<{ token: string; userId: string; membershipId: string }> {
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
    await f.assignProfile(tenant, membershipId, perfil, escopo);
    const token = await app
      .get(AccessTokenService)
      .issue({ userId, tenantId: tenant, membershipId });
    return { token, userId, membershipId };
  }

  /** Quem assina: `report.sign` exige credencial verificada, MFA e step-up (§6.2). */
  async function assinante(
    tenant: string,
    permissoes: readonly PermissionCode[],
  ): Promise<{ token: string; stepUp: string }> {
    const { userId, membershipId } = await sessao(tenant, permissoes);
    await f.credential(tenant, userId);
    const segredo = new SecretCipher(TEST_MFA_ENCRYPTION_KEY).encrypt(
      Buffer.from('segredo', 'utf8'),
      `user:${userId}`,
    );
    await db.owner.query('UPDATE users SET mfa_enabled = true, mfa_secret_enc = $2 WHERE id = $1', [
      userId,
      segredo,
    ]);
    const token = await app
      .get(AccessTokenService)
      .issue({ userId, tenantId: tenant, membershipId });
    const stepUp = await app.get(StepUpTokenService).issue({ userId, membershipId });
    return { token, stepUp };
  }

  /** Item em análise de hemograma reduzido: HT, HEM, VCM = HT/HEM*10 e observação opcional. */
  async function bancada(paciente: Record<string, unknown> = {}): Promise<Bancada> {
    const s = await f.sampleScenario();
    await db.owner.query(
      `UPDATE patients SET sex = 'M', birth_date = '2024-01-15', birth_date_is_estimated = $2
        WHERE id = $1`,
      [s.patient, paciente.estimated ?? false],
    );
    const ht = await f.analyte(s.tenant, { code: 'HT', unit: '%', methodology: 'Microcentrífuga' });
    const hem = await f.analyte(s.tenant, { code: 'HEM', unit: 'milhões/µL' });
    const vcm = await f.analyte(s.tenant, {
      code: 'VCM',
      unit: 'fL',
      result_type: 'CALCULATED',
      formula: '{HT}/{HEM}*10',
    });
    const obs = await f.analyte(s.tenant, { code: 'OBS', unit: null, result_type: 'TEXT' });
    const ordem: [string, boolean][] = [
      [ht, true],
      [hem, true],
      [vcm, true],
      [obs, false],
    ];
    for (const [i, [analito, obrigatorio]] of ordem.entries()) {
      await db.owner.query(
        `INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order, is_required)
         VALUES ($1, $2, $3, $4, $5)`,
        [s.tenant, s.exam, analito, i + 1, obrigatorio],
      );
    }
    const faixaHt = await f.referenceRange(s.tenant, ht, s.species, s.user, {
      optimal_min: '37',
      optimal_max: '55',
      critical_min: '20',
      critical_max: '60',
      reference_text: 'Cães adultos',
    });
    return {
      tenant: s.tenant,
      unit: s.unit,
      item: s.item,
      sample: s.sample,
      patient: s.patient,
      species: s.species,
      ht,
      hem,
      vcm,
      obs,
      faixaHt,
    };
  }

  const api = (token: string, stepUp?: string) => {
    const servidor = request(app.getHttpServer());
    const auth = (r: request.Test) => {
      const comToken = r.set('Authorization', `Bearer ${token}`);
      return stepUp === undefined ? comToken : comToken.set('X-Step-Up-Token', stepUp);
    };
    return {
      get: (url: string) => auth(servidor.get(url)),
      post: (url: string, body?: object) => auth(servidor.post(url)).send(body ?? {}),
      put: (url: string, body: object) => auth(servidor.put(url)).send(body),
    };
  };

  const valores = (pares: Record<string, string | null>) => ({
    results: Object.entries(pares).map(([analyteId, value]) => ({ analyteId, value })),
  });

  const analito = (w: WorksheetView, id: string): WorksheetAnalyteView | undefined =>
    w.analytes.find((a) => a.analyteId === id);

  const DIGITAR: readonly PermissionCode[] = ['result.enter', 'order.read'];

  async function digitado(b: Bancada, pares: Record<string, string | null>) {
    const quem = await sessao(b.tenant, DIGITAR);
    const r = await api(quem.token).put(`/order-items/${b.item}/results`, valores(pares));
    expect(r.status).toBe(200);
    return { ...quem, worksheet: r.body as WorksheetView };
  }

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    const ref = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(testAppConfig(db.name))
      .compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  describe('digitação', () => {
    it('a bancada lista os analitos do exame na ordem, sem resultados', async () => {
      const b = await bancada();
      const { token } = await sessao(b.tenant, ['order.read']);

      const r = await api(token).get(`/order-items/${b.item}/results`);

      expect(r.status).toBe(200);
      const w = r.body as WorksheetView;
      expect(w).toMatchObject({
        itemId: b.item,
        status: 'EM_ANALISE',
        independentReviewRequired: false,
        reviewedBy: null,
      });
      expect(w.analytes.map((a) => [a.code, a.resultType, a.isRequired, a.result])).toEqual([
        ['HT', 'NUMERIC', true, null],
        ['HEM', 'NUMERIC', true, null],
        ['VCM', 'CALCULATED', true, null],
        ['OBS', 'TEXT', false, null],
      ]);
    });

    it('[RN-RES-01] grava o snapshot completo, resolve o calculado e inicia o processamento da amostra', async () => {
      const b = await bancada();

      const { worksheet, userId } = await digitado(b, { [b.ht]: '62', [b.hem]: '8' });

      expect(analito(worksheet, b.ht)?.result).toMatchObject({
        revision: 1,
        valueRaw: '62',
        valueNumeric: '62',
        rangeStatus: 'CRITICO_ALTO',
        referenceRangeId: b.faixaHt,
        unit: '%',
        methodology: 'Microcentrífuga',
        optimalMin: '37',
        optimalMax: '55',
        criticalMin: '20',
        criticalMax: '60',
        referenceText: 'Cães adultos',
        patientAgeMonths: 23,
        patientAgeIsEstimated: false,
        patientSex: 'M',
        enteredBy: userId,
      });
      expect(analito(worksheet, b.vcm)?.result).toMatchObject({
        valueNumeric: '77.5',
        rangeStatus: 'SEM_REFERENCIA',
        referenceRangeId: null,
      });
      const { rows } = await db.owner.query<{ status: string }>(
        'SELECT status FROM samples WHERE id = $1',
        [b.sample],
      );
      expect(rows).toEqual([{ status: 'EM_PROCESSAMENTO' }]);
    });

    it('[RN-PAT-03] idade estimada vai para o snapshot', async () => {
      const b = await bancada({ estimated: true });

      const { worksheet } = await digitado(b, { [b.ht]: '40' });

      expect(analito(worksheet, b.ht)?.result).toMatchObject({
        patientAgeMonths: 23,
        patientAgeIsEstimated: true,
      });
    });

    it('[RN-RES-02] corrigir em análise atualiza e audita antes e depois; nulo apaga', async () => {
      const b = await bancada();
      await digitado(b, { [b.ht]: '40', [b.obs]: 'Lipêmica' });

      const { worksheet } = await digitado(b, { [b.ht]: '42', [b.obs]: null });

      expect(analito(worksheet, b.ht)?.result).toMatchObject({ valueRaw: '42', revision: 1 });
      expect(analito(worksheet, b.obs)?.result).toBeNull();
      const { rows } = await db.owner.query<{ old_data: object; new_data: object }>(
        `SELECT old_data, new_data FROM audit_logs
          WHERE entity_id = $1 AND action = 'ENTER_RESULTS' ORDER BY occurred_at, id`,
        [b.item],
      );
      expect(rows.at(-1)).toEqual({
        old_data: { HT: '40', OBS: 'Lipêmica' },
        new_data: { HT: '42', OBS: null },
      });
    });

    it('valor inválido, calculado digitado e analito fora do exame dão 422 sem gravar nada', async () => {
      const b = await bancada();
      const { token } = await sessao(b.tenant, DIGITAR);
      const fora = await f.analyte(b.tenant);

      const invalido = await api(token).put(
        `/order-items/${b.item}/results`,
        valores({ [b.ht]: 'abc', [b.hem]: '8' }),
      );
      const calculado = await api(token).put(
        `/order-items/${b.item}/results`,
        valores({ [b.vcm]: '80' }),
      );
      const estranho = await api(token).put(
        `/order-items/${b.item}/results`,
        valores({ [fora]: '1' }),
      );

      expect([invalido.status, calculado.status, estranho.status]).toEqual([422, 422, 422]);
      expect(invalido.body).toMatchObject({ code: 'RESULT_VALUE_INVALID' });
      expect(calculado.body).toMatchObject({ code: 'RESULT_CALCULATED_READONLY' });
      expect(estranho.body).toMatchObject({ code: 'RESULT_ANALYTE_UNKNOWN' });
      const { rowCount } = await db.owner.query(
        'SELECT 1 FROM exam_results WHERE order_item_id = $1',
        [b.item],
      );
      expect(rowCount).toBe(0);
    });

    it('item fora de análise não aceita digitação', async () => {
      const b = await bancada();
      await db.owner.query(`UPDATE exam_order_items SET status = 'PENDENTE' WHERE id = $1`, [
        b.item,
      ]);
      const { token } = await sessao(b.tenant, DIGITAR);

      const r = await api(token).put(`/order-items/${b.item}/results`, valores({ [b.ht]: '40' }));

      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'RESULTS_NOT_EDITABLE' });
    });

    it('sem result.enter dá 403; de outra unidade dá 403; de outro tenant dá 404', async () => {
      const b = await bancada();
      const leitor = await sessao(b.tenant, ['order.read']);
      const outraUnidade = await sessao(b.tenant, DIGITAR, {
        scope_type: 'LAB_UNIT',
        lab_unit_id: await f.labUnit(b.tenant),
      });
      const deFora = await sessao(await f.tenant(), DIGITAR);
      const corpo = valores({ [b.ht]: '40' });

      const semPermissao = await api(leitor.token).put(`/order-items/${b.item}/results`, corpo);
      const naOutra = await api(outraUnidade.token).put(`/order-items/${b.item}/results`, corpo);
      const estranho = await api(deFora.token).put(`/order-items/${b.item}/results`, corpo);

      expect([semPermissao.status, naOutra.status, estranho.status]).toEqual([403, 403, 404]);
    });
  });

  describe('[RN-ITEM-03] submissão', () => {
    it('com obrigatório faltando dá 422; completo vai para AGUARDANDO_LIBERACAO e trava a digitação', async () => {
      const b = await bancada();
      const { token } = await sessao(b.tenant, ['result.submit', 'result.enter']);
      await digitado(b, { [b.ht]: '40' });

      const incompleto = await api(token).post(`/order-items/${b.item}/submit`);
      await digitado(b, { [b.hem]: '8' });
      const submetido = await api(token).post(`/order-items/${b.item}/submit`);
      const depois = await api(token).put(
        `/order-items/${b.item}/results`,
        valores({ [b.ht]: '41' }),
      );

      expect(incompleto.status).toBe(422);
      expect(incompleto.body).toMatchObject({ code: 'RESULTS_INCOMPLETE' });
      expect(submetido.status).toBe(200);
      const r = submetido.body as SubmitResultsResponse;
      expect(r.worksheet.status).toBe('AGUARDANDO_LIBERACAO');
      expect(r.worksheet.submittedAt).not.toBeNull();
      expect(r.rangeChangedAnalyteIds).toEqual([]);
      expect(depois.status).toBe(409);
    });

    it('[RN-RANGE-11] faixa trocada entre digitação e submissão é recalculada e sinalizada', async () => {
      const b = await bancada();
      await digitado(b, { [b.ht]: '40', [b.hem]: '8' });
      const { rows } = await db.owner.query<{ user_id: string }>(
        'SELECT created_by AS user_id FROM reference_ranges WHERE id = $1',
        [b.faixaHt],
      );
      await db.owner.query('UPDATE reference_ranges SET valid_to = now() WHERE id = $1', [
        b.faixaHt,
      ]);
      await f.referenceRange(b.tenant, b.ht, b.species, rows[0]?.user_id ?? '', {
        optimal_min: '42',
        optimal_max: '55',
        critical_min: null,
        critical_max: null,
      });
      const { token } = await sessao(b.tenant, ['result.submit']);

      const r = await api(token).post(`/order-items/${b.item}/submit`);

      expect(r.status).toBe(200);
      const corpo = r.body as SubmitResultsResponse;
      expect(corpo.rangeChangedAnalyteIds).toEqual([b.ht]);
      expect(analito(corpo.worksheet, b.ht)?.result).toMatchObject({
        rangeStatus: 'ABAIXO',
        optimalMin: '42',
      });
    });

    it('[RN-ITEM-06] duas submissões simultâneas: uma passa e a outra dá 409', async () => {
      const b = await bancada();
      await digitado(b, { [b.ht]: '40', [b.hem]: '8' });
      const { token } = await sessao(b.tenant, ['result.submit']);

      const respostas = await Promise.all([
        api(token).post(`/order-items/${b.item}/submit`),
        api(token).post(`/order-items/${b.item}/submit`),
      ]);

      expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
    });
  });

  describe('[RN-ITEM-04] conferência independente', () => {
    async function exigindoRevisao(): Promise<Bancada> {
      const b = await bancada();
      await db.owner.query(
        `UPDATE tenants SET settings = settings || '{"requireIndependentReview": true}'
          WHERE id = $1`,
        [b.tenant],
      );
      return b;
    }

    it('sem conferência não submete; quem digitou não confere; outra pessoa confere e libera a submissão', async () => {
      const b = await exigindoRevisao();
      const digitador = await sessao(b.tenant, ['result.enter', 'result.review']);
      await api(digitador.token).put(
        `/order-items/${b.item}/results`,
        valores({ [b.ht]: '40', [b.hem]: '8' }),
      );
      const revisor = await sessao(b.tenant, ['result.review', 'result.submit']);

      const semRevisao = await api(revisor.token).post(`/order-items/${b.item}/submit`);
      const propria = await api(digitador.token).post(`/order-items/${b.item}/review`);
      const conferida = await api(revisor.token).post(`/order-items/${b.item}/review`);
      const submetida = await api(revisor.token).post(`/order-items/${b.item}/submit`);

      expect(semRevisao.status).toBe(422);
      expect(semRevisao.body).toMatchObject({ code: 'REVIEW_REQUIRED' });
      expect(propria.status).toBe(422);
      expect(propria.body).toMatchObject({ code: 'REVIEWER_NOT_INDEPENDENT' });
      expect(conferida.status).toBe(200);
      expect(conferida.body).toMatchObject({
        independentReviewRequired: true,
        reviewedBy: revisor.userId,
      });
      expect(submetida.status).toBe(200);
    });

    it('corrigir depois da conferência a desfaz', async () => {
      const b = await exigindoRevisao();
      await digitado(b, { [b.ht]: '40', [b.hem]: '8' });
      const revisor = await sessao(b.tenant, ['result.review']);
      await api(revisor.token).post(`/order-items/${b.item}/review`);

      const { worksheet } = await digitado(b, { [b.ht]: '41' });

      expect(worksheet.reviewedBy).toBeNull();
    });
  });

  describe('[RN-ITEM-05] devolução', () => {
    it('exige motivo, volta para EM_ANALISE com auditoria e destrava a digitação', async () => {
      const b = await bancada();
      await digitado(b, { [b.ht]: '40', [b.hem]: '8' });
      const { token, stepUp } = await assinante(b.tenant, [
        'result.submit',
        'report.sign',
        'result.enter',
      ]);
      await api(token).post(`/order-items/${b.item}/submit`);

      const semMotivo = await api(token, stepUp).post(`/order-items/${b.item}/return`, {
        reason: ' ',
      });
      const devolvido = await api(token, stepUp).post(`/order-items/${b.item}/return`, {
        reason: 'Rever hematócrito',
      });
      const corrigido = await api(token).put(
        `/order-items/${b.item}/results`,
        valores({ [b.ht]: '41' }),
      );

      expect(semMotivo.status).toBe(400);
      expect(devolvido.status).toBe(200);
      expect(devolvido.body).toMatchObject({ status: 'EM_ANALISE' });
      expect(corrigido.status).toBe(200);
      const { rows } = await db.owner.query(
        `SELECT reason FROM audit_logs WHERE entity_id = $1 AND action = 'RETURN'`,
        [b.item],
      );
      expect(rows).toEqual([{ reason: 'Rever hematócrito' }]);
    });

    it('sem report.sign não devolve', async () => {
      const b = await bancada();
      await digitado(b, { [b.ht]: '40', [b.hem]: '8' });
      const { token } = await sessao(b.tenant, ['result.submit']);
      await api(token).post(`/order-items/${b.item}/submit`);

      const r = await api(token).post(`/order-items/${b.item}/return`, { reason: 'Rever' });

      expect(r.status).toBe(403);
    });
  });
});
