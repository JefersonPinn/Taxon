import { PROFILE_TEMPLATES } from '@taxon/shared';
import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';

/**
 * Tenant de demonstração para desenvolvimento local (PLANEJAMENTO §5.3 e §16, Fase 1).
 * Roda numa transação única e não faz nada se o tenant demo já existir.
 * Exige o catálogo de permissões já sincronizado (`syncPermissions`).
 *
 * As faixas do hemograma são intervalos de adultos citados na literatura veterinária,
 * apenas para demonstração — não substituem as faixas validadas de um laboratório.
 */

export const DEMO_TENANT_CNPJ = '00000000000000';
const DEMO_OWNER_EMAIL = 'dono@demo.taxon.local';
const IDADE_ADULTA_MESES = 12;

const ESPECIES = [
  ['Cão', 'Canis lupus familiaris'],
  ['Gato', 'Felis catus'],
  ['Equino', 'Equus caballus'],
  ['Bovino', 'Bos taurus'],
  ['Ovino', 'Ovis aries'],
  ['Caprino', 'Capra hircus'],
  ['Suíno', 'Sus scrofa domesticus'],
  ['Coelho', 'Oryctolagus cuniculus'],
] as const;

type Faixa = readonly [min: string, max: string];

interface AnalitoHemograma {
  readonly code: string;
  readonly name: string;
  readonly unit: string;
  readonly decimals: number;
  readonly section: string;
  readonly cao: Faixa;
  readonly gato: Faixa;
}

const HEMOGRAMA: readonly AnalitoHemograma[] = [
  {
    code: 'HEM',
    name: 'Hemácias',
    unit: '×10⁶/µL',
    decimals: 2,
    section: 'Eritrograma',
    cao: ['5.5', '8.5'],
    gato: ['5.0', '10.0'],
  },
  {
    code: 'HGB',
    name: 'Hemoglobina',
    unit: 'g/dL',
    decimals: 1,
    section: 'Eritrograma',
    cao: ['12.0', '18.0'],
    gato: ['8.0', '15.0'],
  },
  {
    code: 'HCT',
    name: 'Hematócrito',
    unit: '%',
    decimals: 1,
    section: 'Eritrograma',
    cao: ['37.0', '55.0'],
    gato: ['24.0', '45.0'],
  },
  {
    code: 'VCM',
    name: 'VCM',
    unit: 'fL',
    decimals: 1,
    section: 'Eritrograma',
    cao: ['60.0', '77.0'],
    gato: ['39.0', '55.0'],
  },
  {
    code: 'CHCM',
    name: 'CHCM',
    unit: 'g/dL',
    decimals: 1,
    section: 'Eritrograma',
    cao: ['32.0', '36.0'],
    gato: ['30.0', '36.0'],
  },
  {
    code: 'LEUC',
    name: 'Leucócitos',
    unit: '×10³/µL',
    decimals: 2,
    section: 'Leucograma',
    cao: ['6.0', '17.0'],
    gato: ['5.5', '19.5'],
  },
  {
    code: 'PLT',
    name: 'Plaquetas',
    unit: '×10³/µL',
    decimals: 0,
    section: 'Plaquetograma',
    cao: ['200', '500'],
    gato: ['300', '800'],
  },
];

export async function seedDemo(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tenantId = uuidv7();
    const { rowCount } = await client.query(
      `INSERT INTO tenants (id, legal_name, trade_name, cnpj)
       VALUES ($1, 'Laboratório Demo LTDA', 'Lab Demo', $2)
       ON CONFLICT (cnpj) DO NOTHING`,
      [tenantId, DEMO_TENANT_CNPJ],
    );
    if (rowCount === 0) {
      await client.query('ROLLBACK');
      return;
    }
    await popular(client, tenantId);
    await client.query('COMMIT');
  } catch (erro) {
    await client.query('ROLLBACK');
    throw erro;
  } finally {
    client.release();
  }
}

async function popular(client: pg.PoolClient, tenantId: string): Promise<void> {
  const insert = async (table: string, values: Record<string, unknown>): Promise<string> => {
    const id = uuidv7();
    const row = { tenant_id: tenantId, id, ...values };
    const cols = Object.keys(row);
    await client.query(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(row),
    );
    return id;
  };

  await client.query(
    `INSERT INTO users (id, email, name) VALUES ($1, $2, 'Dono do Laboratório Demo')
     ON CONFLICT (email) DO NOTHING`,
    [uuidv7(), DEMO_OWNER_EMAIL],
  );
  const { rows: usuarios } = await client.query<{ id: string }>(
    'SELECT id FROM users WHERE email = $1',
    [DEMO_OWNER_EMAIL],
  );
  const ownerId = usuarios[0]?.id;
  if (ownerId === undefined) {
    throw new Error('Usuário dono do tenant demo não encontrado');
  }

  await insert('lab_units', { code: 'CENTRAL', name: 'Unidade Central' });
  const membershipId = await insert('memberships', { user_id: ownerId, member_type: 'LAB' });

  for (const template of PROFILE_TEMPLATES) {
    const profileId = await insert('access_profiles', {
      name: template.name,
      audience: template.audience,
      template_key: template.key,
    });
    await client.query(
      `INSERT INTO access_profile_permissions (tenant_id, profile_id, permission_code)
       SELECT $1, $2, unnest($3::text[])`,
      [tenantId, profileId, template.permissions],
    );
    if (template.audience === 'LAB') {
      await insert('membership_profiles', {
        membership_id: membershipId,
        profile_id: profileId,
        scope_type: 'TENANT',
      });
    }
  }

  const especies = new Map<string, string>();
  for (const [commonName, scientificName] of ESPECIES) {
    especies.set(
      commonName,
      await insert('species', { common_name: commonName, scientific_name: scientificName }),
    );
  }

  const sangueEdta = await insert('sample_types', {
    name: 'Sangue total (EDTA)',
    container: 'Tubo de tampa roxa',
  });
  const hemogramaId = await insert('exams', {
    code: 'HEMOGRAMA',
    name: 'Hemograma completo',
    sample_type_id: sangueEdta,
    turnaround_hours: 24,
  });

  for (const [ordem, analito] of HEMOGRAMA.entries()) {
    const analyteId = await insert('analytes', {
      code: analito.code,
      name: analito.name,
      unit: analito.unit,
      result_type: 'NUMERIC',
      decimals: analito.decimals,
    });
    await client.query(
      `INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order, section)
       VALUES ($1, $2, $3, $4, $5)`,
      [tenantId, hemogramaId, analyteId, ordem + 1, analito.section],
    );
    for (const [especie, [min, max]] of [
      ['Cão', analito.cao],
      ['Gato', analito.gato],
    ] as const) {
      await insert('reference_ranges', {
        analyte_id: analyteId,
        species_id: especies.get(especie),
        sex: 'ANY',
        min_age_months: IDADE_ADULTA_MESES,
        optimal_min: min,
        optimal_max: max,
        created_by: ownerId,
      });
    }
  }
}
