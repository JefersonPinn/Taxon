import { describe, expect, it } from 'vitest';
import {
  formatSampleCode,
  receiveSamplesRequestSchema,
  rejectSampleRequestSchema,
  transferSampleRequestSchema,
} from './sample.js';

const id = (n: number) => `0193b6a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const TUBO = {
  sampleTypeId: id(1),
  orderItemIds: [id(2), id(3)],
  collectedAt: '2026-12-17T08:30:00-03:00',
};

describe('[RN-SMP-01] código da amostra', () => {
  it.each<[string, string, number, string]>([
    ['CEN', '261217', 1, 'CEN-261217-0001'],
    ['U2', '260101', 42, 'U2-260101-0042'],
    ['CEN', '261217', 12345, 'CEN-261217-12345'],
  ])('%s, %s e sequência %i dão %s', (unidade, dia, seq, esperado) => {
    expect(formatSampleCode(unidade, dia, seq)).toBe(esperado);
  });
});

describe('receiveSamplesRequestSchema', () => {
  it('aceita tubos com tipo, exames atendidos e coleta declarada', () => {
    expect(receiveSamplesRequestSchema.parse({ labUnitId: id(9), samples: [TUBO] })).toEqual({
      labUnitId: id(9),
      samples: [TUBO],
    });
  });

  it('[RN-SMP-07] o recebimento recusa horário enviado pelo cliente', () => {
    expect(
      receiveSamplesRequestSchema.safeParse({
        labUnitId: id(9),
        samples: [{ ...TUBO, receivedAt: '2026-12-17T09:00:00Z' }],
      }).success,
    ).toBe(false);
  });

  it('recusa exame repetido no mesmo tubo apontando o campo', () => {
    const r = receiveSamplesRequestSchema.safeParse({
      labUnitId: id(9),
      samples: [{ ...TUBO, orderItemIds: [id(2), id(2)] }],
    });

    expect(r.error?.issues).toMatchObject([
      {
        path: ['samples', 0, 'orderItemIds'],
        message: 'O mesmo exame aparece mais de uma vez no tubo.',
      },
    ]);
  });

  it.each([
    ['sem tubos', { samples: [] }],
    ['tubo sem exames', { samples: [{ ...TUBO, orderItemIds: [] }] }],
    ['coleta sem fuso', { samples: [{ ...TUBO, collectedAt: '2026-12-17T08:30:00' }] }],
    ['coleta malformada', { samples: [{ ...TUBO, collectedAt: 'ontem' }] }],
    ['unidade malformada', { labUnitId: 'x' }],
  ])('recusa %s', (_caso, extra) => {
    expect(
      receiveSamplesRequestSchema.safeParse({ labUnitId: id(9), samples: [TUBO], ...extra })
        .success,
    ).toBe(false);
  });
});

describe('transferSampleRequestSchema', () => {
  it('exige a unidade de destino; observação é opcional e aparada', () => {
    expect(transferSampleRequestSchema.parse({ toLabUnitId: id(4), notes: ' Caixa 3 ' })).toEqual({
      toLabUnitId: id(4),
      notes: 'Caixa 3',
    });
    expect(transferSampleRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('[RN-SMP-05] rejeição com motivo padronizado', () => {
  it('aceita o código do motivo, com observação opcional', () => {
    expect(rejectSampleRequestSchema.parse({ reasonCode: 'HEMOLISE' })).toEqual({
      reasonCode: 'HEMOLISE',
    });
  });

  it('motivo OUTRO exige a observação', () => {
    const r = rejectSampleRequestSchema.safeParse({ reasonCode: 'OUTRO' });

    expect(r.error?.issues).toMatchObject([
      { path: ['notes'], message: 'Descreva o motivo da rejeição.' },
    ]);
    expect(
      rejectSampleRequestSchema.safeParse({ reasonCode: 'OUTRO', notes: 'Tubo quebrado' }).success,
    ).toBe(true);
  });

  it.each([{}, { reasonCode: 'SUJA' }, { reasonCode: 'LIPEMIA', notes: 'a'.repeat(501) }])(
    'recusa %j',
    (corpo) => {
      expect(rejectSampleRequestSchema.safeParse(corpo).success).toBe(false);
    },
  );
});
