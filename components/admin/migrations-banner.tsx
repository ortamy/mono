'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown } from 'lucide-react';

import { fetchAdminMigrationStatus } from '@/lib/admin/client';
import type { MigrationStatus } from '@/lib/agents/tools/migration-checker';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * Баннер состояния миграций над вкладками дашборда.
 *
 * Зачем: пропущенная SQL-миграция видна не на ревью, а 500-й ошибкой на проде —
 * код уже читает колонку, которой в базе нет. Баннер отвечает на вопрос «что из
 * supabase/migrations/ не применено» до того, как это заметит клиент.
 *
 * Три состояния, и это важно для честности статуса:
 *   • missing → красный алерт со списком файлов (раскрывается по кнопке);
 *   • всё применено → тихая зелёная пометка, без рамки на всю ширину;
 *   • проверить не удалось (нет Supabase, не выполнена 042) → нейтральное
 *     «не удалось», а не зелёная галочка: ложное «всё синхронизировано» хуже
 *     отсутствия баннера.
 *
 * Пока ответ не пришёл, баннер не рисуется: дашборд уже показывает загрузку
 * обзора, и второй скелетон только дёргал бы вёрстку.
 */
export default function MigrationsBanner() {
  const { t } = useAdminI18n();
  const [status, setStatus] = useState<MigrationStatus | null>(null);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchAdminMigrationStatus().then((result) => {
      if (cancelled) return;
      if (result.ok) setStatus(result.status);
      else setError(result.error);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!loaded) return null;

  const missing = status && status.ok ? status.missing : [];
  const checkFailed = !status || !status.ok || Boolean(error);
  const reason = error || status?.error || '';

  if (checkFailed) {
    return (
      <div
        role="status"
        aria-label={t.migrations.ariaLabel}
        title={reason || t.migrations.unknown}
        className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2 text-[12px] text-agentos-muted"
      >
        <AlertTriangle size={13} strokeWidth={2} className="shrink-0 text-agentos-warn" aria-hidden="true" />
        <span>{t.migrations.unknown}</span>
        {reason ? (
          <span className="min-w-0 truncate text-[11px] text-agentos-faint">{reason}</span>
        ) : null}
      </div>
    );
  }

  if (missing.length === 0) {
    return (
      <div
        role="status"
        aria-label={t.migrations.ariaLabel}
        title={t.migrations.okTitle}
        className="mb-4 flex items-center gap-2 rounded-control border border-agentos-upLine bg-agentos-upSoft px-3 py-2 text-[12px] text-agentos-upText"
      >
        <CheckCircle2 size={13} strokeWidth={2} className="shrink-0" aria-hidden="true" />
        <span>{t.migrations.ok}</span>
      </div>
    );
  }

  return (
    <div
      role="alert"
      aria-label={t.migrations.ariaLabel}
      className="mb-4 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <AlertTriangle size={14} strokeWidth={2} className="shrink-0 text-agentos-down" aria-hidden="true" />
        <p className="text-[12.5px] font-medium text-agentos-down">{t.migrations.alertTitle}</p>
        <button
          type="button"
          onClick={() => setListOpen((open) => !open)}
          aria-expanded={listOpen}
          className="inline-flex items-center gap-1 rounded-[4px] border border-agentos-line bg-agentos-card px-2 py-0.5 text-[11.5px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {listOpen ? t.migrations.hideList : t.migrations.showList}
          <ChevronDown
            size={12}
            strokeWidth={2}
            aria-hidden="true"
            className={cn('transition-transform duration-200', listOpen && 'rotate-180')}
          />
        </button>
        <span className="text-[11.5px] text-agentos-muted">{t.migrations.alertHint}</span>
      </div>

      {listOpen ? (
        <ul className="mt-2.5 space-y-1 border-t border-agentos-downLine pt-2 font-mono text-[11.5px] text-agentos-ink">
          {missing.map((file) => (
            <li key={file} className="break-all">
              {file}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
