import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PatientView, PermissionCode, TutorView } from '@taxon/shared';
import request from 'supertest';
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

const TELEFONE = '11987654321';
const EMAIL = 'ana.souza@exemplo.com';

describe('cadastro de tutores e pacientes', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;

  async function token(tenant: string, permissoes: readonly PermissionCode[]): Promise<string> {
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

  const enviar = async (
    metodo: 'get' | 'post' | 'patch',
    tenant: string,
    url: string,
    corpo?: Record<string, unknown>,
    t?: string,
  ) => {
    const autorizacao = t ?? (await token(tenant, ['patient.read', 'patient.write']));
    const cliente = request(app.getHttpServer());
    const req = cliente[metodo](url).set('Authorization', `Bearer ${autorizacao}`);
    return corpo === undefined ? await req : await req.send(corpo);
  };

  const criarTutor = async (tenant: string, clinicId: string, extra = {}) =>
    enviar('post', tenant, '/tutors', {
      clinicId,
      name: 'Ana Souza',
      phone: '(11) 98765-4321',
      email: EMAIL,
      ...extra,
    });

  const auditoria = async (id: string, action: string) => {
    const { rows } = await db.owner.query<{ old_data: unknown; new_data: unknown }>(
      'SELECT old_data, new_data FROM audit_logs WHERE entity_id = $1 AND action = $2',
      [id, action],
    );
    return JSON.stringify(rows);
  };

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

  describe('tutores', () => {
    describe('[RN-LGPD-01] dados pessoais do tutor cifrados', () => {
      it('grava telefone e e-mail cifrados e devolve em claro pela API', async () => {
        const tenant = await f.tenant();
        const clinica = await f.clinic(tenant);

        const criado = await criarTutor(tenant, clinica);

        expect(criado.status).toBe(201);
        const tutor = criado.body as TutorView;
        expect(tutor).toEqual({
          id: expect.any(String) as string,
          clinicId: clinica,
          name: 'Ana Souza',
          phone: TELEFONE,
          email: EMAIL,
          notes: null,
        });
        const { rows } = await db.owner.query<{
          phone_enc: Buffer;
          email_enc: Buffer;
          dek_enc: Buffer;
        }>('SELECT phone_enc, email_enc, dek_enc FROM tutors WHERE id = $1', [tutor.id]);
        const linha = rows[0];
        expect(linha?.dek_enc).toBeInstanceOf(Buffer);
        expect(linha?.phone_enc.toString('latin1')).not.toContain('987654321');
        expect(linha?.email_enc.toString('latin1')).not.toContain('exemplo');
        const lido = await enviar('get', tenant, `/tutors/${tutor.id}`);
        expect(lido.body).toEqual(tutor);
      });

      it('cada laboratório tem a própria chave de dados', async () => {
        const [a, b] = [await f.tenant(), await f.tenant()];
        await criarTutor(a, await f.clinic(a));
        await criarTutor(b, await f.clinic(b));

        const { rows } = await db.owner.query<{ data_key_enc: Buffer | null }>(
          'SELECT data_key_enc FROM tenants WHERE id = ANY($1)',
          [[a, b]],
        );

        expect(rows).toHaveLength(2);
        expect(rows[0]?.data_key_enc).toBeInstanceOf(Buffer);
        expect(rows[0]?.data_key_enc?.equals(rows[1]?.data_key_enc ?? Buffer.alloc(0))).toBe(false);
      });
    });

    describe('[RN-LGPD-02] sem dados pessoais em claro na auditoria', () => {
      it('criar e alterar tutor não grava telefone nem e-mail em claro', async () => {
        const tenant = await f.tenant();
        const { id } = (await criarTutor(tenant, await f.clinic(tenant))).body as TutorView;

        const alterado = await enviar('patch', tenant, `/tutors/${id}`, {
          phone: '21912345678',
          email: null,
        });

        expect(alterado.status).toBe(200);
        expect(alterado.body).toMatchObject({ phone: '21912345678', email: null });
        const trilha = (await auditoria(id, 'CREATE')) + (await auditoria(id, 'UPDATE'));
        expect(trilha).toContain('Ana Souza');
        for (const pessoal of ['987654321', '912345678', 'exemplo']) {
          expect(trilha).not.toContain(pessoal);
        }
      });
    });

    it('o lab precisa indicar a clínica do tutor', async () => {
      const tenant = await f.tenant();

      const resposta = await enviar('post', tenant, '/tutors', { name: 'Ana' });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'CLINIC_REQUIRED' });
    });

    it('recusa clínica de outro laboratório', async () => {
      const [tenant, outro] = [await f.tenant(), await f.tenant()];

      const resposta = await criarTutor(tenant, await f.clinic(outro));

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'TUTOR_CLINIC_NOT_FOUND' });
    });

    it('lista por clínica, só no próprio laboratório', async () => {
      const [tenant, outro] = [await f.tenant(), await f.tenant()];
      const [c1, c2] = [await f.clinic(tenant), await f.clinic(tenant)];
      await criarTutor(tenant, c1);
      await criarTutor(tenant, c2);
      await f.tutor(outro, await f.clinic(outro));

      const todos = (await enviar('get', tenant, '/tutors')).body as Pagina<TutorView>;
      const daC1 = (await enviar('get', tenant, `/tutors?clinicId=${c1}`))
        .body as Pagina<TutorView>;

      expect(todos.items).toHaveLength(2);
      expect(daC1.items.map((t) => t.clinicId)).toEqual([c1]);
    });

    it('tutor de outro laboratório não existe (404)', async () => {
      const [tenant, outro] = [await f.tenant(), await f.tenant()];
      const alheio = await f.tutor(outro, await f.clinic(outro));

      const lido = await enviar('get', tenant, `/tutors/${alheio}`);
      const alterado = await enviar('patch', tenant, `/tutors/${alheio}`, { name: 'X' });

      expect([lido.status, alterado.status]).toEqual([404, 404]);
      expect(lido.body).toMatchObject({ code: 'TUTOR_NOT_FOUND' });
    });

    it('cadastrar exige patient.write; consultar, patient.read', async () => {
      const tenant = await f.tenant();
      const leitor = await token(tenant, ['patient.read']);

      const criado = await enviar(
        'post',
        tenant,
        '/tutors',
        { name: 'Ana', clinicId: await f.clinic(tenant) },
        leitor,
      );
      const lista = await enviar('get', tenant, '/tutors', undefined, leitor);
      const semLeitura = await enviar('get', tenant, '/tutors', undefined, await token(tenant, []));

      expect([criado.status, lista.status, semLeitura.status]).toEqual([403, 200, 403]);
    });
  });

  describe('pacientes', () => {
    const cenario = async () => {
      const tenant = await f.tenant();
      const clinica = await f.clinic(tenant);
      const especie = await f.species(tenant);
      const { id: tutor } = (await criarTutor(tenant, clinica)).body as TutorView;
      return { tenant, clinica, especie, tutor };
    };

    it('cadastra o paciente na clínica do tutor', async () => {
      const { tenant, clinica, especie, tutor } = await cenario();

      const resposta = await enviar('post', tenant, '/patients', {
        clinicId: clinica,
        tutorId: tutor,
        name: 'Rex',
        speciesId: especie,
        sex: 'M',
        birthDate: '2020-05-10',
        microchip: '9810 0001',
      });

      expect(resposta.status).toBe(201);
      expect(resposta.body).toEqual({
        id: expect.any(String) as string,
        clinicId: clinica,
        tutorId: tutor,
        name: 'Rex',
        speciesId: especie,
        breed: null,
        sex: 'M',
        neutered: null,
        birthDate: '2020-05-10',
        birthDateIsEstimated: false,
        microchip: '98100001',
        notes: null,
      });
    });

    describe('[RN-PAT-02] lab precisa indicar a clínica', () => {
      it('criar paciente sem clinicId dá 422', async () => {
        const { tenant, especie } = await cenario();

        const resposta = await enviar('post', tenant, '/patients', {
          name: 'Rex',
          speciesId: especie,
          sex: 'M',
        });

        expect(resposta.status).toBe(422);
        expect(resposta.body).toMatchObject({ code: 'CLINIC_REQUIRED' });
      });
    });

    it.each([
      ['tutor de outra clínica', 'tutor', 'PATIENT_TUTOR_NOT_FOUND'],
      ['espécie de outro laboratório', 'especie', 'PATIENT_SPECIES_NOT_FOUND'],
      ['clínica de outro laboratório', 'clinica', 'PATIENT_CLINIC_NOT_FOUND'],
    ] as const)('recusa %s (422)', async (_caso, campo, code) => {
      const c = await cenario();
      const outro = await f.tenant();
      const alheios = {
        tutor: await f.tutor(c.tenant, await f.clinic(c.tenant)),
        especie: await f.species(outro),
        clinica: await f.clinic(outro),
      };
      const corpo = { clinicId: c.clinica, tutorId: c.tutor, speciesId: c.especie };

      const resposta = await enviar('post', c.tenant, '/patients', {
        ...corpo,
        ...(campo === 'tutor' && { tutorId: alheios.tutor }),
        ...(campo === 'especie' && { speciesId: alheios.especie }),
        ...(campo === 'clinica' && { clinicId: alheios.clinica, tutorId: null }),
        name: 'Rex',
        sex: 'M',
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code });
    });

    it('recusa data de nascimento no futuro', async () => {
      const { tenant, clinica, especie } = await cenario();

      const resposta = await enviar('post', tenant, '/patients', {
        clinicId: clinica,
        name: 'Rex',
        speciesId: especie,
        sex: 'M',
        birthDate: '2999-01-01',
      });

      expect(resposta.status).toBe(422);
      expect(resposta.body).toMatchObject({ code: 'PATIENT_BIRTH_DATE_FUTURE' });
    });

    it('altera espécie e tutor, mas o tutor continua tendo de ser da mesma clínica', async () => {
      const { tenant, clinica, especie, tutor } = await cenario();
      const criado = await enviar('post', tenant, '/patients', {
        clinicId: clinica,
        name: 'Rex',
        speciesId: especie,
        sex: 'UNKNOWN',
      });
      const { id } = criado.body as PatientView;
      const outraEspecie = await f.species(tenant);

      const alterado = await enviar('patch', tenant, `/patients/${id}`, {
        speciesId: outraEspecie,
        tutorId: tutor,
        sex: 'F',
        birthDate: '2999-01-01',
      });
      const corrigido = await enviar('patch', tenant, `/patients/${id}`, {
        speciesId: outraEspecie,
        tutorId: tutor,
        birthDateIsEstimated: true,
      });
      const tutorAlheio = await enviar('patch', tenant, `/patients/${id}`, {
        tutorId: await f.tutor(tenant, await f.clinic(tenant)),
      });

      expect(alterado.status).toBe(422);
      expect(corrigido.status).toBe(200);
      expect(corrigido.body).toMatchObject({
        speciesId: outraEspecie,
        tutorId: tutor,
        birthDateIsEstimated: true,
      });
      expect(tutorAlheio.body).toMatchObject({ code: 'PATIENT_TUTOR_NOT_FOUND' });
    });

    it('lista por tutor e por clínica, só no próprio laboratório', async () => {
      const { tenant, clinica, especie, tutor } = await cenario();
      const outro = await f.tenant();
      await f.patient(tenant, clinica, especie, { tutor_id: tutor });
      await f.patient(tenant, clinica, especie);
      await f.patient(tenant, await f.clinic(tenant), especie);
      await f.patient(outro, await f.clinic(outro), await f.species(outro));

      const doTutor = await enviar('get', tenant, `/patients?tutorId=${tutor}`);
      const daClinica = await enviar('get', tenant, `/patients?clinicId=${clinica}`);
      const todos = await enviar('get', tenant, '/patients');

      expect((doTutor.body as Pagina<PatientView>).items).toHaveLength(1);
      expect((daClinica.body as Pagina<PatientView>).items).toHaveLength(2);
      expect((todos.body as Pagina<PatientView>).items).toHaveLength(3);
    });

    it('paciente de outro laboratório não existe (404)', async () => {
      const { tenant } = await cenario();
      const outro = await f.tenant();
      const alheio = await f.patient(outro, await f.clinic(outro), await f.species(outro));

      const lido = await enviar('get', tenant, `/patients/${alheio}`);
      const alterado = await enviar('patch', tenant, `/patients/${alheio}`, { name: 'X' });

      expect([lido.status, alterado.status]).toEqual([404, 404]);
      expect(lido.body).toMatchObject({ code: 'PATIENT_NOT_FOUND' });
    });

    it('cadastrar paciente exige patient.write', async () => {
      const { tenant, clinica, especie } = await cenario();

      const resposta = await enviar(
        'post',
        tenant,
        '/patients',
        { clinicId: clinica, name: 'Rex', speciesId: especie, sex: 'M' },
        await token(tenant, ['patient.read']),
      );

      expect(resposta.status).toBe(403);
    });
  });
});
