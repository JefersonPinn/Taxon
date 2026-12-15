/** Porta de tempo (CLAUDE.md §4.3): ninguém chama `new Date()` direto. */
export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('Clock');

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Relógio fixo para testes determinísticos; `advance` simula passagem de tempo. */
export class FixedClock implements Clock {
  constructor(private atual: Date) {}

  now(): Date {
    return new Date(this.atual.getTime());
  }

  advance(ms: number): void {
    this.atual = new Date(this.atual.getTime() + ms);
  }
}
