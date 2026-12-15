import { v7 as uuidv7 } from 'uuid';

/** Porta de ids (CLAUDE.md §4.3): UUID v7 gerado na aplicação. */
export interface IdGenerator {
  next(): string;
}

export const ID_GENERATOR = Symbol('IdGenerator');

export class UuidV7Generator implements IdGenerator {
  next(): string {
    return uuidv7();
  }
}
