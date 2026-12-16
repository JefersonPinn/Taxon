import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import {
  loginRequestSchema,
  mfaVerifyRequestSchema,
  stepUpRequestSchema,
  supportEnterRequestSchema,
  switchTenantRequestSchema,
  type LoginRequest,
  type MfaVerifyRequest,
  type StepUpRequest,
  type SupportEnterRequest,
  type SwitchTenantRequest,
} from '@taxon/shared';
import type { Request, Response } from 'express';
import { Public } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { EnterSupportUseCase } from '../application/enter-support.use-case.js';
import { LoginUseCase } from '../application/login.use-case.js';
import { LogoutUseCase } from '../application/logout.use-case.js';
import { RefreshSessionUseCase } from '../application/refresh-session.use-case.js';
import type { AuthResult, ClientInfo } from '../application/session-issuer.js';
import { StepUpUseCase } from '../application/step-up.use-case.js';
import { SwitchTenantUseCase } from '../application/switch-tenant.use-case.js';
import { VerifyMfaUseCase } from '../application/verify-mfa.use-case.js';
import { REFRESH_TTL_SECONDS } from '../infrastructure/pg-session-store.js';

const COOKIE = 'taxon_refresh';
const BEARER = /^Bearer (\S+)$/;

/** Lê um cookie do cabeçalho, sem depender de middleware. */
export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const parte of (header ?? '').split(';')) {
    const [chave, ...valor] = parte.trim().split('=');
    if (chave === name && valor.length > 0) {
      return valor.join('=');
    }
  }
  return undefined;
}

const cliente = (req: Request): ClientInfo => ({ ip: req.ip, userAgent: req.get('user-agent') });

/**
 * Rotas de login: públicas por natureza — cada uma autentica pelo próprio insumo (senha,
 * token de etapa, refresh em cookie, inclusive na troca de tenant, ou access token no step-up).
 */
@Controller('auth')
@Public()
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly verifyMfaUseCase: VerifyMfaUseCase,
    private readonly switchTenantUseCase: SwitchTenantUseCase,
    private readonly refreshUseCase: RefreshSessionUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly stepUpUseCase: StepUpUseCase,
    private readonly enterSupportUseCase: EnterSupportUseCase,
  ) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodBodyPipe(loginRequestSchema)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<object> {
    return responder(res, await this.loginUseCase.execute(body, cliente(req)));
  }

  @Post('mfa/verify')
  @HttpCode(200)
  async verifyMfa(
    @Body(new ZodBodyPipe(mfaVerifyRequestSchema)) body: MfaVerifyRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<object> {
    return responder(res, await this.verifyMfaUseCase.execute(body, cliente(req)));
  }

  @Post('switch-tenant')
  @HttpCode(200)
  async switchTenant(
    @Body(new ZodBodyPipe(switchTenantRequestSchema)) body: SwitchTenantRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<object> {
    const refreshToken = readCookie(req.headers.cookie, COOKIE);
    return responder(
      res,
      await this.switchTenantUseCase.execute({ ...body, refreshToken }, cliente(req)),
    );
  }

  @Post('step-up')
  @HttpCode(200)
  async stepUp(
    @Body(new ZodBodyPipe(stepUpRequestSchema)) body: StepUpRequest,
    @Req() req: Request,
  ): Promise<{ stepUpToken: string }> {
    const bearer = BEARER.exec(req.headers.authorization ?? '')?.[1];
    return await this.stepUpUseCase.execute({ ...body, bearer });
  }

  @Post('support/enter')
  @HttpCode(200)
  async enterSupport(
    @Body(new ZodBodyPipe(supportEnterRequestSchema)) body: SupportEnterRequest,
  ): Promise<{ accessToken: string; tenantId: string }> {
    return await this.enterSupportUseCase.execute(body);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<object> {
    return responder(
      res,
      await this.refreshUseCase.execute(readCookie(req.headers.cookie, COOKIE)),
    );
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.logoutUseCase.execute(readCookie(req.headers.cookie, COOKIE));
    res.cookie(COOKIE, '', { ...OPCOES_DO_COOKIE, maxAge: 0 });
  }
}

/** Refresh: httpOnly, Secure, SameSite=Strict, só nas rotas /auth (PLANEJAMENTO §5.2). */
const OPCOES_DO_COOKIE = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/auth',
} as const;

function responder(res: Response, resultado: AuthResult): object {
  if (resultado.step !== 'DONE') {
    return resultado;
  }
  const { refreshToken, ...corpo } = resultado;
  res.cookie(COOKIE, refreshToken, { ...OPCOES_DO_COOKIE, maxAge: REFRESH_TTL_SECONDS * 1000 });
  return corpo;
}
