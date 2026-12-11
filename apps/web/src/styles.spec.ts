import { describe, expect, it } from 'vitest';
import css from './styles.css?raw';

describe('[RN-UI-01] estilos globais', () => {
  it('define a utilidade `num` com algarismos tabulares para valores numéricos', () => {
    expect(css).toMatch(/@utility\s+num\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  });
});
