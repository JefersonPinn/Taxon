import { Injectable } from '@nestjs/common';
import type { LoginRequest } from '@taxon/shared';
import { StepTokenService } from '../../../core/auth/step-token.service.js';
import { CredentialVerifier } from './credential-verifier.js';
import { SessionIssuer, type AuthResult, type ClientInfo } from './session-issuer.js';

/** Etapa 1 do login: e-mail e senha (PLANEJAMENTO §6.1). */
@Injectable()
export class LoginUseCase {
  constructor(
    private readonly credentials: CredentialVerifier,
    private readonly steps: StepTokenService,
    private readonly issuer: SessionIssuer,
  ) {}

  async execute(input: LoginRequest, client: ClientInfo): Promise<AuthResult> {
    const user = await this.credentials.verify(input.email, input.password);
    if (user.mfaEnabled) {
      return { step: 'MFA', token: await this.steps.issue(user.id, 'MFA') };
    }
    return await this.issuer.afterAuthentication(user.id, client);
  }
}
