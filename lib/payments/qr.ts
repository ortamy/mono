import QRCode from 'qrcode';

/**
 * QR-код адреса оплаты в виде data-URI.
 *
 * Генерируется на сервере, а не в браузере: клиенту не нужен лишний бандл
 * (`qrcode` тянет ~50 КБ), а CSP сайта разрешает `data:` в `img-src`, поэтому
 * <img src={dataUri}> работает без ослабления политики.
 *
 * Кодируем только адрес, без схемы `tron:`: кошельки и биржи одинаково хорошо
 * понимают и то, и другое, а лишний префикс ломает распознавание в части
 * приложений.
 *
 * Ошибка генерации не роняет счёт: без QR адрес всё равно копируется вручную,
 * поэтому возвращаем пустую строку, а не 500.
 */
export async function paymentQrDataUri(address: string, size = 240): Promise<string> {
  if (!address) return '';

  try {
    const svg = await QRCode.toString(address, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      width: size,
      color: { dark: '#111111', light: '#ffffff' },
    });
    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
  } catch (error) {
    console.warn('[payments/qr] generation failed:', error instanceof Error ? error.message : error);
    return '';
  }
}
