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
  acceptInvitationAsMemberRequestSchema,
  acceptInvitationRequestSchema,
  createInvitationRequestSchema,
  pageQuerySchema,
  type AcceptedInvitationView,
  type AcceptInvitationAsMemberRequest,
  type AcceptInvitationRequest,
  type CreatedInvitationView,
  type CreateInvitationRequest,
  type InvitationView,
  type Page,
  type PageQuery,
} from '@taxon/shared';
import {
  Authenticated,
  Public,
  RequirePermission,
} from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { AcceptInvitationAsMemberUseCase } from '../application/accept-invitation-as-member.use-case.js';
import { AcceptInvitationUseCase } from '../application/accept-invitation.use-case.js';
import { CreateInvitationUseCase } from '../application/create-invitation.use-case.js';
import { ListInvitationsUseCase } from '../application/list-invitations.use-case.js';
import { RevokeInvitationUseCase } from '../application/revoke-invitation.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly listInvitations: ListInvitationsUseCase,
    private readonly createInvitation: CreateInvitationUseCase,
    private readonly revokeInvitation: RevokeInvitationUseCase,
    private readonly acceptInvitation: AcceptInvitationUseCase,
    private readonly acceptAsMember: AcceptInvitationAsMemberUseCase,
  ) {}

  @Get()
  @RequirePermission('user.manage')
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<InvitationView>> {
    return await this.listInvitations.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('user.manage')
  async create(
    @Body(new ZodBodyPipe(createInvitationRequestSchema)) body: CreateInvitationRequest,
  ): Promise<CreatedInvitationView> {
    return await this.createInvitation.execute(body);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @RequirePermission('user.manage')
  async revoke(@Param('id', uuid()) id: string): Promise<InvitationView> {
    return await this.revokeInvitation.execute(id);
  }

  @Post('accept')
  @HttpCode(201)
  @Public()
  async accept(
    @Body(new ZodBodyPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<AcceptedInvitationView> {
    return await this.acceptInvitation.execute(body);
  }

  @Post('accept-as-member')
  @HttpCode(201)
  @Authenticated()
  async acceptMember(
    @Body(new ZodBodyPipe(acceptInvitationAsMemberRequestSchema))
    body: AcceptInvitationAsMemberRequest,
  ): Promise<AcceptedInvitationView> {
    return await this.acceptAsMember.execute(body);
  }
}
