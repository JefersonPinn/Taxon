import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenService } from '../../src/core/auth/access-token.service.js';
import { AuthModule } from '../../src/core/auth/auth.module.js';
import { StepTokenService } from '../../src/core/auth/step-token.service.js';
import { Totp } from '../../src/core/auth/totp.js';
import { APP_CONFIG } from '../../src/core/config/config.js';
import { CoreModule } from '../../src/core/core.module.js';
import { SecretCipher } from '../../src/core/crypto/secret-cipher.js';
import { syncPermissions } from '../../src/core/db/seed/sync-permissions.js';
import { CLOCK, FixedClock } from '../../src/core/time/clock.js';
import { IdentityModule } from '../../src/modules/identity/identity.module.js';
import { AuthFixtureModule } from '../fixtures/routes/auth-fixture.module.js';
import { TEST_MFA_ENCRYPTION_KEY, testAppConfig } from '../support/app/test-config.js';
import { DbFixtures } from '../support/db/fixtures.js';
import { createTestDatabase, type TestDatabase } from '../support/db/test-database.js';

const totp = new Totp();
const CINCO_MINUTOS = 5 * 60_000;

interface Assinante {
  readonly id: string;
  readonly secret: string | undefined;
  readonly token: string;
}

describe('[RN-IDN-05] step-up para assinar e retificar laudo', () => {
  let db: TestDatabase;
  let f: DbFixtures;
  let app: INestApplication<Server>;
  let clock: FixedClock;
  let tokens: AccessTokenService;

  const http = () => request(app.getHttpServer());

  /** Usuário com vínculo no tenant e perfil TENANT com `report.sign`; MFA configurado por padrão. */
  async function assinante({
    tenant,
    userId,
    mfa = true,
  }: { tenant?: string; userId?: string; mfa?: boolean } = {}): Promise<Assinante> {
    const t = tenant ?? (await f.tenant());
    const id = userId ?? (await f.user({ email: `u${uuidv7()}@teste.local` }));
    const membershipId = uuidv7();
    await db.owner.query(
      "INSERT INTO memberships (tenant_id, id, user_id, member_type) VALUES ($1, $2, $3, 'LAB')",
      [t, membershipId, id],
    );
    const perfil = await f.accessProfile(t, 'LAB');
    await f.grantPermission(t, perfil, 'report.sign');
    await f.assignProfile(t, membershipId, perfil, { scope_type: 'TENANT' });
    await f.credential(t, id);
    let secret: string | undefined;
    if (mfa) {
      secret = totp.generate('assinante').secret;
      const cifrado = new SecretCipher(TEST_MFA_ENCRYPTION_KEY).encrypt(
        Buffer.from(secret, 'utf8'),
        `user:${id}`,
      );
      await db.owner.query(
        'UPDATE users SET mfa_enabled = true, mfa_secret_enc = $2 WHERE id = $1',
        [id, cifrado],
      );
    }
    const token = await tokens.issue({ userId: id, tenantId: t, membershipId });
    return { id, secret, token };
  }

  const codigo = (secret: string | undefined) => totp.codeAt(secret ?? '', clock.now());

  const stepUp = (token: string | undefined, code: string) => {
    const req = http().post('/auth/step-up').send({ code });
    return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
  };

  const tokenDeStepUp = async (a: Assinante) =>
    ((await stepUp(a.token, codigo(a.secret))).body as { stepUpToken: string }).stepUpToken;

  const assinar = (token: string, stepUpToken?: string) => {
    const req = http().get('/fx/assinatura').set('Authorization', `Bearer ${token}`);
    return stepUpToken === undefined ? req : req.set('X-Step-Up-Token', stepUpToken);
  };

  beforeAll(async () => {
    db = await createTestDatabase();
    await syncPermissions(db.owner);
    f = new DbFixtures(db.owner);
    clock = new FixedClock(new Date('2026-03-02T12:00:00Z'));
    const ref = await Test.createTestingModule({
      imports: [CoreModule, AuthModule, IdentityModule, AuthFixtureModule],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(testAppConfig(db.name))
      .overrideProvider(CLOCK)
      .useValue(clock)
      .compile();
    app = ref.createNestApplication<INestApplication<Server>>();
    await app.init();
    tokens = app.get(AccessTokenService);
  });

  afterAll(async () => {
    await app.close();
    await db.drop();
  });

  it('com o código do autenticador, emite o token de step-up que libera a assinatura', async () => {
    const a = await assinante();

    const resposta = await stepUp(a.token, codigo(a.secret));

    expect(resposta.status).toBe(200);
    const { stepUpToken } = resposta.body as { stepUpToken: string };
    expect((await assinar(a.token, stepUpToken)).status).toBe(200);
  });

  it('sem step-up, a assinatura responde 403 STEP_UP_REQUIRED', async () => {
    const a = await assinante();

    const resposta = await assinar(a.token);

    expect(resposta.status).toBe(403);
    expect(resposta.body).toMatchObject({ code: 'STEP_UP_REQUIRED' });
  });

  it('step-up vale até 5 minutos; depois disso dá STEP_UP_REQUIRED', async () => {
    const a = await assinante();
    const stepUpToken = await tokenDeStepUp(a);

    clock.advance(CINCO_MINUTOS - 1_000);
    expect((await assinar(a.token, stepUpToken)).status).toBe(200);

    clock.advance(2_000);
    const resposta = await assinar(a.token, stepUpToken);
    expect(resposta.status).toBe(403);
    expect(resposta.body).toMatchObject({ code: 'STEP_UP_REQUIRED' });
  });

  it('código errado recebe 401 INVALID_MFA_CODE', async () => {
    const a = await assinante();
    const certo = codigo(a.secret);
    const errado = certo === '000000' ? '111111' : '000000';

    const resposta = await stepUp(a.token, errado);

    expect(resposta.status).toBe(401);
    expect(resposta.body).toMatchObject({ code: 'INVALID_MFA_CODE' });
  });

  it('quem não configurou MFA recebe 403 MFA_REQUIRED no step-up', async () => {
    const a = await assinante({ mfa: false });

    const resposta = await stepUp(a.token, '123456');

    expect(resposta.status).toBe(403);
    expect(resposta.body).toMatchObject({ code: 'MFA_REQUIRED' });
  });

  it('step-up exige access token válido', async () => {
    expect((await stepUp(undefined, '123456')).status).toBe(401);
    expect((await stepUp('a.b.c', '123456')).status).toBe(401);
  });

  it('token do suporte da plataforma não faz step-up (suporte só lê)', async () => {
    const a = await assinante();
    const suporte = await tokens.issue({
      userId: a.id,
      tenantId: await f.tenant(),
      supportGrantId: uuidv7(),
    });

    expect((await stepUp(suporte, codigo(a.secret))).status).toBe(401);
  });

  it('corpo inválido recebe 400', async () => {
    const a = await assinante();

    expect((await stepUp(a.token, '12ab')).status).toBe(400);
  });

  it('step-up de outro usuário não vale', async () => {
    const dono = await assinante();
    const outro = await assinante();

    const resposta = await assinar(outro.token, await tokenDeStepUp(dono));

    expect(resposta.body).toMatchObject({ code: 'STEP_UP_REQUIRED' });
  });

  it('step-up feito em um laboratório não vale em outro', async () => {
    const noA = await assinante();
    const noB = await assinante({ userId: noA.id });

    const resposta = await assinar(noB.token, await tokenDeStepUp(noA));

    expect(resposta.body).toMatchObject({ code: 'STEP_UP_REQUIRED' });
  });

  it('token de etapa do login não vale como step-up', async () => {
    const a = await assinante();
    const etapa = await app.get(StepTokenService).issue(a.id, 'MFA');

    const resposta = await assinar(a.token, etapa);

    expect(resposta.body).toMatchObject({ code: 'STEP_UP_REQUIRED' });
  });

  it('token de step-up não serve como access token', async () => {
    const a = await assinante();

    expect((await assinar(await tokenDeStepUp(a))).status).toBe(401);
  });
});
