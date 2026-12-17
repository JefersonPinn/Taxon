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

type SelectFieldProps = ComponentProps<'select'> & {
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  /** Opção vazia inicial (valor `''`), para "nenhum" ou "selecione". */
  readonly placeholder?: string;
  readonly error?: string | undefined;
};

/** Select com label e erro ligados, como o `Field`. */
export function SelectField({
  label,
  options,
  placeholder,
  error,
  className,
  ...props
}: SelectFieldProps) {
  const id = useId();
  const erroId = `${id}-erro`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : erroId}
        className={cn(
          'h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive',
          className,
        )}
        {...props}
      >
        {placeholder === undefined ? null : <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error === undefined ? null : (
        <p id={erroId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Caixa de marcação com o texto como label clicável. */
export function CheckboxField({
  label,
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { readonly label: string }) {
  return (
    <label className={cn('flex items-center gap-2 text-sm', className)}>
      <input type="checkbox" className="size-4" {...props} />
      {label}
    </label>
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
