import type { z } from 'zod';

/**
 * Mensagens de validação em pt-BR para os formulários (o locale `pt` do Zod é de
 * Portugal). Configurado uma vez na inicialização com `z.config({ customError })`.
 */
export function mensagemPtBr(issue: z.core.$ZodRawIssue): string {
  switch (issue.code) {
    case 'too_small':
      if (issue.origin === 'string') {
        return Number(issue.minimum) <= 1
          ? 'Campo obrigatório.'
          : `Use pelo menos ${String(issue.minimum)} caracteres.`;
      }
      return `Informe um valor a partir de ${String(issue.minimum)}.`;
    case 'too_big':
      return issue.origin === 'string'
        ? `Use no máximo ${String(issue.maximum)} caracteres.`
        : `Informe um valor até ${String(issue.maximum)}.`;
    case 'invalid_type':
      return issue.input === undefined ? 'Campo obrigatório.' : 'Valor inválido.';
    case 'invalid_format':
      return issue.format === 'email' ? 'E-mail inválido.' : 'Formato inválido.';
    case 'invalid_value':
      return 'Escolha uma opção válida.';
    case 'custom':
    case 'invalid_element':
    case 'invalid_key':
    case 'invalid_union':
    case 'not_multiple_of':
    case 'unrecognized_keys':
      return 'Valor inválido.';
  }
}
