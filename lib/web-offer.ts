/** Хелперы оффера /web: CTA кейсов и ссылка WhatsApp. */

export function webHeroSecondaryCta(count: number): { href: string; label: string } {
  if (count > 0) return { href: '#cases', label: 'Смотреть кейсы' };
  return { href: '/design', label: 'Смотреть работы' };
}

export function whatsappUrl(base: string, text?: string): string {
  if (!text) return base;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}text=${encodeURIComponent(text)}`;
}

