const DATA_DECLARADA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

/** Data declarada (`YYYY-MM-DD`, ex.: nascimento) exibida como foi gravada, sem fuso. */
export function formatIsoDate(iso: string): string {
  return DATA_DECLARADA.format(new Date(`${iso}T00:00:00Z`));
}
