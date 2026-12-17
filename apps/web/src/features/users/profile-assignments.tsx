import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  scopeAllowedForAudience,
  SCOPE_TYPES,
  type AssignProfileRequest,
  type MembershipProfileView,
  type MemberView,
  type ScopeType,
} from '@taxon/shared';
import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useAllBranches, useAllClinics, useAllLabUnits, useAllProfiles } from '@/lib/api/lookups';
import { useAssignments, useAssignProfile, useRemoveAssignment } from './api';
import { assignmentFormSchema, type AssignmentFormValues } from './assignment-schemas';
import { usersMessages as m } from './messages';

/** Permissão para listar o alvo de cada escopo; sem ela, o escopo não é oferecido. */
const PERMISSAO_DO_ALVO = {
  TENANT: null,
  LAB_UNIT: 'lab_unit.manage',
  CLINIC: 'clinic.manage',
  CLINIC_BRANCH: 'clinic.manage',
} as const satisfies Record<ScopeType, string | null>;

/**
 * Perfis do vínculo e o escopo em que cada um vale (PLANEJAMENTO §6.2). O público do perfil
 * e o escopo seguem `scopeAllowedForAudience` do shared; a API confere de novo.
 */
export function ProfileAssignments({ member }: { readonly member: MemberView }) {
  const { grants } = useMe();
  const titulo = useId();
  const atribuicoes = useAssignments(member.membershipId);
  const remover = useRemoveAssignment(member.membershipId);
  const unidades = useAllLabUnits(can(grants, 'lab_unit.manage', {}));
  const clinicas = useAllClinics(can(grants, 'clinic.manage', {}));
  const [removendo, setRemovendo] = useState<string | null>(null);

  const rotulo = (a: MembershipProfileView) => {
    const alvo =
      a.scopeType === 'LAB_UNIT'
        ? unidades.items.find((u) => u.id === a.labUnitId)?.name
        : a.scopeType === 'CLINIC'
          ? clinicas.items.find((c) => c.id === a.clinicId)?.tradeName
          : undefined;
    const escopo = alvo === undefined ? m.scopes[a.scopeType] : `${m.scopes[a.scopeType]} ${alvo}`;
    return `${a.profileName} — ${escopo}`;
  };

  return (
    <section aria-labelledby={titulo} className="flex flex-col gap-3 rounded-md border p-4">
      <h2 id={titulo} className="text-lg font-medium">
        {m.profilesOf(member.name)}
      </h2>
      <FormError message={atribuicoes.error?.message ?? remover.error?.message ?? null} />
      {atribuicoes.isSuccess && atribuicoes.data.length === 0 && (
        <p className="text-sm text-muted-foreground">{m.noProfiles}</p>
      )}
      <ul className="flex flex-col gap-1">
        {atribuicoes.data?.map((a) => (
          <li key={a.id} className="flex items-center gap-2 text-sm">
            <span>{rotulo(a)}</span>
            {removendo === a.id ? (
              <>
                <Button
                  size="sm"
                  variant="default"
                  disabled={remover.isPending}
                  onClick={() => {
                    remover.mutate(a.id, {
                      onSuccess: () => {
                        setRemovendo(null);
                      },
                    });
                  }}
                >
                  {m.confirmRemove}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRemovendo(null);
                  }}
                >
                  {m.back}
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                aria-label={m.remove(rotulo(a))}
                onClick={() => {
                  setRemovendo(a.id);
                }}
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <AssignForm
        member={member}
        unidades={unidades.items.map((u) => ({ value: u.id, label: u.name }))}
        clinicas={clinicas.items.map((c) => ({ value: c.id, label: c.tradeName }))}
      />
    </section>
  );
}

interface Opcao {
  readonly value: string;
  readonly label: string;
}

function AssignForm({
  member,
  unidades,
  clinicas,
}: {
  readonly member: MemberView;
  readonly unidades: readonly Opcao[];
  readonly clinicas: readonly Opcao[];
}) {
  const { grants } = useMe();
  const vePerfis = can(grants, 'profile.manage', {});
  const perfis = useAllProfiles(vePerfis);
  const atribuir = useAssignProfile(member.membershipId);
  const escopos = SCOPE_TYPES.filter((s) => {
    const permissao = PERMISSAO_DO_ALVO[s];
    return (
      scopeAllowedForAudience(member.memberType, s) &&
      (permissao === null || can(grants, permissao, {}))
    );
  });
  const { register, handleSubmit, formState, control, reset } = useForm<
    AssignmentFormValues,
    unknown,
    AssignProfileRequest
  >({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: {
      profileId: '',
      scopeType: escopos[0] ?? 'TENANT',
      labUnitId: '',
      clinicId: '',
      clinicBranchId: '',
    },
  });
  const [escopo, clinicaEscolhida] = useWatch({ control, name: ['scopeType', 'clinicId'] });
  const filiais = useAllBranches(escopo === 'CLINIC_BRANCH' ? clinicaEscolhida : '');
  const erros = formState.errors;

  if (!vePerfis) return <p className="text-sm text-destructive">{m.profilesForbidden}</p>;

  const enviar = async (body: AssignProfileRequest) => {
    await atribuir.mutateAsync(body);
    reset();
  };

  return (
    <form
      noValidate
      aria-label={m.assign}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <div className="w-full">
        <FormError message={atribuir.error?.message ?? perfis.error?.message ?? null} />
      </div>
      <SelectField
        label={m.profile}
        placeholder={m.choose}
        options={perfis.items
          .filter((p) => p.isActive && p.audience === member.memberType)
          .map((p) => ({ value: p.id, label: p.name }))}
        error={erros.profileId?.message}
        {...register('profileId')}
      />
      <SelectField
        label={m.scope}
        options={escopos.map((s) => ({ value: s, label: m.scopes[s] }))}
        {...register('scopeType')}
      />
      {escopo === 'LAB_UNIT' && (
        <SelectField
          label={m.labUnit}
          placeholder={m.choose}
          options={unidades}
          error={erros.labUnitId?.message}
          {...register('labUnitId')}
        />
      )}
      {(escopo === 'CLINIC' || escopo === 'CLINIC_BRANCH') && (
        <SelectField
          label={m.clinic}
          placeholder={m.choose}
          options={clinicas}
          error={erros.clinicId?.message}
          {...register('clinicId')}
        />
      )}
      {escopo === 'CLINIC_BRANCH' && (
        <SelectField
          label={m.branch}
          placeholder={m.choose}
          options={filiais.items.map((f) => ({ value: f.id, label: f.name }))}
          error={erros.clinicBranchId?.message}
          {...register('clinicBranchId')}
        />
      )}
      <Button type="submit" disabled={formState.isSubmitting}>
        {m.assign}
      </Button>
    </form>
  );
}
