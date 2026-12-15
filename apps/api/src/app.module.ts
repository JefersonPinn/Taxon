import { Module } from '@nestjs/common';
import { AuthModule } from './core/auth/auth.module.js';
import { CoreModule } from './core/core.module.js';
import { HealthModule } from './core/health/health.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';

@Module({ imports: [CoreModule, AuthModule, HealthModule, IdentityModule] })
export class AppModule {}
