import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  assignProfileRequestSchema,
  type AssignProfileRequest,
  type MembershipProfileView,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { AssignProfileUseCase } from '../application/assign-profile.use-case.js';
import { ListProfileAssignmentsUseCase } from '../application/list-profile-assignments.use-case.js';
import { RemoveProfileAssignmentUseCase } from '../application/remove-profile-assignment.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@Controller('memberships/:membershipId/profiles')
export class MembershipProfilesController {
  constructor(
    private readonly listAssignments: ListProfileAssignmentsUseCase,
    private readonly assignProfile: AssignProfileUseCase,
    private readonly removeAssignment: RemoveProfileAssignmentUseCase,
  ) {}

  @Get()
  @RequirePermission('user.manage')
  async list(
    @Param('membershipId', uuid()) membershipId: string,
  ): Promise<readonly MembershipProfileView[]> {
    return await this.listAssignments.execute(membershipId);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('user.manage')
  async assign(
    @Param('membershipId', uuid()) membershipId: string,
    @Body(new ZodBodyPipe(assignProfileRequestSchema)) body: AssignProfileRequest,
  ): Promise<MembershipProfileView> {
    return await this.assignProfile.execute(membershipId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('user.manage')
  async remove(
    @Param('membershipId', uuid()) membershipId: string,
    @Param('id', uuid()) id: string,
  ): Promise<void> {
    await this.removeAssignment.execute(membershipId, id);
  }
}
