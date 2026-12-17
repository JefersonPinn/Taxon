import type { InvitationStatus, MemberType } from '@taxon/shared';

export const invitationsMessages = {
  title: 'Convites',
  create: 'Novo convite',
  formTitle: 'Novo convite',
  email: 'E-mail',
  memberType: 'Tipo de vínculo',
  profile: 'Perfil',
  chooseProfile: 'Escolha um perfil',
  profilesForbidden:
    'Para convidar, você precisa também da permissão de gerenciar perfis, para escolher o perfil do convidado.',
  emailRequired: 'Informe o e-mail.',
  profileRequired: 'Escolha um perfil.',
  submit: 'Enviar convite',
  cancel: 'Cancelar',
  status: 'Situação',
  actions: 'Ações',
  profiles: 'Perfis',
  type: 'Tipo',
  profilesCount: (n: number) => (n === 1 ? '1 perfil' : `${n} perfis`),
  revokeAction: 'Revogar',
  revoke: (email: string) => `Revogar convite de ${email}`,
  confirmRevoke: 'Confirmar revogação',
  back: 'Voltar',
  tokenTitle: (email: string) => `Convite criado para ${email}`,
  tokenHint:
    'Entregue este token ao convidado. Ele só é exibido agora e não poderá ser consultado depois.',
  close: 'Fechar',
  memberTypes: {
    LAB: 'Laboratório',
    CLINIC: 'Clínica',
  } satisfies Record<MemberType, string>,
  statuses: {
    PENDENTE: 'Pendente',
    ACEITO: 'Aceito',
    REVOGADO: 'Revogado',
    EXPIRADO: 'Expirado',
  } satisfies Record<InvitationStatus, string>,
  loadMore: 'Carregar mais',
  empty: 'Nenhum convite enviado.',
  loading: 'Carregando…',
} as const;
