'use client';

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowUpRight,
  Boxes,
  CalendarClock,
  Database,
  MessageCircle,
  Send,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';
import { saveAccount, sessionMode, sessionToken } from '@/lib/accounts/browser';
import type { Account } from '@/lib/accounts/types';

/**
 * Интеграции кабинета: две реальные (вебхук и ICS-календарь) и четыре
 * «по запросу». Всё, что обещано зелёной точкой, действительно работает без
 * менеджера: URL сохраняется в аккаунт, сервер по нему ходит, а кнопки
 * проверки показывают результат, а не «наверное, работает».
 *
 * Тестовые запросы идут через /api/account/integrations: URL берётся из
 * аккаунта на сервере, поэтому клиент не может подсунуть роуту произвольный
 * адрес и превратить его в SSRF-прокси.
 */

const SUPPORT_URL = 'https://t.me/mono_supporty';

type StubProduct = {
  id: string;
  name: string;
  icon: typeof Boxes;
};

const STUB_PRODUCTS: StubProduct[] = [
  { id: 'bitrix24', name: 'Bitrix24', icon: Boxes },
  { id: 'amocrm', name: 'amoCRM', icon: Users },
  { id: 'whatsapp', name: 'WhatsApp Business', icon: MessageCircle },
  { id: '1c', name: '1С', icon: Database },
];

type Notice = { tone: 'ok' | 'error'; text: string } | null;

interface IntegrationsPanelProps {
  account: Account | null;
  onSaved: () => void | Promise<unknown>;
}

function StatusLabel({ label, tone }: { label: string; tone: 'up' | 'idle' }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] font-medium text-agentos-graphite">
      <span
        className={`h-1.5 w-1.5 rounded-full ${tone === 'up' ? 'bg-agentos-up' : 'bg-agentos-faint'}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

export function IntegrationsPanel({ account, onSaved }: IntegrationsPanelProps) {
  const { t } = useDashboardI18n();
  const copy = t.integrations;

  const [webhookUrl, setWebhookUrl] = useState(account?.webhookUrl ?? '');
  const [icsUrl, setIcsUrl] = useState(account?.icsUrl ?? '');
  const [telegramChatId, setTelegramChatId] = useState(account?.telegramChatId ?? '');
  const [savingField, setSavingField] = useState<'webhook' | 'ics' | 'telegram' | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [testing, setTesting] = useState<'webhook' | 'ics' | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<StubProduct | null>(null);

  // В статической витрине серверных роутов нет: сохранение работает через
  // localStorage, а проверки — только на рабочем домене.
  const mock = sessionMode() === 'mock';

  async function persist(
    field: 'webhookUrl' | 'icsUrl' | 'telegramChatId',
    success: string,
  ) {
    setSavingField(field === 'webhookUrl' ? 'webhook' : field === 'icsUrl' ? 'ics' : 'telegram');
    setNotice(null);
    try {
      await saveAccount(
        field === 'webhookUrl'
          ? { webhookUrl }
          : field === 'icsUrl'
            ? { icsUrl }
            : { telegramChatId },
      );
      await onSaved();
      setNotice({ tone: 'ok', text: success });
    } catch (error) {
      setNotice({
        tone: 'error',
        text: copy.saveError(error instanceof Error ? error.message : copy.unknownError),
      });
    } finally {
      setSavingField(null);
    }
  }

  async function checkIntegration(action: 'webhook-test' | 'ics-check') {
    const token = sessionToken();
    if (!token) {
      setNotice({ tone: 'error', text: copy.needUrl });
      return;
    }

    setTesting(action === 'webhook-test' ? 'webhook' : 'ics');
    setNotice(null);

    try {
      const response = await fetch('/api/account/integrations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string | null;
        events?: number;
        busyDayCount?: number;
      };

      if (!response.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      if (action === 'webhook-test') {
        setNotice({ tone: 'ok', text: copy.testOk });
      } else if ((data.events ?? 0) === 0) {
        setNotice({ tone: 'ok', text: copy.icsCheckEmpty });
      } else {
        setNotice({
          tone: 'ok',
          text: copy.icsCheckOk(data.events ?? 0, data.busyDayCount ?? 0),
        });
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : copy.unknownError;
      setNotice({
        tone: 'error',
        text: action === 'webhook-test' ? copy.testFail(detail) : copy.icsCheckFail(detail),
      });
    } finally {
      setTesting(null);
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <div className="min-w-0">
            <Eyebrow>{copy.webhookEyebrow}</Eyebrow>
            <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {copy.webhookTitle}
            </h2>
            <p className="mt-1 max-w-[560px] text-[12px] leading-[1.5] text-agentos-muted">
              {copy.webhookText}
            </p>
          </div>
          <StatusLabel label={copy.webhookStatus} tone="up" />
        </div>

        <div className="space-y-3 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="integration-webhook" className="block text-[12px] font-medium text-agentos-graphite">
              {copy.webhookLabel}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="integration-webhook"
                type="url"
                inputMode="url"
                value={webhookUrl}
                maxLength={500}
                onChange={(event) => setWebhookUrl(event.target.value)}
                placeholder={copy.webhookPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 font-mono text-[12.5px] text-agentos-ink outline-none transition-colors placeholder:font-sans placeholder:text-agentos-subtle focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={savingField !== null}
                onClick={() => void persist('webhookUrl', copy.webhookSaved)}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {savingField === 'webhook' ? copy.saving : copy.save}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{copy.webhookHint}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={mock || testing !== null || !account?.webhookUrl}
              onClick={() => void checkIntegration('webhook-test')}
              title={mock ? copy.needUrl : undefined}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <Webhook size={13} strokeWidth={1.8} aria-hidden="true" />
              {testing === 'webhook' ? copy.testing : copy.webhookTest}
            </button>
            {mock && (
              <span className="text-[11px] text-agentos-subtle">{copy.checkOnProd}</span>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <div className="min-w-0">
            <Eyebrow>{copy.telegramEyebrow}</Eyebrow>
            <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {copy.telegramTitle}
            </h2>
            <p className="mt-1 max-w-[560px] text-[12px] leading-[1.5] text-agentos-muted">
              {copy.telegramText}
            </p>
          </div>
          <StatusLabel
            label={account?.telegramChatId ? copy.telegramStatus : copy.telegramNotSet}
            tone={account?.telegramChatId ? 'up' : 'idle'}
          />
        </div>

        <div className="space-y-3 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="integration-telegram" className="block text-[12px] font-medium text-agentos-graphite">
              {copy.telegramLabel}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="integration-telegram"
                type="text"
                inputMode="text"
                value={telegramChatId}
                maxLength={64}
                onChange={(event) => setTelegramChatId(event.target.value)}
                placeholder={copy.telegramPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 font-mono text-[12.5px] text-agentos-ink outline-none transition-colors placeholder:font-sans placeholder:text-agentos-subtle focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={savingField !== null}
                onClick={() => void persist('telegramChatId', copy.telegramSaved)}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {savingField === 'telegram' ? copy.saving : copy.save}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{copy.telegramHint}</p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <div className="min-w-0">
            <Eyebrow>{copy.icsEyebrow}</Eyebrow>
            <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {copy.icsTitle}
            </h2>
            <p className="mt-1 max-w-[560px] text-[12px] leading-[1.5] text-agentos-muted">
              {copy.icsText}
            </p>
          </div>
          <StatusLabel label={copy.icsStatus} tone="up" />
        </div>

        <div className="space-y-3 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="integration-ics" className="block text-[12px] font-medium text-agentos-graphite">
              {copy.icsLabel}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="integration-ics"
                type="url"
                inputMode="url"
                value={icsUrl}
                maxLength={500}
                onChange={(event) => setIcsUrl(event.target.value)}
                placeholder={copy.icsPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 font-mono text-[12.5px] text-agentos-ink outline-none transition-colors placeholder:font-sans placeholder:text-agentos-subtle focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={savingField !== null}
                onClick={() => void persist('icsUrl', copy.icsSaved)}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {savingField === 'ics' ? copy.saving : copy.save}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{copy.icsHint}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={mock || testing !== null || !account?.icsUrl}
              onClick={() => void checkIntegration('ics-check')}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <CalendarClock size={13} strokeWidth={1.8} aria-hidden="true" />
              {testing === 'ics' ? copy.checking : copy.icsCheck}
            </button>
            <span className="text-[11px] text-agentos-subtle">{copy.icsBusyHint}</span>
          </div>
        </div>
      </Card>

      {notice && (
        <p
          role="status"
          className={`rounded-control border border-agentos-line bg-agentos-card px-3.5 py-2.5 text-[12px] ${
            notice.tone === 'ok' ? 'text-agentos-upText' : 'text-agentos-down'
          }`}
        >
          {notice.text}
        </p>
      )}

      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>{copy.stubStatus}</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {copy.stubsTitle}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12px] leading-[1.5] text-agentos-muted">
            {copy.stubsText}
          </p>
        </div>

        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          {STUB_PRODUCTS.map((product) => {
            const Icon = product.icon;
            return (
              <div
                key={product.id}
                className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted"
                    aria-hidden="true"
                  >
                    <Icon size={15} strokeWidth={1.7} />
                  </span>
                  <StatusLabel label={copy.stubStatus} tone="idle" />
                </div>
                <p className="mt-3 text-[14px] font-medium text-agentos-ink">{product.name}</p>
                <button
                  type="button"
                  onClick={() => setSelectedProduct(product)}
                  className="mt-3 inline-flex items-center gap-1.5 self-start text-[12px] font-medium text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {copy.stubRequest}
                  <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </Card>

      <Dialog.Root
        open={selectedProduct !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedProduct(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                  {copy.modalTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">
                  {copy.modalText(selectedProduct?.name ?? '')}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={copy.modalClose}
                  className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <X size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              <Send size={13} strokeWidth={1.8} aria-hidden="true" />
              {copy.modalTelegram}
            </a>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
