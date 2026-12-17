import { useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type FieldProps = ComponentProps<'input'> & {
  readonly label: string;
  readonly error?: string | undefined;
};

/** Campo com label e erro ligados ao input (acessível por leitor de tela e teclado). */
export function Field({ label, error, className, ...props }: FieldProps) {
  const id = useId();
  const erroId = `${id}-erro`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : erroId}
        className={cn(
          'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive',
          className,
        )}
        {...props}
      />
      {error === undefined ? null : (
        <p id={erroId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Erro que não é de um campo (resposta da API). */
export function FormError({ message }: { readonly message: string | null }) {
  return message === null ? null : (
    <p
      role="alert"
      className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive"
    >
      {message}
    </p>
  );
}
