'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Eye, EyeOff, LogOut, RefreshCw } from 'lucide-react';
import { CopyButton } from './copy-button';
import { Card, Eyebrow } from './ui';
import { regenerateApiKey, saveAccount, signOut } from '@/lib/accounts/browser';
import { FREE_DIALOGS, maskApiKey, type Account } from '@/lib/accounts/types';

const SUPPORT_URL = 'https://t.me/ortamy';

interface SettingsPanelProps {
  account: Account | null;
  /** Обновить снимок аккаунта после сохранения. */
  onSaved: () => void | Promise<unknown>;
}

/**
 * Настройки аккаунта: профиль клиники, домен, выключатель виджета и ключ.
 *
 * Всё сохраняется в аккаунт (`saveAccount`), а не в состояние компонента:
 * иначе после перезагрузки страницы владелец клиники видел бы старые значения
 * и не понимал, применились ли изменения на сайте.
 */
export function SettingsPanel({ account, onSaved }: SettingsPanelProps) {
  const router = useRouter();

  const [clinicName, setClinicName] = useState(account?.clinicName ?? '');
  const [domain, setDomain] = useState(account?.domain ?? '');
  const [widgetEnabled, setWidgetEnabled] = useState(account?.widgetEnabled ?? true);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [confirmingKey, setConfirmingKey] = useState(false);

  const apiKey = account?.apiKey ?? '';

  async function persist(patch: Parameters<typeof saveAccount>[0], success: string) {
    setSaving(true);
    setNotice(null);
    try {
      await saveAccount(patch);
      await onSaved();
      setNotice({ tone: 'ok', text: success });
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Не удалось сохранить изменения.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerateKey() {
    setConfirmingKey(false);
    setSaving(true);
    setNotice(null);
    try {
      await regenerateApiKey();
      await onSaved();
      setNotice({ tone: 'ok', text: 'Ключ перевыпущен — старый больше не работает.' });
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Не удалось перевыпустить ключ.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    router.replace('/login');
  }

  return (
    <div className="space-y-3">
      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>Профиль</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Клиника и домен</h2>
          <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
            Название попадает в приветствие консьержа, домен ограничивает, откуда виджет принимает запросы.
          </p>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="settings-clinic" className="block text-[12px] font-medium text-agentos-graphite">
              Название клиники
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="settings-clinic"
                type="text"
                value={clinicName}
                maxLength={120}
                onChange={(event) => setClinicName(event.target.value)}
                placeholder="Например: Dental House"
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={saving || clinicName.trim() === (account?.clinicName ?? '')}
                onClick={() => persist({ clinicName: clinicName.trim() }, 'Название сохранено.')}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                Сохранить
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="settings-domain" className="block text-[12px] font-medium text-agentos-graphite">
              Домен сайта
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="settings-domain"
                type="text"
                value={domain}
                maxLength={190}
                onChange={(event) => setDomain(event.target.value)}
                placeholder="clinic.example.com"
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={saving || domain.trim() === (account?.domain ?? '')}
                onClick={() => persist({ domain }, 'Домен сохранён.')}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                Сохранить
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
              Пустое поле — виджет работает на любом сайте. Домен без https:// и пути.
            </p>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-agentos-ink">Виджет включён</p>
              <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-muted">
                Выключение скрывает окно чата на сайте, ключ при этом остаётся действительным.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={widgetEnabled}
              aria-label="Включить виджет"
              disabled={saving}
              onClick={() => {
                const next = !widgetEnabled;
                setWidgetEnabled(next);
                void persist({ widgetEnabled: next }, next ? 'Виджет включён.' : 'Виджет выключен.');
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:opacity-60 ${
                widgetEnabled ? 'bg-agentos-ink' : 'bg-agentos-line'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  widgetEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                }`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>Ключ API</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Доступ к виджету</h2>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[12px] text-agentos-graphite">
              {showKey ? apiKey || '—' : maskApiKey(apiKey) || '—'}
            </code>
            <button
              type="button"
              onClick={() => setShowKey((current) => !current)}
              aria-pressed={showKey}
              aria-label={showKey ? 'Скрыть ключ' : 'Показать ключ'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {showKey ? (
                <EyeOff size={15} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>
            <CopyButton value={apiKey} label="Копировать ключ" variant="outline" iconOnly className="shrink-0" />
          </div>

          <p className="text-[12px] leading-[1.55] text-agentos-muted">
            Ключ подставляется в скрипт установки автоматически. Перевыпуск меняет ключ везде: сайт
            снова заработает только после замены скрипта.
          </p>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/pricing"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Тарифы и оплата
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Поддержка
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>

          {!confirmingKey ? (
            <button
              type="button"
              onClick={() => setConfirmingKey(true)}
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
              Перевыпустить ключ
            </button>
          ) : (
            <div className="rounded-control border border-agentos-line bg-agentos-bg px-3.5 py-3">
              <p className="text-[12px] leading-[1.55] text-agentos-graphite">
                Виджет на сайте перестанет работать до замены скрипта. Продолжить?
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRegenerateKey}
                  className="inline-flex h-8 items-center rounded-control bg-agentos-down px-3 text-[12px] font-medium text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
                >
                  Перевыпустить
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingKey(false)}
                  className="inline-flex h-8 items-center rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-agentos-ink">Аккаунт</p>
          <p className="mt-0.5 truncate text-[12px] text-agentos-muted">
            {account?.email} ·{' '}
            {account?.plan === 'free' ? `бесплатный тариф, ${FREE_DIALOGS} диалогов` : `тариф ${account?.plan}`}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <LogOut size={13} strokeWidth={1.8} aria-hidden="true" />
          Выйти
        </button>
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
    </div>
  );
}
