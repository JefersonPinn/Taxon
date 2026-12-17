import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  createProfileRequestSchema,
  pageQuerySchema,
  replaceProfilePermissionsRequestSchema,
  updateProfileRequestSchema,
  type CreateProfileRequest,
  type Page,
  type PageQuery,
  type ProfileView,
  type ReplaceProfilePermissionsRequest,
  type UpdateProfileRequest,
} from '@taxon/shared';
import { RequirePermission } from '../../../core/auth/permission.decorators.js';
import { ZodBodyPipe } from '../../../core/validation/zod-body.pipe.js';
import { CreateProfileUseCase } from '../application/create-profile.use-case.js';
import { ListProfilesUseCase } from '../application/list-profiles.use-case.js';
import { ReplaceProfilePermissionsUseCase } from '../application/replace-profile-permissions.use-case.js';
import { UpdateProfileUseCase } from '../application/update-profile.use-case.js';

/** Id malformado responde como inexistente: 404, sem diferenciar. */
const uuid = () => new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@Controller('profiles')
export class ProfilesController {
  constructor(
    private readonly listProfiles: ListProfilesUseCase,
    private readonly createProfile: CreateProfileUseCase,
    private readonly updateProfile: UpdateProfileUseCase,
    private readonly replacePermissions: ReplaceProfilePermissionsUseCase,
  ) {}

  @Get()
  @RequirePermission('profile.manage')
  async list(
    @Query(new ZodBodyPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<Page<ProfileView>> {
    return await this.listProfiles.execute(query);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('profile.manage')
  async create(
    @Body(new ZodBodyPipe(createProfileRequestSchema)) body: CreateProfileRequest,
  ): Promise<ProfileView> {
    return await this.createProfile.execute(body);
  }

  @Patch(':id')
  @RequirePermission('profile.manage')
  async update(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(updateProfileRequestSchema)) body: UpdateProfileRequest,
  ): Promise<ProfileView> {
    return await this.updateProfile.execute(id, body);
  }

  @Put(':id/permissions')
  @RequirePermission('profile.manage')
  async putPermissions(
    @Param('id', uuid()) id: string,
    @Body(new ZodBodyPipe(replaceProfilePermissionsRequestSchema))
    body: ReplaceProfilePermissionsRequest,
  ): Promise<ProfileView> {
    return await this.replacePermissions.execute(id, body);
  }
}
