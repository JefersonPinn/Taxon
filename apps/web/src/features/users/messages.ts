import type { MemberType, RecordStatus } from '@taxon/shared';

export const usersMessages = {
  title: 'Usuários',
  name: 'Nome',
  email: 'E-mail',
  memberType: 'Tipo de vínculo',
  status: 'Situação',
  actions: 'Ações',
  deactivate: (nome: string) => `Desativar ${nome}`,
  reactivate: (nome: string) => `Reativar ${nome}`,
  deactivateLabel: 'Desativar',
  reactivateLabel: 'Reativar',
  memberTypes: {
    LAB: 'Laboratório',
    CLINIC: 'Clínica',
  } satisfies Record<MemberType, string>,
  statuses: {
    ATIVO: 'Ativo',
    INATIVO: 'Inativo',
  } satisfies Record<RecordStatus, string>,
  loadMore: 'Carregar mais',
  empty: 'Nenhum usuário no laboratório.',
  loading: 'Carregando…',
} as const;
