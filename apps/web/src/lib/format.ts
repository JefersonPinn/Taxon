/** Decimal da API (texto com ponto) exibido em pt-BR, sem passar por float. */
export const decimalPtBr = (v: string): string => v.replace('.', ',');

/** Decimal digitado em pt-BR vai à API como texto com ponto; vazio vira `null`. */
export const decimalFromInput = (v: string): string | null =>
  v.trim() === '' ? null : v.trim().replace(',', '.');

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Dinheiro da API (texto com ponto) em BRL; o Intl recebe o texto, sem virar float. */
export const formatBrl = (v: string): string => BRL.format(v as `${number}`);

const DATA_DECLARADA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

/** Data declarada (`YYYY-MM-DD`, ex.: nascimento) exibida como foi gravada, sem fuso. */
export function formatIsoDate(iso: string): string {
  return DATA_DECLARADA.format(new Date(`${iso}T00:00:00Z`));
}
