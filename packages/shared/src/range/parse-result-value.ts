import { Decimal } from 'decimal.js';

export interface ParsedResultValue {
  readonly value: string;
  readonly valueRaw: string;
}

const DECIMAL_INPUT = /^-?\d+(?:[.,]\d+)?$/;

/** Normaliza o valor digitado (vírgula ou ponto) para string decimal; `valueRaw` guarda o original. */
export function parseResultValue(raw: string): ParsedResultValue | null {
  const trimmed = raw.trim();
  if (!DECIMAL_INPUT.test(trimmed)) {
    return null;
  }
  return { value: new Decimal(trimmed.replace(',', '.')).toFixed(), valueRaw: raw };
}
