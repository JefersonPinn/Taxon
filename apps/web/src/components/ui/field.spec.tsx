import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CheckboxField, SelectField } from './field';

describe('SelectField', () => {
  it('liga label, opções e erro ao select', async () => {
    const user = userEvent.setup();
    render(
      <SelectField
        label="Sexo"
        error="Escolha uma opção válida."
        options={[
          { value: 'MACHO', label: 'Macho' },
          { value: 'FEMEA', label: 'Fêmea' },
        ]}
        placeholder="Selecione"
      />,
    );

    const select = screen.getByLabelText('Sexo');
    await user.selectOptions(select, 'Fêmea');

    expect(select).toHaveValue('FEMEA');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Escolha uma opção válida.');
    expect(screen.getByRole('option', { name: 'Selecione' })).toHaveValue('');
  });

  it('sem erro e sem placeholder, não marca inválido nem cria opção vazia', () => {
    render(<SelectField label="Sexo" options={[{ value: 'MACHO', label: 'Macho' }]} />);

    expect(screen.getByLabelText('Sexo')).not.toHaveAttribute('aria-invalid');
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });
});

describe('CheckboxField', () => {
  it('a caixa é marcável pelo próprio label', async () => {
    const user = userEvent.setup();
    render(<CheckboxField label="Castrado" />);

    await user.click(screen.getByLabelText('Castrado'));

    expect(screen.getByRole('checkbox', { name: 'Castrado' })).toBeChecked();
  });
});
