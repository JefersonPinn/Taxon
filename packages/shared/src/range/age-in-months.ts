const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function parseIsoDate(value: string): CalendarDate {
  if (!ISO_DATE.test(value)) {
    throw new RangeError(`data fora do formato AAAA-MM-DD: ${value}`);
  }
  return {
    year: Number(value.slice(0, 4)),
    month: Number(value.slice(5, 7)),
    day: Number(value.slice(8, 10)),
  };
}

/**
 * Meses completos entre o nascimento e a data (ambas datas de calendário, sem fuso).
 * Converter o instante da coleta para a data local do tenant é responsabilidade de quem chama.
 */
export function ageInMonths(birthDate: string, onDate: string): number {
  const birth = parseIsoDate(birthDate);
  const on = parseIsoDate(onDate);
  const months = (on.year - birth.year) * 12 + (on.month - birth.month);
  const age = on.day < birth.day ? months - 1 : months;
  if (age < 0) {
    throw new RangeError('data anterior ao nascimento');
  }
  return age;
}
