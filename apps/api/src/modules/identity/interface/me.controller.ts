import { Controller, Get, Req } from '@nestjs/common';
import { Authenticated } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import type { MeView } from '@taxon/shared';
import { GetMeUseCase } from '../application/get-me.use-case.js';

@Controller('me')
export class MeController {
  constructor(private readonly getMe: GetMeUseCase) {}

  @Get()
  @Authenticated()
  async me(@Req() request: AuthenticatedRequest): Promise<MeView> {
    return await this.getMe.execute(request.auth);
  }
}
