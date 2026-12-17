import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  createCredentialRequestSchema,
  credentialListQuerySchema,
  suspendCredentialRequestSchema,
  verifyCredentialRequestSchema,
  type CreateCredentialRequest,
  type CredentialListQuery,
  type CredentialView,
  type Page,
  type SuspendCredentialRequest,
  type VerifyCredentialRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateCredentialUseCase } from '../application/create-credential.use-case.js';
import { ListCredentialsUseCase } from '../application/list-credentials.use-case.js';
import { SuspendCredentialUseCase } from '../application/suspend-credential.use-case.js';
import { VerifyCredentialUseCase } from '../application/verify-credential.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Cadastro com `user.manage`; leitura, verificação e suspensão com `credential.verify`. */
@Controller('credentials')
export class CredentialsController {
  constructor(
    private readonly listCredentials: ListCredentialsUseCase,
    private readonly createCredential: CreateCredentialUseCase,
    private readonly verifyCredential: VerifyCredentialUseCase,
    private readonly suspendCredential: SuspendCredentialUseCase,
  ) {}

  @Get()
  @RequirePermission('credential.verify')
  async list(
    @Query(new ZodBodyPipe(credentialListQuerySchema)) query: CredentialListQuery,
  ): Promise<Page<CredentialView>> {
    return await this.listCredentials.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('user.manage')
  async create(
    @Body(new ZodBodyPipe(createCredentialRequestSchema)) body: CreateCredentialRequest,
  ): Promise<CredentialView> {
    return await this.createCredential.execute(body);
  }

  @Post(':id/verify')
  @HttpCode(200)
  @RequirePermission('credential.verify')
  async verify(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(verifyCredentialRequestSchema)) body: VerifyCredentialRequest,
  ): Promise<CredentialView> {
    return await this.verifyCredential.execute(id, body);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @RequirePermission('credential.verify')
  async suspend(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(suspendCredentialRequestSchema)) body: SuspendCredentialRequest,
  ): Promise<CredentialView> {
    return await this.suspendCredential.execute(id, body);
  }
}
