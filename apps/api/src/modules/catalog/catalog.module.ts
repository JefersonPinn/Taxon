import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CreateSampleTypeUseCase } from './application/create-sample-type.use-case.js';
import { CreateSpeciesUseCase } from './application/create-species.use-case.js';
import { ListSampleTypesUseCase } from './application/list-sample-types.use-case.js';
import { ListSpeciesUseCase } from './application/list-species.use-case.js';
import { UpdateSampleTypeUseCase } from './application/update-sample-type.use-case.js';
import { UpdateSpeciesUseCase } from './application/update-species.use-case.js';
import { SAMPLE_TYPE_REPOSITORY, SPECIES_REPOSITORY } from './domain/ports.js';
import { PgSampleTypeRepository } from './infrastructure/pg-sample-type.repository.js';
import { PgSpeciesRepository } from './infrastructure/pg-species.repository.js';
import { SampleTypesController } from './interface/sample-types.controller.js';
import { SpeciesController } from './interface/species.controller.js';

/** Catálogo técnico do laboratório (PLANEJAMENTO §7.3): espécies, amostras, analitos, exames. */
@Module({
  imports: [AuthModule],
  controllers: [SpeciesController, SampleTypesController],
  providers: [
    { provide: SPECIES_REPOSITORY, useClass: PgSpeciesRepository },
    { provide: SAMPLE_TYPE_REPOSITORY, useClass: PgSampleTypeRepository },
    ListSpeciesUseCase,
    CreateSpeciesUseCase,
    UpdateSpeciesUseCase,
    ListSampleTypesUseCase,
    CreateSampleTypeUseCase,
    UpdateSampleTypeUseCase,
  ],
})
export class CatalogModule {}
