import { zodResolver } from '@hookform/resolvers/zod';
import {
  loginRequestSchema,
  mfaVerifyRequestSchema,
  type AuthResponse,
  type LoginRequest,
  type TenantOption,
} from '@taxon/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FormError } from '@/components/ui/field';
import { ApiError } from '@/lib/api/client';
import { authMessages as m } from './messages';
import { useSession } from './session';

type Etapa =
  | { readonly step: 'PASSWORD' }
  | { readonly step: 'MFA'; readonly token: string }
  | {
      readonly step: 'SELECT_TENANT';
      readonly token: string;
      readonly tenants: readonly TenantOption[];
    };

const mfaFormSchema = mfaVerifyRequestSchema.pick({ code: true });

const mensagemDe = (erro: unknown): string =>
  erro instanceof ApiError ? erro.message : 'Algo deu errado. Tente de novo.';

/** Login em etapas (PLANEJAMENTO §5.2): senha → código TOTP, se exigido → laboratório. */
export function LoginPage() {
  const { anonymousApi, start } = useSession();
  const [etapa, setEtapa] = useState<Etapa>({ step: 'PASSWORD' });
  const [erro, setErro] = useState<string | null>(null);

  async function avancar(chamada: Promise<AuthResponse>) {
    setErro(null);
    try {
      const r = await chamada;
      if (r.step === 'DONE') {
        await start(r);
      } else {
        setEtapa(r);
      }
    } catch (e) {
      setErro(mensagemDe(e));
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">{m.title}</h1>
      <FormError message={erro} />
      {etapa.step === 'PASSWORD' && (
        <PasswordForm
          onSubmit={(body) =>
            avancar(anonymousApi.request<AuthResponse>('POST', '/auth/login', body))
          }
        />
      )}
      {etapa.step === 'MFA' && (
        <MfaForm
          onSubmit={(code) =>
            avancar(
              anonymousApi.request<AuthResponse>('POST', '/auth/mfa/verify', {
                token: etapa.token,
                code,
              }),
            )
          }
        />
      )}
      {etapa.step === 'SELECT_TENANT' && (
        <section aria-labelledby="escolha-lab" className="flex flex-col gap-2">
          <h2 id="escolha-lab" className="text-lg font-medium">
            {m.tenantTitle}
          </h2>
          {etapa.tenants.map((t) => (
            <Button
              key={t.tenantId}
              variant="outline"
              onClick={() =>
                void avancar(
                  anonymousApi.request<AuthResponse>('POST', '/auth/switch-tenant', {
                    tenantId: t.tenantId,
                    selectionToken: etapa.token,
                  }),
                )
              }
            >
              {t.name}
            </Button>
          ))}
        </section>
      )}
    </main>
  );
}

function PasswordForm({ onSubmit }: { readonly onSubmit: (body: LoginRequest) => Promise<void> }) {
  const { register, handleSubmit, formState } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => void handleSubmit(onSubmit)(e)}
    >
      <Field
        label={m.email}
        type="email"
        autoComplete="username"
        error={formState.errors.email?.message}
        {...register('email')}
      />
      <Field
        label={m.password}
        type="password"
        autoComplete="current-password"
        error={formState.errors.password?.message}
        {...register('password')}
      />
      <Button type="submit" disabled={formState.isSubmitting}>
        {m.submit}
      </Button>
    </form>
  );
}

function MfaForm({ onSubmit }: { readonly onSubmit: (code: string) => Promise<void> }) {
  const { register, handleSubmit, formState } = useForm<{ code: string }>({
    resolver: zodResolver(mfaFormSchema),
    defaultValues: { code: '' },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => void handleSubmit(({ code }) => onSubmit(code))(e)}
    >
      <h2 className="text-lg font-medium">{m.mfaTitle}</h2>
      $1
      <Field
        label={m.mfaCode}
        inputMode="numeric"
        autoComplete="one-time-code"
        className="num"
        error={formState.errors.code?.message}
        {...register('code')}
      />
      <Button type="submit" disabled={formState.isSubmitting}>
        {m.mfaSubmit}
      </Button>
    </form>
  );
}
