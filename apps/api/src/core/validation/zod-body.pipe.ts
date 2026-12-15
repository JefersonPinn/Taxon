import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Valida o corpo com o schema de `packages/shared`; falha vira 400 problem+json. */
export class ZodBodyPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const resultado = this.schema.safeParse(value);
    if (!resultado.success) {
      throw new BadRequestException();
    }
    return resultado.data;
  }
}
