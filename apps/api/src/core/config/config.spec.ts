import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const ENV_VALIDO = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://taxon:senha@localhost:5432/taxon',
};

describe('loadConfig', () => {
  it('carrega a configuração tipada a partir de um env válido, aplicando padrões', () => {
    const config = loadConfig(ENV_VALIDO);

    expect(config).toEqual({
      nodeEnv: 'development',
      port: 3000,
      databaseUrl: 'postgres://taxon:senha@localhost:5432/taxon',
    });
  });

  it('converte PORT para número', () => {
    expect(loadConfig({ ...ENV_VALIDO, PORT: '8080' }).port).toBe(8080);
  });

  it('recusa iniciar sem DATABASE_URL, informando a variável ausente', () => {
    expect(() => loadConfig({ NODE_ENV: 'development' })).toThrow(/DATABASE_URL/);
  });

  it('recusa DATABASE_URL que não seja postgres', () => {
    expect(() => loadConfig({ ...ENV_VALIDO, DATABASE_URL: 'mysql://x@y/z' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('recusa NODE_ENV desconhecido', () => {
    expect(() => loadConfig({ ...ENV_VALIDO, NODE_ENV: 'qa' })).toThrow(/NODE_ENV/);
  });

  it('não expõe o valor de DATABASE_URL na mensagem de erro', () => {
    let mensagem = '';
    try {
      loadConfig({ ...ENV_VALIDO, DATABASE_URL: 'mysql://usuario:segredo@y/z' });
    } catch (erro) {
      mensagem = erro instanceof Error ? erro.message : String(erro);
    }

    expect(mensagem).toMatch(/DATABASE_URL/);
    expect(mensagem).not.toContain('segredo');
  });
});
