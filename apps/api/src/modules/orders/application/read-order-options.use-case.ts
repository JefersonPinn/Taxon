import { Inject, Injectable } from '@nestjs/common';
import type {
  BranchOption,
  ClinicAccess,
  NamedOption,
  PricedExamOption,
  VetOption,
} from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ORDER_OPTIONS, type OrderOptionsRepository } from '../domain/option-ports.js';

/** Listas de apoio para abrir pedido (PLANEJAMENTO §15); o escopo já foi conferido pelo guard. */
@Injectable()
export class ReadOrderOptionsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(ORDER_OPTIONS) private readonly options: OrderOptionsRepository,
  ) {}

  async labUnits(): Promise<readonly NamedOption[]> {
    return await this.uow.run((tx) => this.options.labUnits(tx));
  }

  async clinics(): Promise<readonly NamedOption[]> {
    return await this.uow.run((tx) => this.options.clinics(tx));
  }

  async branchesOf(clinicId: string): Promise<readonly BranchOption[]> {
    return await this.uow.run((tx) => this.options.branches(tx, [clinicId], []));
  }

  async reachableBranches(reach: ClinicAccess): Promise<readonly BranchOption[]> {
    return await this.uow.run((tx) =>
      this.options.branches(tx, reach.clinicIds, reach.clinicBranchIds),
    );
  }

  async vets(branchId: string): Promise<readonly VetOption[]> {
    return await this.uow.run((tx) => this.options.vets(tx, branchId));
  }

  async pricedExams(clinicId: string): Promise<readonly PricedExamOption[]> {
    return await this.uow.run((tx) => this.options.pricedExams(tx, clinicId));
  }
}
