import { Module } from '@nestjs/common';
import { AuthModule } from './core/auth/auth.module.js';
import { CoreModule } from './core/core.module.js';
import { HealthModule } from './core/health/health.module.js';
import { AccessModule } from './modules/access/access.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { OrganizationModule } from './modules/organization/organization.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PatientsModule } from './modules/patients/patients.module.js';
import { PricingModule } from './modules/pricing/pricing.module.js';

@Module({
  imports: [
    CoreModule,
    AuthModule,
    HealthModule,
    IdentityModule,
    OrganizationModule,
    PatientsModule,
    OrdersModule,
    PricingModule,
    AccessModule,
    CatalogModule,
  ],
})
export class AppModule {}
