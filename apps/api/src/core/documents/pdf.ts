import PDFDocument from 'pdfkit';

/** Monta um PDF com pdfkit e devolve o arquivo inteiro em memória. */
export async function renderPdf(
  options: PDFKit.PDFDocumentOptions,
  draw: (doc: PDFKit.PDFDocument) => void,
): Promise<Buffer> {
  const doc = new PDFDocument(options);
  const partes: Buffer[] = [];
  doc.on('data', (parte: Buffer) => partes.push(parte));
  const fim = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => {
      resolve(Buffer.concat(partes));
    });
    doc.on('error', reject);
  });
  draw(doc);
  doc.end();
  return await fim;
}
