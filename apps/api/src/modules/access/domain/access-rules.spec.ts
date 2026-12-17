import type { ProfileGrant, ProfileId } from '@taxon/shared';
import { describe, expect, it } from 'vitest';
import { assertAssignable, assertGrantable, assertSameAudience } from './access-rules.js';
import {
  PermissionNotGrantableError,
  ProfileAudienceMismatchError,
  ProfileInactiveError,
} from './errors.js';

const gerente: readonly ProfileGrant[] = [
  {
    profileId: 'p' as ProfileId,
    profileName: 'Gerente',
    permissions: ['order.read', 'user.manage'],
    scope: { type: 'TENANT' },
  },
];

describe('[RN-PRM-11] assertGrantable', () => {
  it('aceita permissões que quem concede tem', () => {
    expect(() => {
      assertGrantable(gerente, ['order.read']);
    }).not.toThrow();
  });

  it('recusa permissão que quem concede não tem', () => {
    expect(() => {
      assertGrantable(gerente, ['order.read', 'report.sign']);
    }).toThrow(PermissionNotGrantableError);
  });
});

describe('[RN-PRM-05] assertSameAudience', () => {
  it('aceita permissões da audiência do perfil', () => {
    expect(() => {
      assertSameAudience('LAB', ['order.read']);
    }).not.toThrow();
  });

  it('recusa permissão de outra audiência', () => {
    expect(() => {
      assertSameAudience('LAB', ['order.read', 'clinic.order.read']);
    }).toThrow(ProfileAudienceMismatchError);
  });
});

describe('[RN-PRM-05] assertAssignable', () => {
  const perfil = { audience: 'LAB', isActive: true } as const;

  it('aceita perfil LAB com escopo de unidade em vínculo do laboratório', () => {
    expect(() => {
      assertAssignable('LAB', perfil, 'LAB_UNIT');
    }).not.toThrow();
  });

  it('recusa perfil desativado', () => {
    expect(() => {
      assertAssignable('LAB', { ...perfil, isActive: false }, 'TENANT');
    }).toThrow(ProfileInactiveError);
  });

  it('recusa perfil de outra audiência que o vínculo', () => {
    expect(() => {
      assertAssignable('CLINIC', perfil, 'TENANT');
    }).toThrow(ProfileAudienceMismatchError);
  });

  it('recusa escopo incompatível com a audiência', () => {
    expect(() => {
      assertAssignable('LAB', perfil, 'CLINIC');
    }).toThrow(ProfileAudienceMismatchError);
  });
});
