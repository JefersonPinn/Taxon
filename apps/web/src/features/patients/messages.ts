import type { PatientSex } from '@taxon/shared';

export const sexLabels: Record<PatientSex, string> = {
  M: 'Macho',
  F: 'Fêmea',
  UNKNOWN: 'Não informado',
};

export const patientsMessages = {
  title: 'Pacientes',
  create: 'Novo paciente',
  edit: (nome: string) => `Editar ${nome}`,
  formCreate: 'Novo paciente',
  formEdit: 'Editar paciente',
  name: 'Nome',
  clinic: 'Clínica',
  selectClinic: 'Selecione a clínica',
  species: 'Espécie',
  selectSpecies: 'Selecione a espécie',
  tutor: 'Tutor',
  noTutor: 'Sem tutor',
  sex: 'Sexo',
  breed: 'Raça',
  birthDate: 'Nascimento',
  birthDateEstimated: 'Data estimada',
  neutered: 'Castrado',
  notInformed: 'Não informado',
  yes: 'Sim',
  no: 'Não',
  microchip: 'Microchip',
  estimated: '(estimada)',
  actions: 'Ações',
  save: 'Salvar',
  cancel: 'Cancelar',
  loadMore: 'Carregar mais',
  empty: 'Nenhum paciente cadastrado.',
  loading: 'Carregando…',
  noValue: '—',
} as const;
