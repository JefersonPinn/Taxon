import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CreateAnalyteUseCase } from './application/create-analyte.use-case.js';
import { CreateExamUseCase } from './application/create-exam.use-case.js';
import { CreateReferenceRangeUseCase } from './application/create-reference-range.use-case.js';
import { CreateSampleTypeUseCase } from './application/create-sample-type.use-case.js';
import { ListReferenceRangesUseCase } from './application/list-reference-ranges.use-case.js';
import { PgReferenceRangeRepository } from './infrastructure/pg-reference-range.repository.js';
import { ReferenceRangesController } from './interface/reference-ranges.controller.js';
import { CreateSpeciesUseCase } from './application/create-species.use-case.js';
import { ListAnalytesUseCase } from './application/list-analytes.use-case.js';
import { ListExamsUseCase } from './application/list-exams.use-case.js';
import { ListSampleTypesUseCase } from './application/list-sample-types.use-case.js';
import { ListSpeciesUseCase } from './application/list-species.use-case.js';
import { UpdateAnalyteUseCase } from './application/update-analyte.use-case.js';
import { UpdateExamUseCase } from './application/update-exam.use-case.js';
import { UpdateSampleTypeUseCase } from './application/update-sample-type.use-case.js';
import { UpdateSpeciesUseCase } from './application/update-species.use-case.js';
import {
  ANALYTE_REPOSITORY,
  EXAM_REPOSITORY,
  REFERENCE_RANGE_REPOSITORY,
  SAMPLE_TYPE_REPOSITORY,
  SPECIES_REPOSITORY,
} from './domain/ports.js';
import { PgAnalyteRepository } from './infrastructure/pg-analyte.repository.js';
import { PgExamRepository } from './infrastructure/pg-exam.repository.js';
import { PgSampleTypeRepository } from './infrastructure/pg-sample-type.repository.js';
import { PgSpeciesRepository } from './infrastructure/pg-species.repository.js';
import { AnalytesController } from './interface/analytes.controller.js';
import { ExamsController } from './interface/exams.controller.js';
import { SampleTypesController } from './interface/sample-types.controller.js';
import { SpeciesController } from './interface/species.controller.js';

/** Catálogo técnico do laboratório (PLANEJAMENTO §7.3): espécies, amostras, analitos, exames. */
@Module({
  imports: [AuthModule],
  controllers: [
    SpeciesController,
    SampleTypesController,
    AnalytesController,
    ExamsController,
    ReferenceRangesController,
  ],
  providers: [
    { provide: SPECIES_REPOSITORY, useClass: PgSpeciesRepository },
    ListSpeciesUseCase,
    CreateSpeciesUseCase,
    UpdateSpeciesUseCase,
    { provide: SAMPLE_TYPE_REPOSITORY, useClass: PgSampleTypeRepository },
    ListSampleTypesUseCase,
    CreateSampleTypeUseCase,
    UpdateSampleTypeUseCase,
    { provide: ANALYTE_REPOSITORY, useClass: PgAnalyteRepository },
    ListAnalytesUseCase,
    CreateAnalyteUseCase,
    UpdateAnalyteUseCase,
    { provide: EXAM_REPOSITORY, useClass: PgExamRepository },
    ListExamsUseCase,
    CreateExamUseCase,
    UpdateExamUseCase,
    { provide: REFERENCE_RANGE_REPOSITORY, useClass: PgReferenceRangeRepository },
    ListReferenceRangesUseCase,
    CreateReferenceRangeUseCase,
  ],
})
export class CatalogModule {}
