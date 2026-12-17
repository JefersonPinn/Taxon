import { BILLING_MODES, HEADER_MODES } from '@taxon/shared';
import { clinicsMessages as m } from './messages';

export const faturamentoOpcoes = BILLING_MODES.map((v) => ({ value: v, label: m.billingModes[v] }));

export const cabecalhoOpcoes = HEADER_MODES.map((v) => ({ value: v, label: m.headerModes[v] }));
