import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './app';

describe('App', () => {
  it('exibe o título da aplicação como cabeçalho acessível', () => {
    render(<App />);

    expect(screen.getByRole('heading', { level: 1, name: 'Taxon' })).toBeInTheDocument();
  });
});
