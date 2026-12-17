import { Injectable } from '@nestjs/common';
import { renderPdf } from '../../../core/documents/pdf.js';
import { qrPng } from '../../../core/documents/qr.js';
import type { LabelData, LabelRenderer } from '../domain/sample-ports.js';

/** 1 mm em pontos de PDF. */
const MM = 72 / 25.4;

const dataDoRecebimento = (d: LabelData): string =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: d.timezone, dateStyle: 'short' }).format(
    d.receivedAt,
  );

/** No ZPL `^` e `~` são comandos: saem do texto, que também é cortado para caber na linha. */
const campo = (texto: string, max = 24): string => texto.replace(/[\^~]/g, ' ').slice(0, max);

/** Etiqueta térmica 50×25 mm (§8.3): QR (ECC Q) com o token, código, paciente, espécie, tipo e data. */
@Injectable()
export class ThermalLabelRenderer implements LabelRenderer {
  async pdf(data: LabelData): Promise<Buffer> {
    const qr = await qrPng(data.qrPayload);
    return await renderPdf(
      { size: [50 * MM, 25 * MM], margin: 0, info: { Title: data.sampleCode } },
      (doc) => {
        doc.image(qr, 1.5 * MM, 1.5 * MM, { width: 22 * MM });
        const x = 25 * MM;
        const largura = 24 * MM;
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(data.sampleCode, x, 2 * MM, { width: largura });
        doc.font('Helvetica').fontSize(6.5);
        for (const linha of [
          data.patientName,
          data.speciesName,
          data.sampleTypeName,
          dataDoRecebimento(data),
        ]) {
          doc.text(linha, { width: largura, lineBreak: false, ellipsis: true });
        }
      },
    );
  }

  /** ZPL para 203 dpi (400×200 pontos), UTF-8. */
  zpl(data: LabelData): string {
    const linhas = [
      data.patientName,
      data.speciesName,
      data.sampleTypeName,
      dataDoRecebimento(data),
    ];
    return [
      '^XA',
      '^CI28',
      '^PW400',
      '^LL200',
      `^FO10,10^BQN,2,4^FDQA,${data.qrPayload}^FS`,
      `^FO190,15^A0N,26,26^FD${campo(data.sampleCode, 20)}^FS`,
      ...linhas.map((texto, i) => `^FO190,${String(55 + i * 32)}^A0N,22,22^FD${campo(texto)}^FS`),
      '^XZ',
      '',
    ].join('\n');
  }
}
