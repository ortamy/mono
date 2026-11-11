import { accountById } from '@/lib/accounts/server';
import { profileForProductSlug } from '@/lib/admin/aeo/profiles';
import { escapeHtml } from '@/lib/escape';
import { sendTelegram } from '@/lib/telegram';

import { isOneTimeProduct } from './purchase-mode';
import type { MarketplaceOrder } from './types';

/**
 * Уведомление студии об оплате разового отчёта.
 *
 * Почему отдельный модуль: `activate.ts` — денежная выдача, и Telegram в нём
 * был бы ещё одной побочной связью. Здесь ровно один сценарий: оплаченный
 * разовый товар (AEO-аудитор или Web3 Trust Audit) и `recordPayment: true`
 * (крипта или банк, за который админ нажал «оплачено»; комп-доступ не должен
 * выглядеть оплатой).
 *
 * Best-effort: недоступность Telegram не отменяет выдачу доступа. Заказ и
 * `entitlements` уже записаны — это durable-факт, сообщение лишь ускоряет
 * реакцию студии.
 */
export async function notifyAeoPaidOrder(order: MarketplaceOrder): Promise<void> {
  if (!isOneTimeProduct(order.skuId)) return;

  const profile = profileForProductSlug(order.skuId);

  const account = await accountById(order.accountId).catch((error: unknown) => {
    console.warn(
      '[marketplace/aeo-notify] account read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  });

  const email = account?.email?.trim() || 'не указан';
  const site = order.siteUrl?.trim() || 'не указан';

  const text = [
    `🧭 <b>Новая оплата: ${escapeHtml(profile.name.ru)}</b>`,
    `Сайт: ${escapeHtml(site)}`,
    `Email: ${escapeHtml(email)}`,
    `ID заказа: <code>${escapeHtml(order.id)}</code>`,
  ].join('\n');

  const result = await sendTelegram(text);
  if (!result.ok) {
    console.warn('[marketplace/aeo-notify] telegram failed:', result.error);
  }
}
