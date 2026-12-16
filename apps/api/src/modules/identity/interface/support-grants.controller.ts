import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { supportGrantRequestSchema, type SupportGrantRequest } from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateSupportGrantUseCase } from '../application/create-support-grant.use-case.js';

@Controller('support-grants')
export class SupportGrantsController {
  constructor(private readonly createGrant: CreateSupportGrantUseCase) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('support.grant')
  async create(
    @Body(new ZodBodyPipe(supportGrantRequestSchema)) body: SupportGrantRequest,
  ): Promise<{ id: string }> {
    return await this.createGrant.execute(body);
  }
}
