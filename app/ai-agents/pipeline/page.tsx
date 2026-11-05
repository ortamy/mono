import fs from 'node:fs';
import path from 'node:path';
import {
  ArrowRight,
  Brain,
  CheckCircle,
  Clock,
  Database,
  GitPullRequest,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import { StackIcon } from '@/components/agents/agent-stack-logos';
import type { StackCategory } from '@/data/agent-cases';
import { buildMetadata } from '@/lib/meta';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Автономный SEO-пайплайн: контент обновляется сам',
  description:
    'SEO-пайплайн, который сам находит устаревшие статьи, переписывает их через LLM и открывает PR. Данные → LLM → PR → merge: разбор, стек и последний прогон.',
  path: '/ai-agents/pipeline',
});

/* ---------- Типы и разбор последнего прогона ---------- */

type RunChange = {
  slug: string;
  action: string;
  reason: string;
};

type LastRun = {
  runAt: string;
  dryRun: boolean;
  changes: RunChange[];
};

/**
 * Отчёт о прогоне пишет scripts/seo-agent.mjs в data/seo-agent/last-run.json.
 * Файл в .gitignore, поэтому на статической сборке его может не быть, а его
 * структура не зафиксирована типами. Поэтому парсим осторожно и возвращаем
 * null, если это не отчёт.
 */
function readLastRun(): LastRun | null {
  const file = path.join(process.cwd(), 'data/seo-agent/last-run.json');
  if (!fs.existsSync(file)) return null;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    const candidate = raw as Partial<LastRun>;
    if (typeof candidate.runAt !== 'string') return null;
    const changes = Array.isArray(candidate.changes) ? candidate.changes : [];
    return {
      runAt: candidate.runAt,
      dryRun: candidate.dryRun === true,
      changes: changes.filter(
        (item): item is RunChange =>
          !!item && typeof item === 'object' && typeof (item as RunChange).slug === 'string',
      ),
    };
  } catch {
    return null;
  }
}

/** Человеческая дата прогона: «21 октября 2026». */
function formatRunDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'дата неизвестна';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Понятные названия действий агента. */
const ACTION_LABELS: Record<string, string> = {
  UPDATE: 'Обновление',
  ARCHIVE: 'Архив',
  SKIP: 'Без изменений',
};

/* ---------- Контент страницы ---------- */

/** Этапы пайплайна: сбор данных → LLM → PR → merge. */
const STAGES = [
  {
    num: '01',
    icon: Database,
    title: 'Данные',
    lead: 'Скрипт читает статьи, тренды и метрики.',
    body: 'Для каждой публикации считается возраст, пересечение с трендами, позиция и CTR. Если статья свежая — агент её не трогает.',
    tech: 'Node.js · Search Console · JSON',
  },
  {
    num: '02',
    icon: Brain,
    title: 'LLM',
    lead: 'Модель правит только то, что устарело.',
    body: 'Агент обновляет заголовок, описание, ключевые слова и тело статьи. Ответ без правок отбрасывается — в PR он не попадает.',
    tech: 'OpenAI · Anthropic',
  },
  {
    num: '03',
    icon: GitPullRequest,
    title: 'Pull request',
    lead: 'Изменения уезжают в PR, а не в main.',
    body: 'Бот создаёт ветку, коммит и pull request с описанием по каждой статье. Репозиторий остаётся под вашим контролем.',
    tech: 'GitHub Actions · API',
  },
  {
    num: '04',
    icon: CheckCircle,
    title: 'Merge',
    lead: 'Человек смотрит diff и жмёт Merge.',
    body: 'Это единственная точка, где нужен человек. Пайплайн готовит и предлагает — решение остаётся за вами.',
    tech: 'Ревью · merge',
  },
];

/** Что даёт пайплайн клиенту. */
const BENEFITS = [
  {
    icon: RefreshCw,
    title: 'Контент не устаревает',
    text: 'Статьи пересматриваются по расписанию, а не «когда вспомнится».',
  },
  {
    icon: Clock,
    title: 'Рутина не съедает время',
    text: 'Разбор устаревших материалов занимает минуты вместо недели ручной работы.',
  },
  {
    icon: ShieldCheck,
    title: 'Человек в контуре',
    text: 'Каждое изменение проходит через PR: откатить, поправить или отклонить можно в один клик.',
  },
  {
    icon: Zap,
    title: 'Пайплайн живёт в CI',
    text: 'Запуск по расписанию, уведомления в Telegram, история прогонов в репозитории.',
  },
];

/** Стек пайплайна: марки берём из существующих StackIcon. */
const STACK: StackCategory[] = [
  { title: 'Данные', items: ['PostgreSQL', 'API', 'Google'] },
  { title: 'Модели', items: ['GPT-4o', 'Claude', 'DeepSeek'] },
  { title: 'Оркестрация', items: ['n8n', 'LangGraph', 'Python'] },
  { title: 'Контроль', items: ['Telegram', 'Cline'] },
];

/** Демонстрационный прогон: показываем, если реального отчёта нет. */
const DEMO_CHANGES: RunChange[] = [
  {
    slug: 'kak-vybrat-internet-magazin',
    action: 'UPDATE',
    reason: 'Возраст 214 дн. > 180 — обновить дату и ключи',
  },
  {
    slug: 'integratsiya-crm',
    action: 'UPDATE',
    reason: 'CTR 1.4% < 2% — нужен новый заголовок',
  },
  {
    slug: 'staryy-marketplace-obzor',
    action: 'ARCHIVE',
    reason: 'Возраст 430 дн. > 365, ключи не пересекаются с трендами',
  },
];

export default function PipelinePage() {
  const lastRun = readLastRun();
  const runDate = lastRun ? formatRunDate(lastRun.runAt) : null;
  const isDemo = !lastRun || lastRun.changes.length === 0;
  const changes = isDemo ? DEMO_CHANGES : lastRun.changes;

  return (
    <div className="bg-[var(--d-bg)] text-[var(--d-ink)] antialiased">
      {/* HERO */}
      <section className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-20">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Кейс · SEO-пайплайн</p>
        <h1 className="mt-3 max-w-[840px] text-[clamp(32px,6vw,54px)] font-bold leading-[1.05] tracking-[-2px] text-[var(--d-ink)]">
          Контент на сайте обновляется сам — вы только утверждаете
        </h1>
        <p className="mt-5 max-w-[640px] text-[16px] leading-[1.65] d-muted">
          Автономный SEO-пайплайн: агент находит устаревшие статьи, переписывает их через LLM
          и открывает pull request. Без единой правки в проде без вашего согласия.
        </p>

        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap">
          <Link
            href="/audit/"
            className="d-btn d-btn-primary h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[260px]"
          >
            Собрать пайплайн <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
          </Link>
          <Link
            href="/ai-agents#contact"
            className="d-btn d-btn-ghost h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[220px]"
          >
            Обсудить задачу
          </Link>
        </div>

        <dl className="mt-12 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { value: '4', label: 'этапа пайплайна' },
            { value: '1×/мес', label: 'автоматический прогон' },
            { value: '0', label: 'правок в проде без ревью' },
            { value: '100%', label: 'изменений через PR' },
          ].map((item) => (
            <div key={item.label} className="d-card p-5">
              <dt className="text-[11px] uppercase tracking-[0.05em] d-faint">{item.label}</dt>
              <dd className="mt-2 text-[28px] font-bold tabular-nums text-[var(--d-ink)] sm:text-3xl">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ЭТАПЫ */}
      <section id="stages" className="scroll-mt-20 border-t border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-16">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Как это работает</p>
          <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            Данные → LLM → pull request → merge
          </h2>
          <p className="mt-3 max-w-[620px] text-[15px] leading-[1.65] d-muted">
            Один скрипт и один cron. Каждый этап умеет сказать «пропускаю» — поэтому в
            репозиторий попадают только осмысленные правки.
          </p>

          <ol className="mt-8 grid gap-4 sm:mt-10 md:grid-cols-2 lg:grid-cols-4">
            {STAGES.map((stage) => (
              <li key={stage.num} className="d-card d-hover-line flex h-full flex-col p-6">
                <div className="flex items-center justify-between">
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]"
                    aria-hidden
                  >
                    <stage.icon size={19} strokeWidth={1.6} />
                  </span>
                  <span className="text-[13px] font-semibold tabular-nums d-faint">{stage.num}</span>
                </div>
                <h3 className="mt-4 text-[17px] font-semibold text-[var(--d-ink)]">{stage.title}</h3>
                <p className="mt-2 text-[14px] font-medium leading-[1.55] text-[var(--d-ink)]">
                  {stage.lead}
                </p>
                <p className="mt-2 text-[14px] leading-[1.6] d-muted">{stage.body}</p>
                <p className="mt-4 text-[12px] uppercase tracking-[0.06em] d-faint">{stage.tech}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ПОСЛЕДНИЙ ПРОГОН */}
      <section id="last-run" className="scroll-mt-20 border-t border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Последний прогон</p>
              <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
                Что агент сделал с контентом
              </h2>
            </div>
            <div className="d-card flex items-center gap-3 px-4 py-3">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--d-line)] text-[var(--d-ink)]"
                aria-hidden
              >
                <RefreshCw size={15} strokeWidth={1.6} />
              </span>
              <div>
                <div className="text-[13px] font-semibold text-[var(--d-ink)]">
                  {runDate ?? 'Прогон по расписанию'}
                </div>
                <div className="text-[12px] d-faint">
                  {lastRun
                    ? lastRun.dryRun
                      ? 'Режим проверки: изменения не применялись'
                      : 'Изменения применены и отправлены в PR'
                    : '1-е число каждого месяца, 06:00 UTC'}
                </div>
              </div>
            </div>
          </div>

          {isDemo ? (
            <p className="mt-4 text-[14px] d-muted">
              Показываю демонстрационный прогон: реальный отчёт появится здесь после первого
              запуска агента в вашем проекте.
            </p>
          ) : null}

          <div className="mt-8 overflow-x-auto rounded-xl border border-[var(--d-line)]">
            <table className="w-full min-w-[640px] border-collapse text-[14px]">
              <thead>
                <tr className="bg-[var(--d-soft)]">
                  <th className="px-4 py-3 text-left font-semibold text-[var(--d-ink)]">Статья</th>
                  <th className="px-4 py-3 text-left font-semibold text-[var(--d-ink)]">Действие</th>
                  <th className="px-4 py-3 text-left font-semibold text-[var(--d-ink)]">Причина</th>
                  <th className="px-4 py-3 text-left font-semibold text-[var(--d-ink)]">Дата</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((change) => (
                  <tr key={`${change.slug}-${change.action}`} className="border-t border-[var(--d-line)]">
                    <td className="px-4 py-3 d-muted">{change.slug}</td>
                    <td className="px-4 py-3">
                      <span className="text-[13px] font-medium text-[var(--d-ink)]">
                        {ACTION_LABELS[change.action] ?? change.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 d-muted">{change.reason}</td>
                    <td className="px-4 py-3 d-muted">{runDate ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {BENEFITS.map((benefit) => (
              <div key={benefit.title} className="d-card p-5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]"
                  aria-hidden
                >
                  <benefit.icon size={17} strokeWidth={1.6} />
                </span>
                <h3 className="mt-3 text-[15px] font-semibold text-[var(--d-ink)]">{benefit.title}</h3>
                <p className="mt-1 text-[13px] leading-[1.55] d-muted">{benefit.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* СТЕК */}
      <section id="stack" className="scroll-mt-20 border-t border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-16">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Стек</p>
          <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            На чём это собрано
          </h2>
          <p className="mt-3 max-w-[620px] text-[15px] leading-[1.65] d-muted">
            Тот же набор, что и в продакшене: никаких экспериментальных зависимостей и
            сервисов, которые придётся заменять через полгода.
          </p>

          <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 lg:grid-cols-4">
            {STACK.map((group) => (
              <div key={group.title} className="d-card p-6">
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] d-faint">
                  {group.title}
                </h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {group.items.map((tech) => (
                    <li
                      key={tech}
                      className="inline-flex items-center gap-2 rounded-full border border-[var(--d-line)] px-3 py-1 text-[12px] d-muted"
                    >
                      <StackIcon tech={tech} size="14px" />
                      {tech}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section id="cta" className="scroll-mt-20 border-t border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-20">
          <div className="d-card p-6 sm:p-10">
            <h2 className="max-w-[720px] text-[clamp(24px,4vw,34px)] font-bold leading-[1.15] tracking-[-1px] text-[var(--d-ink)]">
              Соберу такой пайплайн под ваш контент и ваши репозитории
            </h2>
            <p className="mt-4 max-w-[640px] text-[15px] leading-[1.65] d-muted">
              Разберу ваш контент, покажу, какие материалы устарели и сколько трафика они
              теряют, и соберу пайплайн: скрипт, промпты, PR-шаблон и расписание. Пилот — 2
              недели, дальше — по договорённости.
            </p>

            <ul className="mt-6 grid gap-2 text-[14px] d-muted sm:grid-cols-2">
              {[
                'Разбор текущего контента и план обновлений',
                'Скрипт анализа + промпты под ваш tone of voice',
                'Шаблон pull request и правила ревью',
                'Расписание запуска и уведомления в Telegram',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0" aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/contact/"
                className="d-btn d-btn-primary h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[260px]"
              >
                Обсудить запуск <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
              </Link>
              <Link
                href="/stack"
                className="d-btn d-btn-ghost h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[220px]"
              >
                Посмотреть стек
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

