import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/permission.decorators.js';

@Controller('health')
export class HealthController {
  @Get()
  @Public()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
