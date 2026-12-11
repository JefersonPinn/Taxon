export function testServerUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL não definida. Veja .env.example.');
  }
  return url;
}

export function urlForDatabase(baseUrl: string, database: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

export const TEMPLATE_DATABASE = 'taxon_template';
export const TEST_DATABASE_PREFIX = 'taxon_t_';
