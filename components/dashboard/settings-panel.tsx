'use client';

import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { CLIENT, STATS } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card, Eyebrow, StatusPill } from './ui';

const SUPPORT_URL = 'https://t.me/ortamy';

export function SettingsPanel() {
  /**
   * Переключатель живёт только в состоянии компонента: в демо-режиме ему некуда
   * сохраняться. Это честно подписано рядом, чтобы включение не выглядело
   * реальным изменением на сайте клиента.
   */
  const [widgetEnabled, setWidgetEnabled] = useState(true);

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Card className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-faint">Подписка</h2>
          <StatusPill />
        </div>

        <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-[26px] font-semibold leading-none tracking-[-1px] text-agentos-ink">
            {CLIENT.plan}
          </span>
          <span className="text-[13px] text-agentos-muted">{CLIENT.planPrice}</span>
        </p>
        <p className="mt-2 text-[13px] text-agentos-muted">Оплачено до {CLIENT.paidUntil}</p>
        <p className="mt-1 text-[11px] leading-[1.5] text-agentos-faint">Чек приходит на {CLIENT.email}</p>

        <dl className="mt-5 space-y-2.5 border-t border-agentos-line pt-4 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-agentos-muted">Диалогов за месяц</dt>
            <dd className="tabular-nums text-agentos-ink">{STATS.dialogs} из 1 000</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-agentos-muted">Лидов собрано</dt>
            <dd className="tabular-nums text-agentos-ink">{STATS.leads}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-agentos-muted">Следующее списание</dt>
            <dd className="text-agentos-ink">{CLIENT.paidUntil}</dd>
          </div>
        </dl>

        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line px-4 text-[13px] font-medium text-agentos-ink transition-colors duration-200 hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          Изменить тариф
          <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
        </a>
      </Card>

      <Card>
        <div className="border-b border-agentos-line px-5 py-4 sm:px-6">
          <Eyebrow>Виджет</Eyebrow>
          <h2 className="mt-2 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Ключ и домен</h2>
        </div>

        <dl className="divide-y divide-agentos-line">
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <dt className="text-[13px] text-agentos-muted">Домен</dt>
            <dd className="text-[13px] font-medium text-agentos-ink">{CLIENT.domain}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <dt className="text-[13px] text-agentos-muted">API-ключ</dt>
            <dd className="font-mono text-[11px] text-agentos-graphite">{CLIENT.apiKey}</dd>
          </div>
        </dl>

        <div className="flex items-center justify-between gap-4 border-t border-agentos-line px-5 py-3.5 sm:px-6">
          <div>
            <p id="widget-toggle-label" className="text-[13px] text-agentos-ink">
              Показывать виджет на сайте
            </p>
            <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-faint">
              Демо-режим: состояние живёт до перезагрузки.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={widgetEnabled}
            aria-labelledby="widget-toggle-label"
            onClick={() => setWidgetEnabled((value) => !value)}
            className={cn(
              'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
              widgetEnabled ? 'border-agentos-ink bg-agentos-ink' : 'border-agentos-line bg-agentos-soft',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(10,10,10,0.28)] transition-transform duration-200',
                widgetEnabled ? 'translate-x-[23px]' : 'translate-x-[3px]',
              )}
            />
          </button>
        </div>

        <p className="border-t border-agentos-line px-5 py-4 text-[11px] leading-[1.6] text-agentos-faint sm:px-6">
          Скрипт установки — во вкладке «Обзор». Ключ привязан к домену: на другом сайте виджет не запустится.
        </p>
      </Card>

      <Card className="p-5 sm:p-6 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              Нужна помощь с настройкой?
            </h2>
            <p className="mt-1 max-w-[520px] text-[13px] leading-[1.55] text-agentos-muted">
              Подключим виджет к конструктору или CMS и проверим, что заявки приходят. Обычно это занимает 15 минут.
            </p>
          </div>
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors duration-200 hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
          >
            Написать в Telegram
            <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </a>
        </div>
      </Card>
    </div>
  );
}
