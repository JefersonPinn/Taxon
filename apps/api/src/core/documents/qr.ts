import QRCode, { type QRCodeToBufferOptions } from 'qrcode';

/** QR de guia e etiqueta: correção de erro Q, que tolera etiqueta amassada ou molhada (§8.3). */
export const QR_OPTIONS = {
  errorCorrectionLevel: 'Q',
  type: 'png',
  margin: 1,
  width: 240,
} as const satisfies QRCodeToBufferOptions;

export async function qrPng(payload: string): Promise<Buffer> {
  return await QRCode.toBuffer(payload, QR_OPTIONS);
}
