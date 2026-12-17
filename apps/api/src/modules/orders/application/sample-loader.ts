import type { SampleView } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { SampleNotFoundError } from '../domain/errors.js';
import type { LockedSample, SampleRepository } from '../domain/sample-ports.js';

export async function lockSample(
  samples: SampleRepository,
  tx: Transaction,
  id: string,
): Promise<LockedSample> {
  const amostra = await samples.lock(tx, id);
  if (amostra === undefined) {
    throw new SampleNotFoundError();
  }
  return amostra;
}

export async function loadSample(
  samples: SampleRepository,
  tx: Transaction,
  id: string,
): Promise<SampleView> {
  const amostra = await samples.find(tx, id);
  if (amostra === undefined) {
    throw new SampleNotFoundError();
  }
  return amostra;
}
