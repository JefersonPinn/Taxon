import jsqr from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import { QR_OPTIONS, qrPng } from './qr.js';

describe('[RN-SMP-02] QR das etiquetas e guias', () => {
  it('decodificar a imagem devolve exatamente o conteúdo', async () => {
    const payload = 'TX1.ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    const png = PNG.sync.read(await qrPng(payload));
    const lido = jsqr.default(new Uint8ClampedArray(png.data), png.width, png.height);

    expect(lido?.data).toBe(payload);
  });

  it('usa correção de erro Q', () => {
    expect(QR_OPTIONS.errorCorrectionLevel).toBe('Q');
    expect(QRCode.create('TX1.A', QR_OPTIONS).errorCorrectionLevel.bit).toBe(
      QRCode.create('TX1.A', { errorCorrectionLevel: 'Q' }).errorCorrectionLevel.bit,
    );
  });
});
