import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  pageQuerySchema,
  updateMembershipRequestSchema,
  type MemberView,
  type Page,
  type PageQuery,
  type UpdateMembershipRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { ListMembersUseCase } from '../application/list-members.use-case.js';
import { UpdateMembershipStatusUseCase } from '../application/update-membership-status.use-case.js';

/** Usuários do laboratório, identificados pelo vínculo (a conta é global). */
@Controller('users')
export class UsersController {
  constructor(
    private readonly listMembers: ListMembersUseCase,
    private readonly updateStatus: UpdateMembershipStatusUseCase,
  ) {}

  @Get()
  @RequirePermission('user.manage')
  async list(@Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery): Promise<Page<MemberView>> {
    return await this.listMembers.execute(query);
  }

  @Patch(':membershipId')
  @RequirePermission('user.manage')
  async update(
    // Id malformado responde como inexistente: 404, sem diferenciar.
    @Param('membershipId', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }))
    membershipId: string,
    @Body(new ZodBodyPipe(updateMembershipRequestSchema)) body: UpdateMembershipRequest,
  ): Promise<MemberView> {
    return await this.updateStatus.execute(membershipId, body);
  }
}
