import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { OrderView, PatientView, PermissionCode, TutorView } from '@taxon/shared';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

interface Pagina<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

type Escopo = Record<string, unknown>;

const LEITURA_E_ESCRITA: readonly PermissionCode[] = [
  'clinic.patient.read',
  'clinic.patient.write',
];

describe('portal da clínica: pacientes, tutores e histórico (PLANEJAMENTO §14.2 e §15)', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  async function sessao(
    tenant: string,
    audiencia: 'LAB' | 'CLINIC',
    permissoes: readonly PermissionCode[],
    escopos: readonly Escopo[],
  ): Promise<string> {
    const membershipId = await f.membership(tenant, audiencia);
    const { rows } = await db.owner.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    const perfil = await f.accessProfile(tenant, audiencia);
    for (const code of permissoes) {
      await f.grantPermission(tenant, perfil, code);
    }
    for (const escopo of escopos) {
      await f.assignProfile(tenant, membershipId, perfil, escopo);
    }
    return await app
      .get(AccessTokenService)
      .issue({ userId: rows[0]?.user_id ?? '', tenantId: tenant, membershipId });
  }

  const daClinica = (
    tenant: string,
    escopos: readonly Escopo[],
    permissoes: readonly PermissionCode[] = LEITURA_E_ESCRITA,
  ) => sessao(tenant, 'CLINIC', permissoes, escopos);

  const naClinica = (clinicId: string): Escopo => ({ scope_type: 'CLINIC', clinic_id: clinicId });
  const naFilial = (branchId: string): Escopo => ({
    scope_type: 'CLINIC_BRANCH',
    clinic_branch_id: branchId,
  });

  const api = (token: string) => {
    const servidor = request(app.getHttpServer());
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    return {
      get: (url: string) => auth(servidor.get(url)),
      post: (url: string, corpo: object) => auth(servidor.post(url)).send(corpo),
      patch: (url: string, corpo: object) => auth(servidor.patch(url)).send(corpo),
    };
  };

  async function clinicas() {
    const tenant = await f.tenant();
    const especie = await f.species(tenant);
    const clinica = await f.clinic(tenant);
    const filial = await f.branch(tenant, clinica);
    const outraFilial = await f.branch(tenant, clinica);
    const concorrente = await f.clinic(tenant);
    return { tenant, especie, clinica, filial, outraFilial, concorrente };
  }

  async function pedido(
    tenant: string,
    clinica: string,
    filial: string,
    paciente: string,
  ): Promise<string> {
    const usuario = await f.user();
    const unidade = await f.labUnit(tenant);
    const { rows } = await db.owner.query<{ id: string }>(
      `INSERT INTO exam_orders
         (tenant_id, id, order_number, clinic_id, clinic_branch_id, patient_id,
          requesting_vet_user_id, created_by, origin_lab_unit_id, processing_lab_unit_id,
          requisition_token)
       VALUES ($1, $7,
               (SELECT coalesce(max(order_number), 0) + 1 FROM exam_orders WHERE tenant_id = $1),
               $2, $3, $4, $5, $5, $6, $6, 'REQ-' || gen_random_uuid())
       RETURNING id`,
      [tenant, clinica, filial, paciente, usuario, unidade, uuidv7()],
    );
    return rows[0]?.id ?? '';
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

  describe('pacientes', () => {
    it('cadastra na clínica do usuário sem ela vir no corpo, com auditoria', async () => {
      const c = await clinicas();
      const token = await daClinica(c.tenant, [naClinica(c.clinica)]);

      const r = await api(token).post('/clinic/patients', {
        name: 'Thor',
        speciesId: c.especie,
        sex: 'M',
      });

      expect(r.status).toBe(201);
      const paciente = r.body as PatientView;
      expect(paciente.clinicId).toBe(c.clinica);
      const { rows } = await db.owner.query(
        `SELECT 1 FROM audit_logs WHERE entity_id = $1 AND action = 'CREATE'`,
        [paciente.id],
      );
      expect(rows).toHaveLength(1);
    });

    it('quem só tem uma filial vê todos os pacientes da clínica, e não os da concorrente', async () => {
      const c = await clinicas();
      const meu = await f.patient(c.tenant, c.clinica, c.especie);
      await f.patient(c.tenant, c.concorrente, c.especie);
      const token = await daClinica(c.tenant, [naFilial(c.filial)]);

      const lista = await api(token).get('/clinic/patients');
      const detalhe = await api(token).get(`/clinic/patients/${meu}`);

      expect(lista.status).toBe(200);
      expect((lista.body as Pagina<PatientView>).items.map((p) => p.id)).toEqual([meu]);
      expect(detalhe.status).toBe(200);
    });

    describe('[RN-PAT-01] paciente pertence à clínica', () => {
      it('paciente de outra clínica ou de outro laboratório é 404 para a clínica', async () => {
        const c = await clinicas();
        const outro = await clinicas();
        const alheio = await f.patient(c.tenant, c.concorrente, c.especie);
        const deFora = await f.patient(outro.tenant, outro.clinica, outro.especie);
        const token = await daClinica(c.tenant, [naClinica(c.clinica)]);

        expect((await api(token).get(`/clinic/patients/${alheio}`)).status).toBe(404);
        expect((await api(token).get(`/clinic/patients/${deFora}`)).status).toBe(404);
        expect((await api(token).patch(`/clinic/patients/${alheio}`, { name: 'Rex' })).status).toBe(
          404,
        );
      });
    });

    it('com acesso a duas clínicas, exige a clínica (422) e recusa clínica fora do escopo (403)', async () => {
      const c = await clinicas();
      const terceira = await f.clinic(c.tenant);
      const token = await daClinica(c.tenant, [
        naClinica(c.clinica),
        naFilial(await f.branch(c.tenant, terceira)),
      ]);
      const corpo = { name: 'Thor', speciesId: c.especie, sex: 'M' };

      const sem = await api(token).post('/clinic/patients', corpo);
      const fora = await api(token).post('/clinic/patients', {
        ...corpo,
        clinicId: c.concorrente,
      });
      const escolhida = await api(token).post('/clinic/patients', {
        ...corpo,
        clinicId: terceira,
      });

      expect(sem.status).toBe(422);
      expect(sem.body).toMatchObject({ code: 'CLINIC_REQUIRED' });
      expect(fora.status).toBe(403);
      expect(escolhida.status).toBe(201);
      expect((escolhida.body as PatientView).clinicId).toBe(terceira);
    });

    it('altera com clinic.patient.write; só leitura não altera', async () => {
      const c = await clinicas();
      const paciente = await f.patient(c.tenant, c.clinica, c.especie);
      const escritor = await daClinica(c.tenant, [naClinica(c.clinica)]);
      const leitor = await daClinica(c.tenant, [naClinica(c.clinica)], ['clinic.patient.read']);

      const alterado = await api(escritor).patch(`/clinic/patients/${paciente}`, {
        name: 'Thor II',
      });
      const negado = await api(leitor).patch(`/clinic/patients/${paciente}`, { name: 'X' });

      expect(alterado.status).toBe(200);
      expect((alterado.body as PatientView).name).toBe('Thor II');
      expect(negado.status).toBe(403);
    });

    it('usuário do laboratório não usa as rotas do portal', async () => {
      const c = await clinicas();
      const lab = await sessao(c.tenant, 'LAB', ['patient.read'], [{ scope_type: 'TENANT' }]);

      expect((await api(lab).get('/clinic/patients')).status).toBe(403);
    });
  });

  describe('tutores', () => {
    it('cadastra na clínica do usuário e lê com os dados de contato', async () => {
      const c = await clinicas();
      const token = await daClinica(c.tenant, [naFilial(c.filial)]);

      const criado = await api(token).post('/clinic/tutors', {
        name: 'Ana Souza',
        phone: '(11) 98765-4321',
      });
      const tutor = criado.body as TutorView;
      const lido = await api(token).get(`/clinic/tutors/${tutor.id}`);
      const lista = await api(token).get('/clinic/tutors');

      expect(criado.status).toBe(201);
      expect(tutor).toMatchObject({ clinicId: c.clinica, phone: '11987654321' });
      expect(lido.body).toEqual(tutor);
      expect((lista.body as Pagina<TutorView>).items.map((t) => t.id)).toEqual([tutor.id]);
    });

    it('tutor de outra clínica é 404', async () => {
      const c = await clinicas();
      const alheio = await f.tutor(c.tenant, c.concorrente);
      const token = await daClinica(c.tenant, [naClinica(c.clinica)]);

      expect((await api(token).get(`/clinic/tutors/${alheio}`)).status).toBe(404);
      expect((await api(token).patch(`/clinic/tutors/${alheio}`, { name: 'X' })).status).toBe(404);
    });
  });

  describe('histórico do paciente', () => {
    it('pelo laboratório: pedidos do paciente, do mais novo ao mais antigo', async () => {
      const c = await clinicas();
      const paciente = await f.patient(c.tenant, c.clinica, c.especie);
      const outro = await f.patient(c.tenant, c.clinica, c.especie);
      const primeiro = await pedido(c.tenant, c.clinica, c.filial, paciente);
      const segundo = await pedido(c.tenant, c.clinica, c.outraFilial, paciente);
      await pedido(c.tenant, c.clinica, c.filial, outro);
      const lab = await sessao(c.tenant, 'LAB', ['patient.read'], [{ scope_type: 'TENANT' }]);

      const r = await api(lab).get(`/patients/${paciente}/history`);
      const inexistente = await api(lab).get(`/patients/${c.clinica}/history`);

      expect(r.status).toBe(200);
      expect((r.body as Pagina<OrderView>).items.map((o) => o.id)).toEqual([segundo, primeiro]);
      expect(inexistente.status).toBe(404);
    });

    it('pelo portal: quem tem só uma filial vê só os pedidos dela', async () => {
      const c = await clinicas();
      const paciente = await f.patient(c.tenant, c.clinica, c.especie);
      const daFilial = await pedido(c.tenant, c.clinica, c.filial, paciente);
      const daOutra = await pedido(c.tenant, c.clinica, c.outraFilial, paciente);
      const filial = await daClinica(c.tenant, [naFilial(c.filial)], ['clinic.patient.read']);
      const clinica = await daClinica(c.tenant, [naClinica(c.clinica)], ['clinic.patient.read']);

      const restrito = await api(filial).get(`/clinic/patients/${paciente}/history`);
      const completo = await api(clinica).get(`/clinic/patients/${paciente}/history`);

      expect((restrito.body as Pagina<OrderView>).items.map((o) => o.id)).toEqual([daFilial]);
      expect((completo.body as Pagina<OrderView>).items.map((o) => o.id)).toEqual([
        daOutra,
        daFilial,
      ]);
    });

    it('pelo portal: paciente de outra clínica é 404', async () => {
      const c = await clinicas();
      const alheio = await f.patient(c.tenant, c.concorrente, c.especie);
      const token = await daClinica(c.tenant, [naClinica(c.clinica)], ['clinic.patient.read']);

      expect((await api(token).get(`/clinic/patients/${alheio}/history`)).status).toBe(404);
    });
  });
});
