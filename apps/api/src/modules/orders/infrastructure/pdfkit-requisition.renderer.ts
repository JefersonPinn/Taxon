import { Injectable } from '@nestjs/common';
import { renderPdf } from '../../../core/documents/pdf.js';
import { qrPng } from '../../../core/documents/qr.js';
import type { RequisitionData, RequisitionRenderer } from '../domain/ports.js';

const PRIORIDADE = { ROTINA: 'Rotina', URGENTE: 'Urgente' } as const;

/**
 * Guia de requisição em A5 (D5): QR do pedido (só o token opaco, ECC Q), exames com tipo de
 * amostra e tubo, e instruções de coleta. Gerada na hora a partir do pedido; não é documento
 * arquivado como o laudo.
 */
@Injectable()
export class PdfkitRequisitionRenderer implements RequisitionRenderer {
  async render(data: RequisitionData): Promise<Buffer> {
    const qr = await qrPng(data.requisitionToken);
    return await renderPdf(
      { size: 'A5', margin: 36, info: { Title: 'Guia de requisição' } },
      (doc) => {
        doc.fontSize(14).text(data.labName);
        doc.fontSize(11).text(`Guia de requisição — Pedido nº ${String(data.orderNumber)}`);
        doc.image(qr, doc.page.width - 36 - 110, 36, { width: 110 });
        doc.moveDown();
        doc.fontSize(10);
        doc.text(`Clínica: ${data.clinicName} — ${data.branchName}`);
        doc.text(`Paciente: ${data.patientName} (${data.speciesName})`);
        doc.text(`Veterinário solicitante: ${data.vetName}`);
        doc.text(`Prioridade: ${PRIORIDADE[data.priority]}`);
        if (data.clinicalHistory !== null) {
          doc.text(`Histórico clínico: ${data.clinicalHistory}`);
        }
        doc.moveDown();
        doc.fontSize(11).text('Exames e amostras');
        doc.fontSize(10);
        for (const exame of data.exams) {
          const tubo = exame.container === null ? '' : ` — ${exame.container}`;
          doc.text(`• ${exame.name}: ${exame.sampleType}${tubo}`);
          if (exame.instructions !== null) {
            doc.fontSize(9).text(`  ${exame.instructions}`).fontSize(10);
          }
        }
        doc.moveDown();
        doc
          .fontSize(8)
          .text(
            'Identifique cada tubo com o nome do paciente e o número do pedido. A etiqueta é impressa no laboratório.',
          );
      },
    );
  }
}
