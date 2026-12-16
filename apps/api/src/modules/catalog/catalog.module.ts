import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CreateSpeciesUseCase } from './application/create-species.use-case.js';
import { ListSpeciesUseCase } from './application/list-species.use-case.js';
import { UpdateSpeciesUseCase } from './application/update-species.use-case.js';
import { SPECIES_REPOSITORY } from './domain/ports.js';
import { PgSpeciesRepository } from './infrastructure/pg-species.repository.js';
import { SpeciesController } from './interface/species.controller.js';

/** Catálogo técnico do laboratório (PLANEJAMENTO §7.3): espécies, amostras, analitos, exames. */
@Module({
  imports: [AuthModule],
  controllers: [SpeciesController],
  providers: [
    { provide: SPECIES_REPOSITORY, useClass: PgSpeciesRepository },
    ListSpeciesUseCase,
    CreateSpeciesUseCase,
    UpdateSpeciesUseCase,
  ],
})
export class CatalogModule {}
